// bots.js — six deterministic reference bots. A bot is { id, name, tagline, bid(state) }.
// bid(state) receives only the visible state and returns an integer bid, or null to pass.
// See bot-interface.js for the full contract and how to add your own bot.

import { mulberry32 } from './duel-engine.js';

function clampBid(bid, state) {
  if (state.capacityLeft < state.order.size) return null;
  if (state.order.ceiling <= state.cost) return null;
  return Math.max(state.cost + 1, Math.min(state.order.ceiling, Math.round(bid)));
}

export function bidSprintVolume(state) {
  // Sprint: cost + 1 on everything it can carry. Wins volume, earns 1 point a win.
  return clampBid(state.cost + 1, state);
}

export function bidMargeMargin(state) {
  // Marge: holds out for margin; passes thin orders, bids high on rich ones.
  const headroom = state.order.ceiling - state.cost;
  if (headroom < 4) return null;
  return clampBid(state.cost + Math.max(4, Math.ceil(headroom * 0.65)), state);
}

export function bidTaktikV1(state) {
  // Taktik v1: a flat small markup, a little cheaper when capacity is plentiful.
  const markup = state.capacityLeft >= 16 ? 2 : 4;
  return clampBid(state.cost + markup, state);
}

export function bidTaktikAdaptive(state) {
  // Taktik (v2): prices scarcity. Capacity per order left decides how hard to chase:
  // rich ceiling + scarce capacity -> charge; late duel + spare capacity -> spend it cheap.
  const headroom = state.order.ceiling - state.cost;
  if (headroom < 1) return null;
  const capacityPerOrder = state.capacityLeft / Math.max(1, state.ordersLeft);
  const lateSpare = state.ordersLeft <= 6 && state.capacityLeft > state.ordersLeft * 2;
  if (lateSpare) return clampBid(state.cost + 1, state);
  if (capacityPerOrder < 0.9 && headroom < 5) return null; // save scarce units for rich orders
  const share = capacityPerOrder > 1.6 ? 0.18 : capacityPerOrder > 1.0 ? 0.34 : 0.52;
  const bid = clampBid(state.cost + Math.max(1, Math.round(headroom * share)), state);
  if (bid === null) return null;
  const profitPerUnit = (bid - state.cost) / state.order.size;
  if (state.ordersLeft > 10 && profitPerUnit < 1.5) return null; // thin: keep units for richer orders
  if (state.ordersLeft > 5 && profitPerUnit < 1) return null;
  return bid;
}

export function bidZufallFixSeeded(state) {
  // Zufall-fix: pseudo-random, but seeded by seed+leg+order+seat, so replays never change.
  const seatBit = state.seat === 'A' ? 101 : 202;
  const random = mulberry32((state.seed * 1000003 + state.leg * 10007 + state.orderIndex * 131 + seatBit) >>> 0);
  const headroom = state.order.ceiling - state.cost;
  if (headroom < 1) return null;
  if (random() < 0.15) return null;
  return clampBid(state.cost + 1 + Math.floor(random() * headroom), state);
}

export function bidReservePatient(state) {
  // Reserve: ignores ordinary orders, keeps all 24 units for the richest ceilings,
  // then spends whatever is left in the last five orders.
  const headroom = state.order.ceiling - state.cost;
  if (state.ordersLeft <= 5) return clampBid(state.cost + 1, state);
  if (headroom < state.order.size * 2 + 3) return null;
  return clampBid(state.cost + Math.ceil(headroom / 2), state);
}

export function bidMirrorUndercut(state) {
  // Mirror: remembers the last winning profit and bids one point under that level.
  const past = state.history.filter((h) => h.winnerBotId !== null && h.leg === state.leg);
  if (!past.length) return clampBid(state.cost + 2, state);
  const last = past[past.length - 1];
  const lastWinningBid = last.winnerSeat === 'A' ? last.bidA : last.bidB;
  const lastProfit = lastWinningBid - 3 * last.size;
  // A 1-point winning level cannot be undercut (bids must beat cost), so Mirror
  // passes and keeps its capacity instead of burning units on a tie it may lose.
  if (lastProfit <= 2 && state.ordersLeft > 8) return null;
  return clampBid(state.cost + Math.max(1, lastProfit - 1), state);
}

export const BOT_ROSTER = [
  { id: 'sprint', name: 'Sprint', tagline: 'cost + 1, wins volume', color: '#e4572e', bid: bidSprintVolume },
  { id: 'marge', name: 'Marge', tagline: 'holds out for margin', color: '#7c3aed', bid: bidMargeMargin },
  { id: 'taktik', name: 'Taktik', tagline: 'prices capacity scarcity', color: '#0e7c7b', bid: bidTaktikAdaptive },
  { id: 'zufall-fix', name: 'Zufall-fix', tagline: 'seeded pseudo-random', color: '#b7791f', bid: bidZufallFixSeeded },
  { id: 'reserve', name: 'Reserve', tagline: 'saves units for rich orders', color: '#2563eb', bid: bidReservePatient },
  { id: 'mirror', name: 'Mirror', tagline: 'undercuts the last winner', color: '#c2185b', bid: bidMirrorUndercut },
];

export const TAKTIK_V1 = { id: 'taktik-v1', name: 'Taktik v1', tagline: 'flat markup', color: '#5b8a72', bid: bidTaktikV1 };
export const TAKTIK_V2 = { id: 'taktik-v2', name: 'Taktik v2', tagline: 'scarcity-aware', color: '#0e7c7b', bid: bidTaktikAdaptive };

export function botById(id) {
  return BOT_ROSTER.find((bot) => bot.id === id) ?? BOT_ROSTER[0];
}
