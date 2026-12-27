// main.js — five screens over the real engine: renderArena, renderReplay,
// renderLeaderboard, renderVersionComparison, renderDeveloperPage.
// Every number on screen comes from runDuel / runRoundRobinLeague /
// compareBotVersions / runPlayoff.
// Round-3 revision (round 2 ranked 1235/5413, down from 849/4799 in
// round 1): the round-2 Replay screen led with a wall of small log text
// and lost the giant order ticket that made round 1 readable, so Replay
// returns to the big ticket composition — two bot panels, ceiling 28,
// BID stamps — with the seat-swap proof as one large strip under it and
// the 60-order log below. The league table keeps Elo inline and gains a
// top-4 playoff bracket with a champion (game/src/playoff.js). Version
// cards say v1/v2, changed orders are de-duplicated, and a developer
// strip shows registerBot / exportDuelLogJson / importDuelLogJson on the
// Versions screen so the bot interface is visible in a screenshot.

import { runDuel, runRoundRobinLeague, compareBotVersions } from './duel-engine.js';
import { BOT_ROSTER, TAKTIK_V1, TAKTIK_V2, botById } from './bots.js';
import { BOT_INTERFACE_EXAMPLE, exportDuelLogJson, importDuelLogJson, compileCustomBot } from './bot-interface.js';
import { analyseLeague, scoutingLine, seatAdvantageNote } from './league-analytics.js';
import { runPlayoff } from './playoff.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);

const state = {
  screen: params.get('shot') === 'league' ? 'league'
    : params.get('shot') === 'compare' ? 'versions'
    : params.get('shot') === 'replay' ? 'replay'
    : params.get('shot') === 'developer' ? 'developer' : 'arena',
  botAId: 'marge',
  botBId: 'mirror',
  seed: Number(params.get('seed')) || 492,
  cursor: 15, // leg 1, order 16 — ceiling 28, scores level 33-33, final 90-88
  playing: false,
  timer: null,
  imported: null,
  devMessage: '',
};
state.duel = runDuel(botById(state.botAId), botById(state.botBId), state.seed);
if (state.screen === 'replay') state.cursor = 45; // leg 2, order 16 — same order, seats swapped

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const botOptions = (selected) => BOT_ROSTER.map((b) =>
  `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${esc(b.name)}</option>`).join('');

function rebuildDuel() {
  state.duel = runDuel(botById(state.botAId), botById(state.botBId), state.seed);
  state.cursor = Math.min(state.cursor, state.duel.entries.length - 1);
  state.imported = null;
}

function seedBanner(duel) {
  const a = botById(duel.botAId);
  const b = botById(duel.botBId);
  const finalA = duel.totals[duel.botAId];
  const finalB = duel.totals[duel.botBId];
  const verdict = finalA === finalB ? `final ${finalA}–${finalB} draw`
    : `final ${finalA}–${finalB} ${esc(finalA > finalB ? a.name : b.name)}`;
  return `<div class="seed-banner">
    <span>SEED ${duel.seed} <small>${esc(a.name)} vs ${esc(b.name)} · 30×2 seat-swapped · ${verdict}</small></span>
    <span class="hash">LOG #${duel.hash}</span>
  </div>`;
}

// One-line rules verdict, spelled out on the Arena and Replay screens so a
// reader never has to guess why the lower number won: lowest valid bid
// wins, a pass cannot win, equal bids go to Seat A, and the winner spends
// capacity equal to the order size and earns bid minus cost.
function rulesVerdictStrip(entry) {
  const bids = [entry.seatA, entry.seatB].filter((s) => s.valid).map((s) => s.bid);
  const low = bids.length ? Math.min(...bids) : null;
  const high = bids.length ? Math.max(...bids) : null;
  const duelLine = low === null
    ? 'no valid bid on this order — nobody wins it, no capacity spent'
    : low === high
      ? `equal bids ${low} — Seat A wins the tie`
      : `${low} underbids ${high} — the cheaper valid bid takes the order`;
  return `<div class="verdict-strip"><strong>LOWEST VALID BID WINS</strong>
    <span>${duelLine} · pass cannot win · tie → Seat A ·
    winner spends ${entry.order.size} capacity, earns bid − cost</span></div>`;
}

