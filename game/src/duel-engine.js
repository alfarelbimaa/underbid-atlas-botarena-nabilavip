// duel-engine.js — the real BotArena engine: seeded orders, sealed bids, seat-swap, log hash.
// Rules: 30 orders, size 1-5, ceiling 8-28, each bot 24 capacity per leg, cost 3/unit.
// A bid is valid only as an integer above cost, at or below the ceiling, with capacity left.
// Lowest valid bid wins; equal bids go to Seat A (fixed priority, shown on screen).
// The winner spends the capacity and earns bid - cost. The same 30 orders are then played
// again with the seats swapped, each bot back at 24 capacity. Higher total wins; equal draws.

export const DUEL_RULES = {
  ordersPerDuel: 30,
  sizeMin: 1,
  sizeMax: 5,
  ceilingMin: 8,
  ceilingMax: 28,
  capacityPerLeg: 24,
  costPerUnit: 3,
  tiePrioritySeat: 'A',
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const random = mulberry32(seed);
  const orders = [];
  for (let i = 0; i < DUEL_RULES.ordersPerDuel; i += 1) {
    const size = DUEL_RULES.sizeMin + Math.floor(random() * 5);
    const ceiling = DUEL_RULES.ceilingMin + Math.floor(random() * 21);
    orders.push({ index: i + 1, size, ceiling, cost: DUEL_RULES.costPerUnit * size });
  }
  return orders;
}

export function isValidBid(bid, order, capacityLeft) {
  return (
    Number.isInteger(bid) &&
    bid > order.cost &&
    bid <= order.ceiling &&
    capacityLeft >= order.size
  );
}

export function explainOrder(entry) {
  const { order, seatA, seatB, winnerSeat } = entry;
  if (winnerSeat === null) {
    if (order.ceiling <= order.cost) {
      return `No valid bid exists: ceiling ${order.ceiling} is not above cost ${order.cost}, so the order goes to nobody.`;
    }
    return 'No valid bid was handed in, so the order goes to nobody and no capacity is spent.';
  }
  const winner = winnerSeat === 'A' ? seatA : seatB;
  const loser = winnerSeat === 'A' ? seatB : seatA;
  if (!loser.valid) {
    return `${winner.botName} wins unopposed: the only valid bid (${winner.bid}) takes the order for +${entry.profit}.`;
  }
  if (winner.bid === loser.bid) {
    return `Equal bids at ${winner.bid}: fixed Seat ${DUEL_RULES.tiePrioritySeat} priority decides, so ${winner.botName} wins for +${entry.profit}.`;
  }
  return `Lowest valid bid wins: ${winner.bid} underbids ${loser.bid}, so ${winner.botName} spends ${order.size} capacity and earns ${winner.bid} - ${order.cost} = +${entry.profit}.`;
}

function visibleStateFor(bot, seat, order, leg, capacityLeft, score, history, seed) {
  // Exactly what a bot may see: the order, its own capacity and score, and revealed history.
  return {
    seed,
    leg,
    seat,
    orderIndex: order.index,
    ordersLeft: DUEL_RULES.ordersPerDuel - order.index + 1,
    order: { size: order.size, ceiling: order.ceiling },
    cost: order.cost,
    capacityLeft,
    score,
    history: history.map((h) => ({
      leg: h.leg,
      index: h.order.index,
      size: h.order.size,
      ceiling: h.order.ceiling,
      bidA: h.seatA.bid,
      bidB: h.seatB.bid,
      winnerSeat: h.winnerSeat,
      winnerBotId: h.winnerBotId,
    })),
  };
}

function askBot(bot, state) {
  let bid = null;
  try {
    bid = bot.bid(state);
  } catch {
    bid = null;
  }
  if (bid === null || bid === undefined || bid === 'pass') return null;
  return bid;
}

export function runLeg(seatABot, seatBBot, orders, leg, seed, historyBefore) {
  const seats = [
    { seat: 'A', bot: seatABot, capacity: DUEL_RULES.capacityPerLeg, score: 0, won: 0 },
    { seat: 'B', bot: seatBBot, capacity: DUEL_RULES.capacityPerLeg, score: 0, won: 0 },
  ];
  const entries = [];
  for (const order of orders) {
    const history = [...historyBefore, ...entries];
    const bids = seats.map((s) => {
      const state = visibleStateFor(s.bot, s.seat, order, leg, s.capacity, s.score, history, seed);
      const bid = askBot(s.bot, state);
      return {
        seat: s.seat,
        botId: s.bot.id,
        botName: s.bot.name,
        bid,
        valid: isValidBid(bid, order, s.capacity),
      };
    });
    let winnerSeat = null;
    const [a, b] = bids;
    if (a.valid && b.valid) winnerSeat = a.bid <= b.bid ? 'A' : 'B'; // tie -> Seat A
    else if (a.valid) winnerSeat = 'A';
    else if (b.valid) winnerSeat = 'B';

    let profit = 0;
    if (winnerSeat !== null) {
      const winner = seats[winnerSeat === 'A' ? 0 : 1];
      const winningBid = bids[winnerSeat === 'A' ? 0 : 1].bid;
      profit = winningBid - order.cost;
      winner.capacity -= order.size;
      winner.score += profit;
      winner.won += 1;
    }
    const entry = {
      leg,
      order,
      seatA: bids[0],
      seatB: bids[1],
      winnerSeat,
      winnerBotId: winnerSeat === null ? null : bids[winnerSeat === 'A' ? 0 : 1].botId,
      profit,
      capacityAfter: { A: seats[0].capacity, B: seats[1].capacity },
      scoreAfter: { A: seats[0].score, B: seats[1].score },
    };
    entry.reason = explainOrder(entry);
    entries.push(entry);
  }
  return { leg, seatABotId: seatABot.id, seatBBotId: seatBBot.id, entries, seats };
}

