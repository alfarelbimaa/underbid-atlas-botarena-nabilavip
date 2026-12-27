# Underbid Atlas — BotArena sealed-bid duels, replayable by seed

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/alfarelbimaa/underbid-atlas-botarena-nabilavip/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/alfarelbimaa/underbid-atlas-botarena-nabilavip/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two autonomous bots duel over delivery orders. Each hands in a sealed bid; the
**lowest** valid bid wins. Sprint bids cost + 1 and wins almost everything — then
its 24 capacity is gone and patient bots harvest the rest unopposed. Winning
cheap can lose the duel. Every duel replays exactly from its seed, with a log
hash to prove it.

## Open the app

Static files, no build step, no network. Serve the folder and open the page:

```sh
node serve.ts          # then open http://localhost:8080
```

(or any static HTTP server pointed at `game/`).

## The rules, exactly

- A duel is 30 delivery orders: size 1–5 capacity units, ceiling 8–28 points.
- Each bot starts each leg with 24 capacity units. Cost is 3 points per unit.
- On every order both bots see the size, the ceiling and their own capacity left,
  and hand in one hidden integer bid, or pass.
- A bid is valid only above cost, at or below the ceiling, with capacity left.
  An order with no valid bid goes to nobody.
- Lowest valid bid wins; equal bids go to Seat A (fixed, shown on screen).
- The winner spends the capacity and earns bid − cost.
- The same 30 orders are played twice with the seats swapped. Higher total wins;
  equal totals draw. Same seed + same two bots = same duel log, same hash.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play / pause / step forward and back,
   with both bids, the winner, capacity left and running score on every order.
2. **Replay** — reopen a finished duel from its seed, step order by order, and read
   why each order was won or lost. Seed and log hash are shown large, and a
   seat-swap proof strip puts the same order from both legs side by side
   (identical size and ceiling, only the seats moved) above the 60-order log.
3. **Leaderboard** — round-robin of all six built-in bots (each pair, both seat
   orders, three seeds): wins, draws, losses, league points (3/1), Elo inline,
   average score. The top four then meet in a **playoff bracket**
   (`game/src/playoff.js`): semifinals 1st vs 4th and 2nd vs 3rd, then a final,
   each tie a full seat-swapped duel on its own seed (777/778/779) with its log
   hash shown, crowning a champion.
   Below the table, **League Analytics** folds the same 90 duels into Elo ratings,
   order win rate, average margin kept on a win, pass rate and a one-line
   scouting report per bot, plus how much of Seat A's edge is just the tie rule.
   It is a pure function of the duel logs (`game/src/league-analytics.js`), so
   replaying the league seeds reproduces every analytics number exactly.
4. **Versions** — Taktik v1 vs Taktik v2 against the same three opponents on the
   same seeds, with the total difference and the orders where the result changed.
5. **Developer** — the bot interface, a paste-your-own-bot box, and JSON export /
   import of a full duel log (import re-hashes and verifies).

Built-in bots (all deterministic): **Sprint** (cost + 1 volume), **Marge** (margin),
**Taktik** (prices capacity scarcity), **Zufall-fix** (seeded pseudo-random),
**Reserve** (saves units for rich orders), **Mirror** (undercuts the last winner).

## Bot interface — add your own bot

A bot is a JavaScript function that receives the visible state and returns a bid
or a pass:

```js
function myBot(state) {
  // state: { seed, leg, seat, orderIndex, ordersLeft,
  //          order: { size, ceiling }, cost, capacityLeft, score, history }
  if (state.capacityLeft < state.order.size) return null; // pass
  if (state.order.ceiling <= state.cost) return null;     // no valid bid exists
  const headroom = state.order.ceiling - state.cost;
  return state.cost + Math.max(1, Math.round(headroom * 0.3));
}
registerBot({ id: 'my-bot', name: 'My Bot', bid: myBot });
```

Paste that into the Developer page, or add the bot to `game/src/bots.js` and it
joins the Arena pickers and the leaderboard. Keep it deterministic — no
`Math.random()` without a seed, or replays stop matching.

## Layout

- `game/index.html`, `game/styles.css` — the page
- `game/src/duel-engine.js` — seeded orders, sealed bids, seat-swap, log hash,
  round-robin league, version comparison
- `game/src/bots.js` — the six reference bots
- `game/src/bot-interface.js` — `registerBot`, duel-log JSON export/import
- `game/src/main.js` — the five screens
- `main.ts` — Node 22; writes `game/`, `screenshots/` and `dossier.json` to
  `/output` (`MAKEFUN_OUTPUT_DIR=out node main.ts` locally)
- `screenshots/` — 1-arena, 2-replay, 3-leaderboard, 4-versions

No libraries, no fonts, no network requests. MIT licensed; see `LICENSE`.