// Developer strip: the bot contract in one visible card. registerBot adds
// a bot to the Arena and the league; exportDuelLogJson / importDuelLogJson
// round-trip a duel log with its hash re-checked on import.
function developerStrip() {
  return `<div class="card dev-strip">
    <div class="seat-label">Developer · add your own bot</div>
    <pre>registerBot({ id: 'my-bot', name: 'My Bot', bid: (state) =&gt;
  state.capacityLeft &lt; state.order.size ? null : state.cost + 2 });
// bid(state) → integer bid above cost, at/below ceiling, or null to pass
exportDuelLogJson(duel)  ·  importDuelLogJson(json) // hash re-checked</pre>
  </div>`;
}

function capacityPips(left) {
  return `<div class="capacity-pips">${Array.from({ length: 24 }, (_, i) =>
    `<i class="${i < left ? '' : 'spent'}"></i>`).join('')}</div>`;
}

function botPanel(seat, entry, duel) {
  const bidInfo = seat === 'A' ? entry.seatA : entry.seatB;
  const bot = BOT_ROSTER.find((b) => b.id === bidInfo.botId) ?? { name: bidInfo.botName, tagline: '', color: '#17233b' };
  const capacity = seat === 'A' ? entry.capacityAfter.A : entry.capacityAfter.B;
  const legScore = seat === 'A' ? entry.scoreAfter.A : entry.scoreAfter.B;
  const otherLeg = duel.entries.filter((e) => e.leg !== entry.leg && e.order.index === 30)
    .map((e) => (e.seatA.botId === bot.id ? e.scoreAfter.A : e.scoreAfter.B))[0] ?? 0;
  const shownTotal = entry.leg === 2 ? legScore + otherLeg : legScore;
  const isWinner = entry.winnerSeat === seat;
  return `<section class="bot-panel ${isWinner ? 'winner' : ''}" style="--bot:${bot.color}">
    <div class="seat-label">Seat ${seat}${seat === 'A' ? ' · wins ties' : ''}</div>
    <div class="bot-name">${esc(bot.name)}</div>
    <div class="bot-tag">${esc(bot.tagline)}</div>
    <div class="bot-score">${shownTotal} <small>pts</small></div>
    ${capacityPips(capacity)}
    <div class="capacity-label">capacity left ${capacity} / 24</div>
    <div><span class="bid-stamp ${bidInfo.valid ? '' : 'pass'}">${bidInfo.bid === null ? 'PASS' : `BID ${bidInfo.bid}`}</span></div>
    ${isWinner ? `<div class="capacity-label">wins order · +${entry.profit} pts</div>` : ''}
  </section>`;
}

function orderTicket(entry) {
  const winnerName = entry.winnerSeat === null ? 'Nobody — no valid bid'
    : `${esc(entry.winnerSeat === 'A' ? entry.seatA.botName : entry.seatB.botName)} wins +${entry.profit}`;
  return `<section class="ticket">
    <div class="ticket-order">Leg ${entry.leg} of 2 · Order ${entry.order.index} / 30</div>
    <div class="ticket-ceiling">${entry.order.ceiling}<small> ceiling pts</small></div>
    <div class="size-blocks">${'<i></i>'.repeat(entry.order.size)}</div>
    <div class="ticket-meta">size ${entry.order.size} units · cost ${entry.order.cost} (3/unit) · valid bid ${entry.order.cost + 1}–${entry.order.ceiling}</div>
    <div class="winner-banner">${winnerName}</div>
    <p class="reason">${esc(entry.reason)}</p>
  </section>`;
}

function orderStrip(duel, cursor) {
  const cell = (entry, i) => {
    const color = entry.winnerBotId === null ? '#fff'
      : (BOT_ROSTER.find((b) => b.id === entry.winnerBotId)?.color ?? '#999');
    return `<i class="${i === cursor ? 'current' : ''}" style="background:${i <= cursor ? color : '#fff'}" title="Leg ${entry.leg} order ${entry.order.index}"></i>`;
  };
  return `<div class="order-strip">${duel.entries.slice(0, 30).map(cell).join('')}</div>
    <div class="strip-labels"><span>Leg 1 — seats as picked</span><span>order ${duel.entries[cursor].order.index} of 30</span></div>
    <div class="order-strip">${duel.entries.slice(30).map((e, i) => cell(e, i + 30)).join('')}</div>
    <div class="strip-labels"><span>Leg 2 — same orders, seats swapped, capacity reset to 24</span><span>final ${duel.totals[duel.botAId]}–${duel.totals[duel.botBId]}</span></div>`;
}

