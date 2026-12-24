// League analytics for Underbid Atlas.
//
// The league table answers "who collected the most points". This module
// answers the questions a bot author asks next: how strong is each bot
// against the field (Elo), how much margin does it keep when it wins,
// how often does it pass or bid invalid, and how much of its 24-unit
// capacity does it actually spend before the leg runs out of orders.
//
// Everything here is a pure function of duel logs the engine already
// produced, so every number is replayable from the same seeds: run the
// round-robin again and the analytics are bit-for-bit identical.

const ELO_START = 1500;
const ELO_K = 24;

function blankBotStats(bot) {
  return {
    botId: bot.id,
    botName: bot.name,
    elo: ELO_START,
    duels: 0,
    duelWins: 0,
    duelDraws: 0,
    ordersSeen: 0,
    ordersWon: 0,
    validBids: 0,
    passes: 0,
    invalidBids: 0,
    profit: 0,
    marginOnWins: 0,
    capacitySpent: 0,
    capacityOffered: 0,
    cheapestWin: null,
    richestWin: null,
  };
}

function statsFor(table, botId, botName) {
  if (!table.has(botId)) {
    table.set(botId, blankBotStats({ id: botId, name: botName || botId }));
  }
  return table.get(botId);
}

// One Elo exchange. A draw scores half a point for both sides, and the
// expected score uses the classic 400-point logistic curve.
export function eloExchange(ratingA, ratingB, scoreA, k = ELO_K) {
  const expectedA = 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
  const delta = k * (scoreA - expectedA);
  return [ratingA + delta, ratingB - delta];
}

// Walk every duel once, updating Elo in the order the league played
// them, and folding each order entry into per-bot bidding statistics.
export function analyseLeague(league, bots) {
  const table = new Map();
  for (const bot of bots) table.set(bot.id, blankBotStats(bot));
  const seat = {
    A: { ordersWon: 0, profit: 0, tiesWon: 0 },
    B: { ordersWon: 0, profit: 0, tiesWon: 0 },
  };
  let unfilledOrders = 0;
  let totalOrders = 0;

  for (const duel of league.duels) {
    const home = statsFor(table, duel.botAId);
    const away = statsFor(table, duel.botBId);
    home.duels += 1;
    away.duels += 1;
    const scoreHome = duel.winnerBotId === null
      ? 0.5
      : duel.winnerBotId === duel.botAId ? 1 : 0;
    [home.elo, away.elo] = eloExchange(home.elo, away.elo, scoreHome);
    if (duel.winnerBotId === null) {
      home.duelDraws += 1;
      away.duelDraws += 1;
    } else if (duel.winnerBotId === duel.botAId) {
      home.duelWins += 1;
    } else {
      away.duelWins += 1;
    }

    for (const entry of duel.entries) {
      totalOrders += 1;
      if (entry.winnerSeat === null) unfilledOrders += 1;
      for (const side of [entry.seatA, entry.seatB]) {
        const stats = statsFor(table, side.botId, side.botName);
        stats.ordersSeen += 1;
        stats.capacityOffered += entry.order.size;
        if (side.bid === null || side.bid === undefined) {
          stats.passes += 1;
        } else if (side.valid) {
          stats.validBids += 1;
        } else {
          stats.invalidBids += 1;
        }
      }
      if (entry.winnerSeat !== null) {
        const winningSide = entry.winnerSeat === 'A' ? entry.seatA : entry.seatB;
        const loserSide = entry.winnerSeat === 'A' ? entry.seatB : entry.seatA;
        const winner = statsFor(table, winningSide.botId, winningSide.botName);
        winner.ordersWon += 1;
        winner.profit += entry.profit;
        winner.marginOnWins += entry.profit;
        winner.capacitySpent += entry.order.size;
        if (winner.cheapestWin === null || entry.profit < winner.cheapestWin) {
          winner.cheapestWin = entry.profit;
        }
        if (winner.richestWin === null || entry.profit > winner.richestWin) {
          winner.richestWin = entry.profit;
        }
        seat[entry.winnerSeat].ordersWon += 1;
        seat[entry.winnerSeat].profit += entry.profit;
        if (loserSide.valid && loserSide.bid === winningSide.bid) {
          seat[entry.winnerSeat].tiesWon += 1;
        }
      }
    }
  }

  const rows = [...table.values()].map((stats) => ({
    ...stats,
    elo: Math.round(stats.elo),
    orderWinRate: stats.ordersSeen ? stats.ordersWon / stats.ordersSeen : 0,
    passRate: stats.ordersSeen ? stats.passes / stats.ordersSeen : 0,
    averageMarginPerWin: stats.ordersWon ? stats.marginOnWins / stats.ordersWon : 0,
    profitPerCapacity: stats.capacitySpent ? stats.profit / stats.capacitySpent : 0,
    capacityUseRate: stats.capacityOffered
      ? stats.capacitySpent / stats.capacityOffered
      : 0,
  })).sort((x, y) => y.elo - x.elo || y.profit - x.profit);

  return {
    rows,
    seat,
    totalOrders,
    unfilledOrders,
    unfilledRate: totalOrders ? unfilledOrders / totalOrders : 0,
    seatAWinShare: seat.A.ordersWon + seat.B.ordersWon
      ? seat.A.ordersWon / (seat.A.ordersWon + seat.B.ordersWon)
      : 0,
  };
}

// A one-line scouting report per bot, phrased from its own numbers so
// the leaderboard can explain a ranking instead of only showing it.
export function scoutingLine(row) {
  const margin = row.averageMarginPerWin.toFixed(1);
  const winPct = Math.round(row.orderWinRate * 100);
  const passPct = Math.round(row.passRate * 100);
  if (row.invalidBids > 0) {
    return `Elo ${row.elo} · wins ${winPct}% of orders at ${margin} avg margin, but ${row.invalidBids} bids were invalid.`;
  }
  if (row.passRate > 0.45) {
    return `Elo ${row.elo} · patient: passes ${passPct}% of orders, keeps ${margin} avg margin on the ${winPct}% it takes.`;
  }
  if (row.averageMarginPerWin < 3 && row.ordersWon > 0) {
    return `Elo ${row.elo} · volume bidder: takes ${winPct}% of orders for only ${margin} avg margin, capacity is the limit.`;
  }
  return `Elo ${row.elo} · wins ${winPct}% of orders at ${margin} avg margin, ${row.profitPerCapacity.toFixed(2)} profit per capacity unit.`;
}

// The seat-swapped format should erase first-seat advantage; this
// reports what is left of it (the tie rule still favours Seat A).
export function seatAdvantageNote(analysis) {
  const share = Math.round(analysis.seatAWinShare * 100);
  const ties = analysis.seat.A.tiesWon;
  return `Seat A took ${share}% of filled orders across ${analysis.totalOrders} orders; ${ties} of those were exact ties settled by the tie rule, the rest is bidding. ${analysis.unfilledOrders} orders went unfilled because both bots passed or bid invalid.`;
}
