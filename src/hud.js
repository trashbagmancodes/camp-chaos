// HUD DOM construction, minimap base, briefings and result cards. No Three.js here.
import { getMap } from '../shared/maps.js';
import { getCosmetic } from '../shared/cosmetics.js';
import { TEAM_NAMES } from '../shared/sim.js';

export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
export function streakTitle(n) {
  if (n >= 8) return 'HR NIGHTMARE';
  if (n >= 7) return 'GLOBAL THREAT';
  if (n >= 6) return 'UNSTOPPABLE';
  if (n >= 5) return 'RAMPAGE';
  if (n >= 4) return 'TRIPLE THREAT';
  if (n >= 3) return 'DOUBLE TROUBLE';
  return 'FIRST BLOOD';
}
export function swatch(cos) {
  const s = getCosmetic(cos?.skin);
  const h = getCosmetic(cos?.helmet);
  return `<span class="swatch" style="background:linear-gradient(135deg, ${s?.colors?.a || '#5f6d44'} 0 55%, ${s?.colors?.b || '#3f4b2e'} 55% 100%)"><i style="background:${h?.color || s?.colors?.c || '#7f8a5c'}"></i></span>`;
}

export function buildHudDom(hud, playerName) {
  hud.innerHTML = `
  <div id="hud-vignette"></div>
  <div id="hud-damage"></div>
  <div id="tags"></div>
  <div id="hud-top">
    <div class="hud-chip hud-left"><span class="chip-k">YOUR KILLS</span><b id="hud-kills">0</b><span class="chip-goal">/ <span id="hud-goal">25</span></span></div>
    <div id="hud-timer-wrap"><div id="hud-match">FOB DUSTBOWL</div><div id="hud-timer">5:00</div><div id="hud-objective">FIRST TO <b id="hud-objective-k">25</b> KILLS</div><div id="hud-teamscore"></div></div>
    <div class="hud-chip hud-right"><span class="chip-k">ALIVE</span><b id="hud-alive">1</b><span class="chip-goal">/ <span id="hud-total">1</span></span></div>
  </div>
  <div id="minimap-wrap"><canvas id="minimap" width="180" height="180"></canvas><div class="mm-label">SECTOR MAP</div></div>
  <div id="killfeed"></div>
  <div id="streak"><div class="streak-big"></div><div class="streak-sub"></div></div>
  <div id="scope"><div class="scope-mask"></div><div class="scope-h"></div><div class="scope-v"></div><div class="scope-dot"></div><div class="scope-info" id="scope-info">ZOOM 3.2×</div></div>
  <div id="crosshair"><i class="ch t"></i><i class="ch b"></i><i class="ch l"></i><i class="ch r"></i><i class="ch dot"></i></div>
  <div id="hitmarker"><i></i><i></i><i></i><i></i></div>
  <div id="reload-ui"><div class="rl-label">RELOADING</div><div class="rl-bar"><i id="reload-fill"></i></div></div>
  <div id="prompt"></div>
  <div id="hud-health"><div class="hud-label">VITALS</div><div class="hp-row"><span id="hp-num">100</span><div class="hp-bar"><i id="hp-fill"></i></div></div><div id="hud-name">${esc(playerName)}</div></div>
  <div id="hud-weapon"><div class="hud-label" id="wp-class">ASSAULT RIFLE</div><div id="wp-name">Junkr-40</div><div class="ammo-row"><span id="wp-ammo">24</span><span id="wp-reserve">/ ∞</span></div><div class="wp-bar"><i id="wp-fill"></i></div><div id="wp-status"></div><div id="wp-alt"></div><div id="wp-hint">LMB fire · RMB aim · Q alt-fire · R reload · E swap</div></div>
  <div id="death"><div class="death-stripe"></div><div class="death-title" id="death-title">YOU GOT PAPERWORK'D</div><div class="death-sub" id="death-sub"></div><div class="death-timer" id="death-timer"></div></div>
  <div id="scoreboard"></div>
  <div id="hud-hint">TAB scores · Q alt-fire · E swap · V 1st/3rd view · ESC pause</div>
  <div id="hud-toast"></div>`;
  const ids = ['hud-kills', 'hud-goal', 'hud-timer', 'hud-match', 'hud-objective', 'hud-objective-k', 'hud-teamscore', 'hud-alive', 'hud-total', 'minimap', 'killfeed', 'streak', 'scope', 'scope-info', 'crosshair', 'hitmarker', 'reload-ui', 'reload-fill', 'prompt', 'hp-num', 'hp-fill', 'hud-name', 'hud-weapon', 'hud-health', 'wp-class', 'wp-name', 'wp-ammo', 'wp-reserve', 'wp-fill', 'wp-status', 'wp-alt', 'death', 'death-title', 'death-sub', 'death-timer', 'scoreboard', 'tags', 'hud-damage', 'hud-vignette', 'hud-toast', 'hud-hint', 'hud-timer-wrap'];
  const refs = {};
  for (const id of ids) refs[id] = hud.querySelector('#' + id);
  return refs;
}