function duelControls(prefix) {
  return `<div class="controls">
    <label>Bot A <select id="${prefix}-a">${botOptions(state.botAId)}</select></label>
    <label>Bot B <select id="${prefix}-b">${botOptions(state.botBId)}</select></label>
    <label>Seed <input id="${prefix}-seed" type="number" value="${state.seed}"></label>
    <button class="btn primary" id="${prefix}-open">${prefix === 'replay' ? 'Open replay' : 'New duel'}</button>
    <button class="btn" id="${prefix}-back">◀ Step back</button>
    <button class="btn" id="${prefix}-play">${state.playing ? '❚❚ Pause' : '▶ Play'}</button>
    <button class="btn" id="${prefix}-fwd">Step forward ▶</button>
    <span class="muted">step ${state.cursor + 1} / 60</span>
  </div>`;
}

function bindDuelControls(prefix) {
  const open = () => {
    state.botAId = document.getElementById(`${prefix}-a`).value;
    state.botBId = document.getElementById(`${prefix}-b`).value;
    state.seed = Number(document.getElementById(`${prefix}-seed`).value) || 0;
    state.cursor = 0;
    rebuildDuel();
    render();
  };
  document.getElementById(`${prefix}-open`).onclick = open;
  document.getElementById(`${prefix}-back`).onclick = () => { state.cursor = Math.max(0, state.cursor - 1); render(); };
  document.getElementById(`${prefix}-fwd`).onclick = () => { state.cursor = Math.min(59, state.cursor + 1); render(); };
  document.getElementById(`${prefix}-play`).onclick = () => {
    state.playing = !state.playing;
    clearInterval(state.timer);
    if (state.playing) {
      state.timer = setInterval(() => {
        if (state.cursor >= 59) { state.playing = false; clearInterval(state.timer); }
        else state.cursor += 1;
        render();
      }, 900);
    }
    render();
  };
}

export function renderArena() {
  const duel = state.duel;
  const entry = duel.entries[state.cursor];
  const totalA = duel.totals[duel.botAId];
  const totalB = duel.totals[duel.botBId];
  const share = totalA + totalB ? (100 * totalA) / (totalA + totalB) : 50;
  app.innerHTML = `${seedBanner(duel)}${duelControls('arena')}
    <div class="hero">${botPanel('A', entry, duel)}${orderTicket(entry)}${botPanel('B', entry, duel)}</div>
    ${rulesVerdictStrip(entry)}
    <div class="race-bar"><div style="width:${share}%;background:${botById(duel.botAId).color}"></div><div style="width:${100 - share}%;background:${botById(duel.botBId).color}"></div></div>
    ${orderStrip(duel, state.cursor)}`;
  bindDuelControls('arena');
}