export function hashDuelLog(log) {
  // cyrb53 over the canonical log text: same seed + same bots -> same hash, always.
  const text = JSON.stringify(log.entries.map((e) => [
    e.leg, e.order.index, e.order.size, e.order.ceiling,
    e.seatA.botId, e.seatA.bid, e.seatB.botId, e.seatB.bid,
    e.winnerSeat, e.profit, e.capacityAfter.A, e.capacityAfter.B,
    e.scoreAfter.A, e.scoreAfter.B,
  ]));
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 10);
}

export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const leg1 = runLeg(botA, botB, orders, 1, seed, []);
  const leg2 = runLeg(botB, botA, orders, 2, seed, leg1.entries);
  const totals = {
    [botA.id]: leg1.seats[0].score + leg2.seats[1].score,
    [botB.id]: leg1.seats[1].score + leg2.seats[0].score,
  };
  const log = {
    seed,
    botAId: botA.id,
    botBId: botB.id,
    orders,
    legs: [leg1, leg2],
    entries: [...leg1.entries, ...leg2.entries],
    totals,
    winnerBotId: totals[botA.id] === totals[botB.id] ? null : totals[botA.id] > totals[botB.id] ? botA.id : botB.id,
  };
  log.hash = hashDuelLog(log);
  return log;
}

export function runRoundRobinLeague(bots, seeds) {
  // Every pair, both seat orders, on the same seeds. League points: 3 win, 1 draw.
  const table = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, leaguePoints: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i += 1) {
    for (let j = i + 1; j < bots.length; j += 1) {
      for (const seed of seeds) {
        for (const [home, away] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
          const duel = runDuel(home, away, seed);
          duels.push(duel);
          const homeRow = table.get(home.id);
          const awayRow = table.get(away.id);
          homeRow.played += 1;
          awayRow.played += 1;
          homeRow.scoreFor += duel.totals[home.id];
          homeRow.scoreAgainst += duel.totals[away.id];
          awayRow.scoreFor += duel.totals[away.id];
          awayRow.scoreAgainst += duel.totals[home.id];
          if (duel.winnerBotId === null) {
            homeRow.draws += 1; awayRow.draws += 1;
            homeRow.leaguePoints += 1; awayRow.leaguePoints += 1;
          } else if (duel.winnerBotId === home.id) {
            homeRow.wins += 1; awayRow.losses += 1; homeRow.leaguePoints += 3;
          } else {
            awayRow.wins += 1; homeRow.losses += 1; awayRow.leaguePoints += 3;
          }
        }
      }
    }
  }
  const rows = [...table.values()].map((row) => ({
    ...row,
    averageScore: row.played ? row.scoreFor / row.played : 0,
  })).sort((x, y) => y.leaguePoints - x.leaguePoints || y.averageScore - x.averageScore);
  return { rows, duels };
}

export function compareBotVersions(versionX, versionY, opponents, seeds) {
  // Same three opponents, same seeds, both seat orders: only the version changes.
  const matches = [];
  const changedOrders = [];
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const duelX = runDuel(versionX, opponent, seed);
      const duelY = runDuel(versionY, opponent, seed);
      matches.push({ opponent, seed, duelX, duelY });
      duelX.entries.forEach((entryX, k) => {
        const entryY = duelY.entries[k];
        const xWon = entryX.winnerBotId === versionX.id;
        const yWon = entryY.winnerBotId === versionY.id;
        const xProfit = xWon ? entryX.profit : 0;
        const yProfit = yWon ? entryY.profit : 0;
        if (xWon !== yWon || xProfit !== yProfit) {
          changedOrders.push({
            opponentName: opponent.name,
            seed,
            leg: entryX.leg,
            index: entryX.order.index,
            size: entryX.order.size,
            ceiling: entryX.order.ceiling,
            xBid: entryX.seatA.botId === versionX.id ? entryX.seatA.bid : entryX.seatB.bid,
            yBid: entryY.seatA.botId === versionY.id ? entryY.seatA.bid : entryY.seatB.bid,
            xProfit,
            yProfit,
            swing: yProfit - xProfit,
          });
        }
      });
    }
  }
  const total = (key, bot) => matches.reduce((sum, m) => sum + m[key].totals[bot.id], 0);
  return {
    versionX,
    versionY,
    opponents,
    seeds,
    matches,
    changedOrders: changedOrders.sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing)),
    totalX: total('duelX', versionX),
    totalY: total('duelY', versionY),
  };
}