const MM_COLORS = {
  concrete: '#8f8f84', plaster: '#cbb997', sandwall: '#b99a6a', snowwall: '#cfdeea', darkwall: '#3b455b',
  metal: '#74828d', wood: '#8a633e', brick: '#8d4d3f', ice: '#93d4ee', roof: '#615d55', snowroof: '#dce9f2',
  roofdark: '#333b4e', sandbag: '#9a8a65', hazard: '#e7b21c', hedge: '#3f7a45', clubwall: '#e2d4b0', roofclub: '#6b4638',
  container_red: '#a6322b', container_blue: '#2f5f96', container_green: '#3f7050', container_yellow: '#d3a12a',
  container_rust: '#8a4a2e', container_teal: '#268787', container_orange: '#cf6a2a',
};

export function buildMinimapBase(mapId, size = 180) {
  const map = getMap(mapId);
  const c = document.createElement('canvas'); c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const B = map.bounds + 2, scale = size / (B * 2);
  const bg = map.theme === 'neon' ? '#0d1322' : map.theme === 'snow' ? '#b8ccdb' : map.theme === 'club' ? '#6f9b53' : map.theme === 'warehouse' ? '#77756d' : '#b99463';
  ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size);
  // subtle grid
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i++) { const p = (i / 10) * size; ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke(); }
  const boxes = [...map.boxes].sort((a, b) => a.maxY - b.maxY);
  for (const b of boxes) {
    const x = (b.minX + B) * scale, y = (b.minZ + B) * scale, w = (b.maxX - b.minX) * scale, d = (b.maxZ - b.minZ) * scale;
    ctx.fillStyle = MM_COLORS[b.mat] || '#8a8a8a';
    ctx.globalAlpha = b.kind === 'roof' ? 0.82 : 1;
    ctx.fillRect(x, y, Math.max(w, 1.4), Math.max(d, 1.4));
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.7; ctx.strokeRect(x, y, Math.max(w, 1.4), Math.max(d, 1.4));
  }
  // jump pads
  for (const p of map.jumpPads) {
    const x = (p.x + B) * scale, y = (p.z + B) * scale;
    ctx.strokeStyle = '#ffb43a'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.stroke();
    ctx.fillStyle = '#ffb43a'; ctx.beginPath(); ctx.arc(x, y, 1.8, 0, 7); ctx.fill();
  }
  // border
  ctx.strokeStyle = map.theme === 'neon' ? '#4de8ff' : map.theme === 'club' ? '#f2e2b0' : '#f0b24a'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, size - 2, size - 2);
  return c;
}

export function briefingHtml({ mapId, mode, players, targetKills, duration, startsIn, roomName, matchMode }) {
  const map = getMap(mapId);
  const tdm = matchMode === 'tdm';
  const chip = (p) => `<span class="roster-chip ${p.isBot ? 'bot' : 'human'}">${swatch(p.cos)}${esc(p.name)}</span>`;
  const roster = tdm
    ? [0, 1].map((t) => `<div class="roster-row"><span class="team-label t${t}">${TEAM_NAMES[t]}</span>${players.filter((p) => (p.team ?? 0) === t).map(chip).join('')}</div>`).join('')
    : `<div class="roster-row">${players.map(chip).join('')}</div>`;
  const bots = players.filter((p) => p.isBot).length;
  const objective = tdm ? `First team to ${targetKills} kills` : `First to ${targetKills} kills`;
  const squad = tdm ? `4v4 (${bots} bots)` : `${players.length} (${bots} bots)`;
  return `<div class="modal-card briefing-card">
    <div class="eyebrow">${mode === 'offline' ? 'OFFLINE FIELD EXERCISE' : 'LIVE DEPLOYMENT'} · ${tdm ? 'TEAM DEATHMATCH' : 'FREE-FOR-ALL'} · ${esc(roomName || 'CAMP CHAOS')}</div>
    <h2>${esc(map.name)}</h2>
    <p class="modal-blurb">${esc(map.blurb)}</p>
    <div class="brief-stats">
      <div><span>OBJECTIVE</span><b>${objective}</b></div>
      <div><span>TIME LIMIT</span><b>${fmtTime(duration)}</b></div>
      <div><span>SQUAD SIZE</span><b>${squad}</b></div>
    </div>
    ${roster}
    <div class="controls-grid">
      <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move</span><span><kbd>Mouse</kbd> aim · <kbd>LMB</kbd> fire · <kbd>RMB</kbd> aim down sights</span>
      <span><kbd>Space</kbd> jump</span><span><kbd>Shift</kbd> sprint · <kbd>R</kbd> reload · <kbd>E</kbd> swap weapon</span>
      <span><kbd>Q</kbd> or <kbd>MMB</kbd> alt-fire · every gun has its own trick</span><span><kbd>V</kbd> switch 1st / 3rd person view</span>
      <span><kbd>Tab</kbd> scores · <kbd>Esc</kbd> pause · rocket-jump with explosions at your feet</span>
    </div>
    <div class="brief-action"><button class="btn btn-primary btn-big" id="btn-deploy">BOOTS ON THE GROUND</button><span class="count-note">Match starts in <b id="modal-count">${Number(startsIn || 0).toFixed(1)}</b>s — click to capture your mouse</span></div>
  </div>`;
}

