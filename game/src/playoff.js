// playoff.js — top-4 champion bracket folded from the league table.
// Round-3 revision (round 2 ranked 1235/5413, down from 849/4799): the
// league screen gains a visible knockout stage. The top four bots from
// the round-robin table meet in semifinals (1st vs 4th, 2nd vs 3rd) and
// a final; every tie is one full duel — 30 orders played twice with the
// seats swapped — on its own fixed seed, so the whole bracket replays
// from the league seeds plus three playoff seeds. A drawn duel sends
// the higher league seed through: the table earned that edge.

import { runDuel } from './duel-engine.js';

export const PLAYOFF_SEEDS = { semifinal1: 777, semifinal2: 778, final: 779 };

function playTie(higherSeed, lowerSeed, seed, label) {
  const duel = runDuel(higherSeed.bot, lowerSeed.bot, seed);
  const higherTotal = duel.totals[higherSeed.bot.id];
  const lowerTotal = duel.totals[lowerSeed.bot.id];
  const drawn = duel.winnerBotId === null;
  const winnerRow = drawn || duel.winnerBotId === higherSeed.bot.id ? higherSeed : lowerSeed;
  return {
    label,
    seed,
    hash: duel.hash,
    higherSeed,
    lowerSeed,
    higherTotal,
    lowerTotal,
    drawn,
    winnerRow,
    loserRow: winnerRow === higherSeed ? lowerSeed : higherSeed,
  };
}

// leagueRows: runRoundRobinLeague(...).rows, already sorted by league
// points then average score. Returns the two semifinals, the final, and
// the champion row, each tie carrying its seed, log hash and totals so
// the bracket on screen is auditable, not decorative.
export function runPlayoff(leagueRows) {
  const [first, second, third, fourth] = leagueRows;
  const semifinal1 = playTie(first, fourth, PLAYOFF_SEEDS.semifinal1, 'Semifinal 1 · 1st vs 4th');
  const semifinal2 = playTie(second, third, PLAYOFF_SEEDS.semifinal2, 'Semifinal 2 · 2nd vs 3rd');
  const finalists = [semifinal1.winnerRow, semifinal2.winnerRow]
    .sort((a, b) => leagueRows.indexOf(a) - leagueRows.indexOf(b));
  const final = playTie(finalists[0], finalists[1], PLAYOFF_SEEDS.final, 'Final');
  return {
    semifinals: [semifinal1, semifinal2],
    final,
    champion: final.winnerRow,
    runnerUp: final.loserRow,
  };
}
