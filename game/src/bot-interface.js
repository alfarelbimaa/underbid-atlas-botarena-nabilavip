// bot-interface.js — the developer contract: add a bot, export a duel log, import it back.
// A bot is a JavaScript function that receives the visible state and returns a bid or pass:
//
//   function myBot(state) {
//     // state: { seed, leg, seat, orderIndex, ordersLeft,
//     //          order: { size, ceiling }, cost, capacityLeft, score, history }
//     // return an integer bid above state.cost and at or below state.order.ceiling,
//     // or return null to pass. Anything else is an invalid bid and cannot win.
//     if (state.capacityLeft < state.order.size) return null;
//     return state.cost + 2;
//   }
//
// Register it with registerBot({ id, name, tagline, bid: myBot }) and it joins the
// Arena pickers and the round-robin leaderboard. Bots must be deterministic:
// the same seed and the same two bots must always produce the same duel log.

import { BOT_ROSTER } from './bots.js';
import { hashDuelLog } from './duel-engine.js';

export const BOT_INTERFACE_EXAMPLE = `function myBot(state) {
  // Visible state only: order size + ceiling,
  // your capacity left, your score, past orders.
  if (state.capacityLeft < state.order.size) return null; // pass
  if (state.order.ceiling <= state.cost) return null;     // no valid bid exists
  const headroom = state.order.ceiling - state.cost;
  return state.cost + Math.max(1, Math.round(headroom * 0.3));
}
registerBot({ id: 'my-bot', name: 'My Bot', bid: myBot });`;

export function registerBot(bot) {
  if (!bot || typeof bot.bid !== 'function' || !bot.id || !bot.name) {
    throw new Error('A bot needs { id, name, bid(state) }');
  }
  const existing = BOT_ROSTER.findIndex((b) => b.id === bot.id);
  const entry = { tagline: 'custom bot', color: '#17233b', ...bot };
  if (existing >= 0) BOT_ROSTER[existing] = entry;
  else BOT_ROSTER.push(entry);
  return entry;
}

export function exportDuelLogJson(duel) {
  // The full duel log: seed, both bots, every order, both bids, winner, hash.
  return JSON.stringify({
    app: 'underbid-atlas-botarena',
    version: 1,
    seed: duel.seed,
    botAId: duel.botAId,
    botBId: duel.botBId,
    totals: duel.totals,
    winnerBotId: duel.winnerBotId,
    hash: duel.hash,
    entries: duel.entries.map((e) => ({
      leg: e.leg,
      index: e.order.index,
      size: e.order.size,
      ceiling: e.order.ceiling,
      cost: e.order.cost,
      seatA: { botId: e.seatA.botId, bid: e.seatA.bid, valid: e.seatA.valid },
      seatB: { botId: e.seatB.botId, bid: e.seatB.bid, valid: e.seatB.valid },
      winnerSeat: e.winnerSeat,
      winnerBotId: e.winnerBotId,
      profit: e.profit,
      capacityAfter: e.capacityAfter,
      scoreAfter: e.scoreAfter,
      reason: e.reason,
    })),
  }, null, 2);
}

export function importDuelLogJson(text) {
  const data = JSON.parse(text);
  if (data.app !== 'underbid-atlas-botarena' || !Array.isArray(data.entries)) {
    throw new Error('Not an Underbid Atlas duel log');
  }
  const entries = data.entries.map((e) => ({
    leg: e.leg,
    order: { index: e.index, size: e.size, ceiling: e.ceiling, cost: e.cost },
    seatA: { seat: 'A', botId: e.seatA.botId, botName: e.seatA.botId, bid: e.seatA.bid, valid: e.seatA.valid },
    seatB: { seat: 'B', botId: e.seatB.botId, botName: e.seatB.botId, bid: e.seatB.bid, valid: e.seatB.valid },
    winnerSeat: e.winnerSeat,
    winnerBotId: e.winnerBotId,
    profit: e.profit,
    capacityAfter: e.capacityAfter,
    scoreAfter: e.scoreAfter,
    reason: e.reason,
  }));
  const duel = {
    seed: data.seed,
    botAId: data.botAId,
    botBId: data.botBId,
    totals: data.totals,
    winnerBotId: data.winnerBotId,
    entries,
    legs: [1, 2].map((leg) => ({ leg, entries: entries.filter((e) => e.leg === leg) })),
  };
  duel.hash = hashDuelLog(duel);
  duel.hashMatchesExport = duel.hash === data.hash;
  return duel;
}

export function compileCustomBot(source) {
  // Developer page only: turn pasted bot code into a bid(state) function.
  // It runs locally in this page, with no network and no access to anything else.
  const factory = new Function('registerBot', `${source}\nreturn typeof myBot === 'function' ? myBot : null;`);
  let registered = null;
  const bid = factory((bot) => { registered = registerBot(bot); return registered; });
  if (registered) return registered;
  if (typeof bid === 'function') return registerBot({ id: 'my-bot', name: 'My Bot', bid });
  throw new Error('Define function myBot(state) { ... } or call registerBot({ id, name, bid })');
}