export function resultsHtml({ results, winnerId, reason, reward, coins, mode, isHost, targetKills, mapId, matchMode, winnerTeam, teamScores }) {
  const map = getMap(mapId);
  const tdm = matchMode === 'tdm';
  const winner = results.find((r) => r.id === winnerId) || results[0];
  const teamWin = tdm && (winnerTeam === 0 || winnerTeam === 1);
  const scores = Array.isArray(teamScores) ? teamScores : [0, 1].map((t) => results.filter((r) => (r.team ?? 0) === t).reduce((n, r) => n + (r.kills || 0), 0));
  const isWinnerRow = (r) => (tdm ? !!(teamWin && r.team === winnerTeam) : (r.id === winnerId || !!r.winner));
  const rows = results.map((r, i) => `<tr class="${isWinnerRow(r) ? 'winner' : ''}">
      <td class="rk">${i + 1}</td>
      ${tdm ? `<td><span class="team-label t${r.team ?? 0}">${TEAM_NAMES[r.team ?? 0]}</span></td>` : ''}
      <td class="nm">${esc(r.name)}${r.isBot ? ' <em>BOT</em>' : ''}</td>
      <td>${r.kills}</td><td>${r.deaths}</td><td>${r.hsKills ?? 0}</td><td>×${r.bestStreak ?? 0}</td>
    </tr>`).join('');
  const reasonText = tdm
    ? (reason === 'time' ? 'Time expired — the team with more kills takes it.' : 'Team kill target reached. Paperwork filed.')
    : (reason === 'time' ? 'Time expired — highest kill count takes it.' : 'Kill target reached. Paperwork filed.');
  const title = tdm ? (teamWin ? `${TEAM_NAMES[winnerTeam]} WINS` : 'DRAW') : (winner ? `${esc(winner.name)} WINS` : 'DRAW');
  const scoreLine = tdm ? `<div class="result-teamscore"><span class="team-label t0">ALPHA · ${scores[0]}</span><b>VS</b><span class="team-label t1">BRAVO · ${scores[1]}</span></div>` : '';
  let actions = '';
  if (mode === 'offline') actions = `<button class="btn btn-primary" id="btn-again">PLAY AGAIN</button><button class="btn btn-ghost" id="btn-menu">MAIN MENU</button>`;
  else if (isHost) actions = `<button class="btn btn-primary" id="btn-rematch">BACK TO LOBBY</button><button class="btn btn-ghost" id="btn-menu">LEAVE LOBBY</button>`;
  else actions = `<span class="wait-note">Waiting for the host to call a rematch…</span><button class="btn btn-ghost" id="btn-menu">LEAVE LOBBY</button>`;
  return `<div class="modal-card results-card">
    <div class="eyebrow">AFTER-ACTION REPORT · ${esc(map.name)} · ${tdm ? 'TEAM DEATHMATCH 4v4' : 'FREE-FOR-ALL'}</div>
    <h2 class="winner-line">${title}</h2>
    <p class="modal-blurb">${reasonText}</p>
    ${scoreLine}
    <div class="payout-row"><span class="payout-badge">+${reward} CREDITS</span><span class="payout-note">Balance: ${coins} · Kills pay 8, winner bonus 160, participation 25</span></div>
    <div class="result-table-wrap"><table class="result-table">
      <thead><tr><th>#</th>${tdm ? '<th>TEAM</th>' : ''}<th>CALLSIGN</th><th>KILLS</th><th>DEATHS</th><th>HEADSHOTS</th><th>BEST STREAK</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <div class="modal-actions">${actions}</div>
  </div>`;
}