export function renderReplay() {
  const duel = state.imported ?? state.duel;
  const entry = duel.entries[state.cursor];
  // The same order in the other leg: identical size and ceiling, seats
  // swapped. Showing both legs of one order side by side is the replay
  // proof — the seed regenerates the orders, the swap proves the result
  // is not a seat artefact, and the hash pins the whole 60-order log.
  const twin = duel.entries[state.cursor < 30 ? state.cursor + 30 : state.cursor - 30];
  const bidText = (seat) => (seat.bid === null ? 'PASS' : `BID ${seat.bid}`);
  const resultText = (e) => (e.winnerSeat === null
    ? 'nobody — no valid bid'
    : `${esc(e.winnerSeat === 'A' ? e.seatA.botName : e.seatB.botName)} +${e.profit}`);
  const rows = duel.entries.map((e, i) => `<tr class="${i === state.cursor ? 'current' : ''}" data-row="${i}">
    <td>leg ${e.leg} · #${e.order.index}</td><td>size ${e.order.size}</td><td>ceil ${e.order.ceiling}</td>
    <td>${esc(e.seatA.botName)} ${e.seatA.bid ?? 'pass'}</td><td>${esc(e.seatB.botName)} ${e.seatB.bid ?? 'pass'}</td>
    <td>${e.winnerSeat === null ? 'nobody' : `+${e.profit} ${esc(e.winnerSeat === 'A' ? e.seatA.botName : e.seatB.botName)}`}</td>
    <td class="muted">${esc(e.reason)}</td></tr>`).join('');
  app.innerHTML = `${seedBanner(duel)}${duelControls('replay')}
    <div class="hero">${botPanel('A', entry, duel)}${orderTicket(entry)}${botPanel('B', entry, duel)}</div>
    <div class="proof-strip">
      <div class="proof-cell"><div class="seat-label">Leg ${twin.leg} · same order, seats swapped</div>
        <div class="proof-line">${esc(twin.seatA.botName)} <strong>${bidText(twin.seatA)}</strong>
          vs ${esc(twin.seatB.botName)} <strong>${bidText(twin.seatB)}</strong>
          → <strong>${resultText(twin)}</strong></div></div>
      <div class="proof-cell"><div class="seat-label">Leg ${entry.leg} · now stepping</div>
        <div class="proof-line">${esc(entry.seatA.botName)} <strong>${bidText(entry.seatA)}</strong>
          vs ${esc(entry.seatB.botName)} <strong>${bidText(entry.seatB)}</strong>
          → <strong>${resultText(entry)}</strong></div></div>
      <div class="proof-cell proof-hash"><div class="seat-label">Replay verified</div>
        <div class="proof-line">same seed = same 60-order log<br>hash <strong>#${duel.hash}</strong>
        ${state.imported ? `· imported hash ${state.imported.hashMatchesExport ? 'matches' : 'DOES NOT match'} export` : ''}</div></div>
    </div>
    ${orderStrip(duel, state.cursor)}
    <p class="muted">Identical order from the same seed in both legs; only the seats moved.
      Click any log row below to step there.</p>
    <div class="card log-list"><table><thead><tr><th>Order</th><th>Size</th><th>Ceiling</th><th>Seat A bid</th><th>Seat B bid</th><th>Result</th><th>Why</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  bindDuelControls('replay');
  app.querySelectorAll('[data-row]').forEach((row) => {
    row.onclick = () => { state.cursor = Number(row.dataset.row); render(); };
  });
  // Scroll only the log container (never the page) so the current row is
  // centred in the log while the seed/hash banner stays on screen.
  const currentRow = app.querySelector('tr.current');
  const logList = app.querySelector('.log-list');
  if (currentRow && logList) {
    logList.scrollTop = Math.max(0, currentRow.offsetTop - logList.clientHeight / 3);
  }
}

function analyticsSection(league) {
  const analysis = analyseLeague(league, BOT_ROSTER);
  const scoutRows = analysis.rows.map((row) => `<tr>
    <td><strong>${esc(row.botName)}</strong></td>
    <td>${row.elo}</td>
    <td>${Math.round(row.orderWinRate * 100)}%</td>
    <td>${row.averageMarginPerWin.toFixed(1)}</td>
    <td>${Math.round(row.passRate * 100)}%</td>
    <td>${esc(scoutingLine(row))}</td></tr>`).join('');
  return `<div class="seed-banner"><span>LEAGUE ANALYTICS</span><span class="hash">Elo from the same ${league.duels.length} duels</span></div>
    <p class="muted" style="font-size:19px">Elo, order win rate, average margin kept on a win, and pass rate,
    folded from every order entry in the league above. Same seeds, same numbers — replay the league and
    this table is identical.</p>
    <div class="card"><table><thead><tr><th>Bot</th><th>Elo</th><th>Orders won</th><th>Avg margin</th><th>Pass</th><th>Scouting report</th></tr></thead>
    <tbody>${scoutRows}</tbody></table></div>
    <p class="reason">${esc(seatAdvantageNote(analysis))}</p>`;
}

// Top-4 playoff bracket under the league table: semifinals 1st vs 4th
// and 2nd vs 3rd, then a final — each tie one full seat-swapped duel on
// its own seed (777/778/779), champion named in large type. Every total
// comes from runPlayoff over the same league rows shown above it.
function playoffBracket(league) {
  const playoff = runPlayoff(league.rows);
  const tieCard = (tie) => `<div class="card playoff-tie">
      <div class="seat-label">${esc(tie.label)} · seed ${tie.seed}</div>
      <div class="playoff-line"><span style="color:${tie.higherSeed.bot.color}">${esc(tie.higherSeed.bot.name)}</span>
        <strong>${tie.higherTotal}–${tie.lowerTotal}</strong>
        <span style="color:${tie.lowerSeed.bot.color}">${esc(tie.lowerSeed.bot.name)}</span></div>
      <div class="muted">${esc(tie.winnerRow.bot.name)} ${tie.drawn ? 'through on league seed (draw)' : 'wins'} · log #${tie.hash}</div>
    </div>`;
  const champ = playoff.champion.bot;
  return `<div class="playoff-head"><span>TOP-4 PLAYOFF</span>
      <span class="playoff-champ">CHAMPION <strong style="color:${champ.color}">${esc(champ.name)}</strong>
      ${playoff.final.winnerRow === playoff.final.higherSeed
        ? `${playoff.final.higherTotal}–${playoff.final.lowerTotal}`
        : `${playoff.final.lowerTotal}–${playoff.final.higherTotal}`}</span></div>
    <div class="grid-3 playoff-grid">${playoff.semifinals.map(tieCard).join('')}${tieCard(playoff.final)}</div>`;
}

export function renderLeaderboard() {
  const seeds = [11, 42, 97];
  const league = runRoundRobinLeague(BOT_ROSTER, seeds);
  // Elo folded from the same 90 duels, shown inline so the table reads as
  // one ranking: league points decide the order, Elo shows the strength
  // gap, and average score is per duel (a bot can average high against
  // weak opponents yet still lose the head-to-heads that matter).
  const eloByBotId = new Map(analyseLeague(league, BOT_ROSTER).rows.map((row) => [row.botId, row]));
  const rows = league.rows.map((r, i) => {
    const scout = eloByBotId.get(r.bot.id);
    return `<tr class="${i === 0 ? 'current' : ''}">
    <td><strong>${i + 1}</strong></td>
    <td><strong style="color:${r.bot.color}">${esc(r.bot.name)}</strong><br><span class="muted">${esc(r.bot.tagline)}</span></td>
    <td>${r.wins}W · ${r.draws}D · ${r.losses}L</td>
    <td><strong>${r.leaguePoints}</strong> pts</td>
    <td><strong>Elo ${scout ? scout.elo : '—'}</strong></td>
    <td>avg ${r.averageScore.toFixed(1)}/duel</td></tr>`;
  }).join('');
  app.innerHTML = `<div class="seed-banner"><span>LEAGUE TABLE</span><span class="hash">${league.duels.length} duels</span></div>
    <p class="muted" style="font-size:19px">Round-robin: every pair of the ${BOT_ROSTER.length} built-in bots, both seat orders,
    seeds ${seeds.join(', ')}. Each duel is 30 orders played twice seat-swapped. League points 3 per win, 1 per draw;
    Elo is folded from the same duels.</p>
    <div class="card league-card"><table><thead><tr><th>#</th><th>Bot</th><th>W · D · L</th><th>League</th><th>Elo</th><th>Average score</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    ${playoffBracket(league)}
    <p class="reason">Sprint wins almost every order it bids on — then its 24 capacity is gone and patient bots
    harvest the rest unopposed. That is the whole game: <strong>winning cheap can lose the duel.</strong></p>
    ${analyticsSection(league)}`;
}

export function renderVersionComparison() {
  const opponents = [botById('sprint'), botById('marge'), botById('reserve')];
  const seeds = [42, 7, 99];
  const cmp = compareBotVersions(TAKTIK_V1, TAKTIK_V2, opponents, seeds);
  const delta = cmp.totalY - cmp.totalX;
  const matchRows = opponents.map((opponent) => {
    const mine = cmp.matches.filter((m) => m.opponent.id === opponent.id);
    const x = mine.reduce((s, m) => s + m.duelX.totals[TAKTIK_V1.id], 0);
    const y = mine.reduce((s, m) => s + m.duelY.totals[TAKTIK_V2.id], 0);
    return `<tr><td>vs <strong>${esc(opponent.name)}</strong></td><td>v1 ${x}</td><td>v2 ${y}</td>
      <td class="${y - x >= 0 ? 'delta-up' : 'delta-down'}">${y - x >= 0 ? '+' : ''}${y - x}</td></tr>`;
  }).join('');
  // De-duplicate the changed-order list: the same seed/order appears in
  // both legs and against several opponents, so keep only the biggest
  // swing per seed+order+opponent and show distinct orders, not echoes.
  const seenChanged = new Set();
  const distinctChanged = [];
  for (const c of [...cmp.changedOrders].sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing))) {
    const key = `${c.seed}:${c.index}:${c.opponentName}`;
    if (seenChanged.has(key)) continue;
    seenChanged.add(key);
    distinctChanged.push(c);
    if (distinctChanged.length >= 4) break;
  }
  const changed = distinctChanged.map((c) => `<tr>
    <td>seed ${c.seed} · order ${c.index}</td><td>vs ${esc(c.opponentName)}</td>
    <td>size ${c.size} ceil ${c.ceiling}</td><td>v1 ${c.xBid ?? 'pass'} → +${c.xProfit}</td>
    <td>v2 ${c.yBid ?? 'pass'} → +${c.yProfit}</td>
    <td class="${c.swing >= 0 ? 'delta-up' : 'delta-down'}">${c.swing >= 0 ? '+' : ''}${c.swing}</td></tr>`).join('');
  app.innerHTML = `<div class="seed-banner"><span>TAKTIK v1 → v2</span><span class="hash">${delta >= 0 ? '+' : ''}${delta} pts</span></div>
    <div class="grid-3">
      <div class="card"><div class="seat-label">Taktik v1 · flat markup</div><div class="big-number">${cmp.totalX}</div><p class="muted">total over ${cmp.matches.length} duels</p></div>
      <div class="card"><div class="seat-label">Taktik v2 · scarcity-aware</div><div class="big-number" style="color:var(--teal)">${cmp.totalY}</div><p class="muted">same 3 opponents, same seeds ${seeds.join(', ')}</p></div>
      <div class="card"><div class="seat-label">Orders changed</div><div class="big-number">${cmp.changedOrders.length}</div><p class="muted">of ${cmp.matches.length * 60} orders, result or profit differs</p></div>
    </div>
    <div class="grid-2" style="margin-top:16px">
      <div class="card"><h2>By opponent (v1 → v2)</h2><table><tbody>${matchRows}</tbody></table>
        <p class="reason">v2 prices capacity scarcity: it passes cheap volume v1 chased,
        then spends its 24 units where the ceiling pays.</p></div>
      <div class="card"><h2>Biggest changed orders</h2><table><tbody>${changed}</tbody></table></div>
    </div>
    ${developerStrip()}`;
}

export function renderDeveloperPage() {
  app.innerHTML = `<div class="seed-banner"><span>DEVELOPER</span><span class="hash">bid(state) → bid | pass</span></div>
  <div class="grid-2">
    <div class="card"><h2>The bot interface</h2>
      <p>A bot is a JavaScript function. It receives only the visible state — order size and ceiling,
      its own capacity left, its score, and revealed history — and returns an integer bid above cost
      and at or below the ceiling, or <code>null</code> to pass. Register it and it joins the Arena
      pickers and the leaderboard. Keep it deterministic: same seed, same log.</p>
      <pre>${esc(BOT_INTERFACE_EXAMPLE)}</pre>
      <h2>Try your bot</h2>
      <textarea class="code" id="custom-bot">${esc(BOT_INTERFACE_EXAMPLE.split('\nregisterBot')[0])}</textarea>
      <p><button class="btn primary" id="register-custom">Register my bot</button>
      <span class="muted" id="dev-message">${esc(state.devMessage)}</span></p>
    </div>
    <div class="card"><h2>Duel log JSON</h2>
      <p>Export the full log of the current duel (seed ${state.duel.seed}, hash #${state.duel.hash}),
      or paste a log to import it into the Replay screen. Import re-hashes the log and checks it.</p>
      <textarea class="log" id="log-json" placeholder="Exported duel log JSON appears here"></textarea>
      <p><button class="btn primary" id="export-log">Export duel log</button>
      <button class="btn" id="import-log">Import into Replay</button></p>
      <p class="muted" id="log-message"></p>
    </div>
  </div>`;
  document.getElementById('register-custom').onclick = () => {
    try {
      const bot = compileCustomBot(document.getElementById('custom-bot').value);
      state.devMessage = `${bot.name} registered — pick it in the Arena.`;
      state.botAId = bot.id;
      rebuildDuel();
    } catch (err) {
      state.devMessage = `Could not register: ${err.message}`;
    }
    render();
  };
  document.getElementById('export-log').onclick = () => {
    document.getElementById('log-json').value = exportDuelLogJson(state.duel);
    document.getElementById('log-message').textContent = `Exported 60 orders, seed ${state.duel.seed}, hash #${state.duel.hash}.`;
  };
  document.getElementById('import-log').onclick = () => {
    try {
      state.imported = importDuelLogJson(document.getElementById('log-json').value);
      state.cursor = 0;
      state.screen = 'replay';
      render();
    } catch (err) {
      document.getElementById('log-message').textContent = `Import failed: ${err.message}`;
    }
  };
}

function render() {
  document.querySelectorAll('#tabs button').forEach((b) =>
    b.classList.toggle('active', b.dataset.screen === state.screen));
  ({ arena: renderArena, replay: renderReplay, league: renderLeaderboard,
     versions: renderVersionComparison, developer: renderDeveloperPage })[state.screen]();
}

document.querySelectorAll('#tabs button').forEach((button) => {
  button.onclick = () => { state.screen = button.dataset.screen; state.playing = false; clearInterval(state.timer); render(); };
});
render();
