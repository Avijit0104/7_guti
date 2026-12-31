// Start-up, menu flow and the main loop.
import * as THREE from '../vendor/three.module.min.js';
import { C, TEAMS, stepLocal, aimDir, inBase, roundPoints, FIELD, FIELDS, LAYOUTS, applyField } from './config.js';
import { buildWorld } from './world.js';
import { View, P } from './view.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Sim } from './sim.js';
import { HostNet, GuestNet, makeCode, getIce } from './net.js';
import { RoomListing } from './rooms.js';
import { sfx, unlockAudio, toggleMute } from './audio.js';
import { loadRiggedModels } from './rigged.js';
import { glowPulse } from './glow.js';
import { CHARACTER_NAMES, CAST } from './cast.js';
import { loadKidPeople as loadPeople, KidPerson } from './kidperson.js';
import { characterPortraits } from './portraits.js';
import { Minimap } from './minimap.js';
import { solveThrow, targets, MAX_RANGE, pulseAt, strengthOf } from './aim.js';

const $ = (id) => document.getElementById(id);
const input = new Input();
const hud = new Hud();
document.body.classList.toggle('touch', input.isTouch);

// ---------- renderer ----------
const quality = { shadows: true, shadowSize: input.isTouch ? 1024 : 2048, low: input.isTouch, maxPR: input.isTouch ? 1.25 : 2 };
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !input.isTouch, powerPreference: 'high-performance' });
let pixelRatio = Math.min(devicePixelRatio || 1, quality.maxPR);
renderer.setPixelRatio(pixelRatio);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 900);
const world = buildWorld(scene, quality);
const view = new View(scene, camera);
const minimap = new Minimap($('minimap'));
addEventListener('keydown', (e) => { if ((e.key === 'm' || e.key === 'M') && mode !== 'menu' && document.activeElement.tagName !== 'INPUT') minimap.toggle(); });
function resize() {
  const w = window.visualViewport ? window.visualViewport.width : innerWidth;
  const h = window.visualViewport ? window.visualViewport.height : innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 200));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
resize();

// ---------- fullscreen helpers ----------
function isFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}
function requestFullscreenMode() {
  const el = document.documentElement;
  const rfs = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
  if (rfs && !isFullscreen()) {
    try {
      const p = rfs.call(el);
      if (p && p.catch) p.catch(() => {});
    } catch (_) {}
  }
  if (screen.orientation && screen.orientation.lock) {
    try { screen.orientation.lock('landscape').catch(() => {}); } catch (_) {}
  }
}
function toggleFullscreenMode() {
  if (!isFullscreen()) {
    requestFullscreenMode();
  } else {
    const efs = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
    if (efs) {
      try {
        const p = efs.call(document);
        if (p && p.catch) p.catch(() => {});
      } catch (_) {}
    }
  }
}
function updateFullscreenUI() {
  const full = isFullscreen();
  const icon = full ? '🗗' : '⛶';
  if ($('btnFull')) {
    $('btnFull').textContent = icon;
    $('btnFull').setAttribute('aria-label', full ? 'Exit fullscreen' : 'Enter fullscreen');
  }
  if ($('btnMenuFull')) {
    // corner marks pointing out (go full screen) or in (leave it)
    const d = full ? 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5' : 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5';
    $('btnMenuFull').innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
    $('btnMenuFull').setAttribute('aria-label', full ? 'Leave full screen' : 'Full screen');
  }
  if ($('btnLobbyFull')) $('btnLobbyFull').textContent = full ? '🗗 Exit' : '⛶ Fullscreen';
  setTimeout(resize, 100);
}
document.addEventListener('fullscreenchange', updateFullscreenUI);
document.addEventListener('webkitfullscreenchange', updateFullscreenUI);

// ---------- state ----------
let mode = 'menu';          // menu | solo | host | guest
let sim = null, hostNet = null, guestNet = null;
// Friends Night's open rooms (js/rooms.js): the host's room is listed while it lives; "Show on Friends Night"
// lets anyone join from the hub while the room waits in the lobby.
const listing = new RoomListing();
hud.getPics = () => portraits;
let roomOpen = true;
try { roomOpen = localStorage.getItem('sg_open') !== '0'; } catch (_) { /* private mode */ }
function roomInfo() {
  if (!sim || mode !== 'host') return null;
  const humans = sim.players.filter((p) => !p.bot).length;
  return { host: playerName(), players: humans, max: sim.teamSize * 2, open: roomOpen && sim.phase === 'lobby' && humans < sim.teamSize * 2 };
}
let myId = -1, snap = null, teamSize = 3;
const SLOW_TIME = 0.8;
let slowmoT = 0;
let aimPulse = 0, aimStrength = 0;
let fpp = false, holdT = 0, charging = false, netAcc = 0, sendAcc = 0, time = 0;
let wasMatchEnd = false;
const me = { x: 0, y: 0, z: 9, vy: 0, yaw: 0, pitch: -0.12, mv: 0, tp: -1 };
const aimVel = [0, 0, 0], aimV = new THREE.Vector3();
let aimSol = null, aimPt = null, aimPtS = null, aimSteady = 0, aimCancel = false;
let aimBase = null, aimAngS = 0, aimDistS = null; // the drag aim: the facing it started from, and its smoothed turn and reach
const AIM_ARC = 75 * Math.PI / 180; // how far either side of straight ahead a throw can go
const gaussish = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15; // about a normal spread, never wild
const events = [];

function nameOf(id) {
  const r = snap && snap.p.find((x) => x[P.ID] === id);
  if (r) return r[P.NAME];
  return sim && sim.players[id] ? sim.players[id].name : 'Player';
}
function teamOf(id) {
  const r = snap && snap.p.find((x) => x[P.ID] === id);
  return r ? r[P.TEAM] : (sim && sim.players[id] ? sim.players[id].team : 0);
}
const tag = (id) => `<b style="color:${TEAMS[teamOf(id)].css}">${String(nameOf(id)).replace(/[&<>]/g, '')}</b>`;
const tname = (t) => `<span style="color:${TEAMS[t].css}">${TEAMS[t].name}</span>`;

// ---------- events (sounds, banners, feed) ----------
// Phone vibration for the moments that matter to you (Android; iPhones ignore it).
function buzz(pattern) { try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (_) { /* not allowed */ } }
function flashHit() { const f = $('hitFlash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); }
function handleEvent(e) {
  view.onEvent(e, mode === 'menu' ? -1 : myId);
  if (mode === 'menu') return; // the menu background match stays silent
  const mine = e.id === myId;
  if (e.k === 'out' && mine) { buzz([70, 50, 160]); flashHit(); }
  else if (e.k === 'out' && e.by === myId) buzz(45);                 // you hit someone
  else if (e.k === 'scatter' && mine) buzz(e.n >= 7 ? [60, 40, 90] : 50); // your throw broke the stack
  else if (e.k === 'catch' && mine) buzz(30);
  else if (e.k === 'pick' && mine) buzz(18);
  else if (e.k === 'place' && mine) buzz([25, 40, 25]);
  else if (e.k === 'roundEnd' && e.w >= 0 && e.w === teamOf(myId)) buzz([40, 60, 40, 60, 80]);
  switch (e.k) {
    case 'round': sfx.whistle(); hud.banner(`Round ${e.n}<small>Teams take turns throwing, ${tname(e.at)} first</small>`); break;
    case 'turn': if (mine) hud.banner(input.isTouch ? 'Your throw!<small>Hold THROW and slide: sideways to turn, up to go further. Let go as the ring closes</small>' : 'Your throw!<small>Hold the mouse, point at the stack, let go as the ring closes</small>', 3); else { hud.banner(`${tname(e.t)}'s throw<small>${tag(e.id)} steps up${e.t === teamOf(myId) ? ', your team' : ''}</small>`, 1.6); hud.feed(`${tag(e.id)} steps up to throw`); } break;
    case 'throw': sfx.throw(); break;
    case 'bounce': sfx.bounce(e.v); break;
    case 'miss': sfx.miss(); hud.feed(`${tag(e.id)} missed the stack`); break;
    case 'scatter': {
      sfx.scatter();
      if (world.crowd) world.crowd.cheer(1.4);
      slowmoT = SLOW_TIME; // the stones fly apart in slow motion for a moment (the host slows its game; everyone sees it)
      const att = teamOf(myId) === (snap ? snap.at : 0);
      const head = e.n >= 7 ? 'Smashed! All 7 stones down' : e.n === 1 ? 'Soft hit — 1 stone down' : `${e.n} stones down`;
      const pts = roundPoints(e.n), worth = pts + (pts === 1 ? ' point' : ' points');
      hud.banner(`${head}<small>${att ? `Rebuild it for ${worth} — biggest stone first` : `Hit every runner for ${worth}`}</small>`, 2.6);
      break;
    }
    case 'pick': sfx.pick(); break;
    case 'catch': sfx.catch(); break;
    case 'call':
      if (e.to === myId) { hud.feed(`${tag(e.id)} is calling for the ball`); sfx.catch(); }
      else if (mine) hud.feed('You called for the ball');
      break;
    case 'holdout': if (mine) { hud.banner('Held too long!<small>The ball dropped. You can pick it up again in a few seconds</small>', 2.4); buzz(60); } else hud.feed(`${tag(e.id)} held the ball too long and dropped it`); break;
    case 'place': sfx.place(); hud.feed(`${tag(e.id)} placed stone ${e.i + 1} of 7`); break;
    case 'out': if (world.crowd) world.crowd.cheer(0.7); sfx.out(); if (mine) hud.banner('You are out!<small>Hit by the ball</small>'); else hud.feed(`${tag(e.id)} is out${e.by >= 0 ? ' — hit by ' + tag(e.by) : ''}`); break;
    case 'roundEnd': {
      if (world.crowd) world.crowd.cheer(1.1);
      const txt = { built: 'Stack rebuilt!', out: 'All attackers out!', time: 'Time is up!', allmiss: 'Everyone missed' }[e.why] || '';
      hud.banner(`${txt}<small>${e.w >= 0 ? '+' + e.pts + (e.pts === 1 ? ' point to ' : ' points to ') + tname(e.w) : 'No points'}</small>`, 3.6);
      if (e.w >= 0) (e.w === teamOf(myId) ? sfx.win : sfx.lose)();
      break;
    }
    case 'match': {
      const rec = saveRecord(e);
      let pics = null;
      try { pics = getPortraits(); } catch (_) { /* no portraits */ }
      hud.result(e.w, e.sc, teamOf(myId), mode !== 'guest', { st: e.st, mvp: e.mvp, myId, pics, record: recordText(rec) });
      (e.w === teamOf(myId) ? sfx.win : sfx.lose)();
      break;
    }
    case 'switch': hud.feed(`${tag(e.id)} switched to ${tname(e.team)}`); break;
    case 'join': hud.feed(`${String(e.name).replace(/[&<>]/g, '')} joined`); break;
    case 'leave': hud.feed(`${String(e.name).replace(/[&<>]/g, '')} left (a bot took over)`); break;
  }
}
function onSimEvent(e) { events.push(e); if (hostNet) hostNet.broadcast(e); }

// ---------- your record, kept on this device ----------
function loadRecord() {
  try { return Object.assign({ played: 0, wins: 0, mvp: 0, hits: 0, placed: 0, best: 0 }, JSON.parse(localStorage.getItem('sg_record') || '{}')); }
  catch (_) { return { played: 0, wins: 0, mvp: 0, hits: 0, placed: 0, best: 0 }; }
}
function saveRecord(e) {
  const rec = loadRecord();
  const r = (e.st || []).find((x) => x[0] === myId);
  if (!r) return rec;
  rec.played++; if (e.w === r[2]) rec.wins++;
  if ((e.mvp || []).includes(myId)) rec.mvp++;
  rec.hits += r[7]; rec.placed += r[6]; rec.best = Math.max(rec.best, r[5]);
  try { localStorage.setItem('sg_record', JSON.stringify(rec)); } catch (_) { /* private mode */ }
  showMenuRecord();
  return rec;
}
function recordText(rec) {
  if (!rec.played) return '';
  const parts = [`${rec.wins} win${rec.wins === 1 ? '' : 's'} in ${rec.played} match${rec.played === 1 ? '' : 'es'}`];
  if (rec.mvp) parts.push(`MVP ${rec.mvp}×`);
  parts.push(`${rec.hits} hit${rec.hits === 1 ? '' : 's'}`, `${rec.placed} stone${rec.placed === 1 ? '' : 's'} placed`, `best smash ${rec.best}/7`);
  return 'Your record: ' + parts.join(' · ');
}
function showMenuRecord() {
  const el = $('menuRecord'); if (!el) return;
  const r = loadRecord();
  if (!r.played) { el.innerHTML = ''; return; }
  const b = (v, l) => `<span class="badge"><b>${v}</b><small>${l}</small></span>`;
  el.innerHTML = b(`${r.wins}/${r.played}`, 'Wins') + b(r.mvp, 'MVP') + b(r.hits, 'Hits') + b(r.placed, 'Placed') + b(`${r.best}/7`, 'Best');
}
showMenuRecord();

// ---------- starting / leaving ----------
function resetLocal() { me.tp = -1; me.vy = 0; me.pitch = -0.12; charging = false; aimSol = null; aimPt = null; snap = null; view.A = view.B = null; }
function playerName() {
  const n = ($('inName').value || '').trim().slice(0, 14) || 'Player';
  try { localStorage.setItem('sg_name', n); } catch (_) { /* private mode */ }
  return n;
}
function startBackground() {
  // bots play a match behind the menu
  sim = new Sim({ teamSize: 3, onEvent: (e) => events.push(e) });
  sim.startMatch();
  myId = -1; mode = 'menu';
}
function startSolo() {
  requestFullscreenMode();
  unlockAudio(); resetLocal();
  sim = new Sim({ teamSize, onEvent: onSimEvent });
  myId = sim.addHuman(playerName(), 'local', myChar).id;
  mode = 'solo';
  hud.show('game'); input.enabled = true;
  sim.startMatch();
}
function createRoom() {
  requestFullscreenMode();
  unlockAudio();
  const code = makeCode();
  $('menuMsg').textContent = 'Creating room…';
  const name = playerName();
  const byCid = new Map(); // guest tab id -> its connection
  let net;
  try {
    net = new HostNet(code, {
      onOpen: () => {
        resetLocal();
        hostNet = net;
        sim = new Sim({ teamSize, onEvent: onSimEvent });
        myId = sim.addHuman(name, 'local', myChar).id;
        mode = 'host';
        $('lobCode').textContent = code; $('menuMsg').textContent = '';
        hud.show('lobby');
        listing.start(code, roomInfo);
      },
      onData: (conn, m) => {
        if (!sim || !m || typeof m !== 'object') return;
        if (m.t === 'hi') {
          if (conn.pid !== undefined) return;
          // The same browser tab joining again (a double tap on Join, or reconnecting) takes over its own
          // player instead of adding a second one; the old connection is closed.
          const cid = typeof m.cid === 'string' ? m.cid.slice(0, 40) : '';
          const old = cid && byCid.get(cid);
          if (old && old !== conn && old.pid !== undefined && sim.players[old.pid] && !sim.players[old.pid].bot) {
            conn.pid = old.pid; old.pid = undefined;
            try { old.close(); } catch (_) { /* already gone */ }
            const p = sim.players[conn.pid];
            p.conn = conn.peer; p.name = String(m.name || 'Player').slice(0, 14); sim.setChar(p.id, m.char);
          } else {
            const slot = sim.addHuman(m.name, conn.peer, m.char);
            if (!slot) { net.sendTo(conn, { t: 'full' }); return; }
            conn.pid = slot.id;
          }
          if (cid) byCid.set(cid, conn);
          net.sendTo(conn, { t: 'w', id: conn.pid, code });
        } else if (conn.pid === undefined) return;
        else if (m.t === 'i') sim.setHumanState(conn.pid, m);
        else if (m.t === 'a') sim.action(conn.pid, m);
        else if (m.t === 'switchTeam') sim.switchTeam(conn.pid);
        else if (m.t === 'char') sim.setChar(conn.pid, m.c);
      },
      onLeave: (conn) => { if (sim && conn.pid !== undefined) sim.removeHuman(conn.pid); },
      onError: (txt) => { if (mode === 'menu') $('menuMsg').textContent = txt; else hud.feed(txt); },
    });
  } catch (err) { $('menuMsg').textContent = 'Multiplayer is unavailable: ' + err.message; }
}
// One id per browser tab, sent with every join: the host uses it to recognise the same player joining twice.
const CID = (() => {
  let id = '';
  try { id = sessionStorage.getItem('sg_cid') || ''; } catch (_) { /* private mode */ }
  if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); try { sessionStorage.setItem('sg_cid', id); } catch (_) { /* private mode */ } }
  return id;
})();
let joining = null; // the connection being set up; further Join taps are ignored until it succeeds or fails
function joinDone(net) { if (joining === net) joining = null; $('btnJoin').disabled = false; }
function joinRoom(codeRaw) {
  if (joining || mode === 'guest') return; // already joining / already in a room
  requestFullscreenMode();
  unlockAudio();
  const code = String(codeRaw || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 5) { $('menuMsg').textContent = 'Enter the 5-letter room code.'; return; }
  $('menuMsg').textContent = 'Joining ' + code + '…';
  const name = playerName();
  let net;
  try {
    net = new GuestNet(code, {
      onOpen: () => net.send({ t: 'hi', name, char: myChar, cid: CID }),
      onData: (m) => {
        if (!m || typeof m !== 'object') return;
        if (m.t === 'w') {
          if (joining !== net && guestNet !== net) { net.close(); return; } // a stale connection: hang up
          joinDone(net);
          sim = null; resetLocal();
          guestNet = net; myId = m.id; mode = 'guest';
          $('lobCode').textContent = code; $('menuMsg').textContent = '';
          hud.show('lobby');
        } else if (m.t === 'full') { joinDone(net); $('menuMsg').textContent = 'That room is full.'; net.close(); }
        else if (mode !== 'guest' || guestNet !== net) return;
        else if (m.t === 's') { if (!snap || m.n > snap.n) { snap = m; view.push(m, false); } }
        else if (m.t === 'e') events.push(m);
      },
      onClose: () => { joinDone(net); if (mode === 'guest' && guestNet === net) leave('The host left the game.'); },
      onError: (txt) => { joinDone(net); net.close(); if (mode === 'guest' && guestNet === net) leave(txt); else if (mode !== 'guest') $('menuMsg').textContent = txt; },
    });
    joining = net; $('btnJoin').disabled = true;
  } catch (err) { $('menuMsg').textContent = 'Multiplayer is unavailable: ' + err.message; }
}
function leave(msg) {
  listing.stop();
  if (hostNet) hostNet.close();
  if (guestNet) guestNet.close();
  hostNet = guestNet = null;
  input.enabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
  resetLocal();
  try { applyField(localStorage.getItem('sg_field') || 'normal', localStorage.getItem('sg_layout') || 'village'); } catch (_) { applyField('normal', 'village'); }
  showFieldChoice();
  startBackground();
  hud.show('menu');
  $('menuMsg').textContent = msg || '';
}

// ---------- character choice ----------
// Your pick is remembered on this device. Before a match it is sent to the host (or set directly when you host).
let myChar = 0;
try { const c = parseInt(localStorage.getItem('sg_char'), 10); if (c >= 0 && c < CHARACTER_NAMES.length) myChar = c; } catch (_) { /* private mode */ }
let portraits = null;
// set once the new kids have loaded (or failed to): until then no old figure or picture is shown
let kidsDone = false;
function getPortraits() {
  if (!kidsDone) return null;
  if (!portraits) portraits = characterPortraits(renderer, 210, 280, () => { showMyChar(); refreshPicker(); hud.cache.lobby = null; });
  return portraits;
}
function refreshPicker() { if (portraits) for (const b of $('charGrid').children) b.querySelector('img').src = portraits[+b.dataset.c]; }
function showMyChar() {
  $('charName').textContent = CHARACTER_NAMES[myChar];
  if ($('charBn')) $('charBn').textContent = CAST[myChar].bn || '';
  if (portraits) $('charImg').src = portraits[myChar];
  $('btnChar').classList.toggle('loading', !portraits);
  const img = $('charImg'); img.classList.remove('swap'); void img.offsetWidth; img.classList.add('swap');
}
function chooseChar(c) {
  myChar = c;
  try { localStorage.setItem('sg_char', String(c)); } catch (_) { /* private mode */ }
  if (sim && mode === 'host') sim.setChar(myId, c);
  else if (guestNet) guestNet.send({ t: 'char', c });
  showMyChar();
  for (const el of $('charGrid').children) el.classList.toggle('on', +el.dataset.c === c);
}
let pickReturn = 'menu';
function openPicker() {
  const pics = getPortraits() || [];
  const grid = $('charGrid');
  if (!grid.children.length) {
    CHARACTER_NAMES.forEach((n, i) => {
      const b = document.createElement('button');
      b.className = 'char-card'; b.dataset.c = i;
      b.innerHTML = `<img alt="" src="${pics[i] || ''}"><span>${CAST[i].star ? '★ ' : ''}${n}</span>`;
      if (CAST[i].star) b.classList.add('star');
      b.onclick = () => chooseChar(i);
      grid.appendChild(b);
    });
  }
  for (const el of grid.children) el.classList.toggle('on', +el.dataset.c === myChar);
  pickReturn = hud.screen === 'lobby' ? 'lobby' : 'menu';
  $('charPick').classList.remove('hidden');
}
function closePicker() { $('charPick').classList.add('hidden'); showMyChar(); }
$('btnChar').onclick = openPicker;
$('btnCharAll').onclick = openPicker;
const stepChar = (d) => { getPortraits(); chooseChar((myChar + d + CHARACTER_NAMES.length) % CHARACTER_NAMES.length); };
$('btnCharPrev').onclick = () => stepChar(-1);
$('btnCharNext').onclick = () => stepChar(1);
{ // swipe the big portrait left or right to change character
  let sx = null;
  const st = $('btnChar');
  st.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  st.addEventListener('touchend', (e) => {
    if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) > 40) { e.preventDefault(); stepChar(dx < 0 ? 1 : -1); }
  });
}
$('btnSettings').onclick = () => $('menuSettings').classList.remove('hidden');
$('btnSettingsClose').onclick = () => $('menuSettings').classList.add('hidden');
$('menuSettings').onclick = (e) => { if (e.target.id === 'menuSettings') $('menuSettings').classList.add('hidden'); };
$('btnLobbyChar').onclick = openPicker;
$('btnCharDone').onclick = closePicker;
showMyChar();
setTimeout(() => { try { getPortraits(); showMyChar(); } catch (err) { console.warn('portraits failed', err); } }, 400);

// ---------- field size and obstacle layout ----------
// Chosen in the menu (solo, and the starting choice for a room) and by the host in the lobby. Guests follow the
// host: the snapshot carries the field, and the 3D scenery is rebuilt whenever it changes.
let builtField = FIELD.size + '|' + FIELD.layout;
try { applyField(localStorage.getItem('sg_field') || 'normal', localStorage.getItem('sg_layout') || 'village'); } catch (_) { /* private mode */ }
function syncField() {
  if (mode === 'guest' && snap && snap.fs && (snap.fs !== FIELD.size || snap.ly !== FIELD.layout)) applyField(snap.fs, snap.ly);
  const k = FIELD.size + '|' + FIELD.layout;
  if (k !== builtField) {
    builtField = k; world.rebuild();
    if (world.crowd && kidsDone) { if (view.allowFallback) world.crowd.showOld(); else try { world.crowd.useKids(KidPerson, CAST.length); } catch (_) { /* keep them hidden */ } }
    if (world.crowdOff && world.crowd) world.crowd.visible = false;
  }
}
function pickField(size, layout) {
  try { localStorage.setItem('sg_field', size); localStorage.setItem('sg_layout', layout); } catch (_) { /* private mode */ }
  if (sim && mode === 'host') sim.setField(size, layout);
  else if (mode === 'menu') { applyField(size, layout); startBackground(); } // the match behind the menu shows the new field
  showFieldChoice();
}
function fillSeg(el, opts, cur, onPick, enabled = true) {
  if (!el) return;
  if (!el.children.length) {
    for (const [k, label] of Object.entries(opts)) {
      const b = document.createElement('button');
      b.dataset.k = k; b.textContent = label;
      b.onclick = () => { if (!b.disabled) onPick(k); };
      el.appendChild(b);
    }
  }
  for (const b of el.children) { b.classList.toggle('on', b.dataset.k === cur); b.disabled = !enabled; }
}
const SIZE_NAMES = Object.fromEntries(Object.entries(FIELDS).map(([k, f]) => [k, f.name]));
function showFieldChoice() {
  const host = mode !== 'guest';
  fillSeg($('fieldSize'), SIZE_NAMES, FIELD.size, (k) => pickField(k, FIELD.layout));
  fillSeg($('fieldLayout'), LAYOUTS, FIELD.layout, (k) => pickField(FIELD.size, k));
  fillSeg($('lobFieldSize'), SIZE_NAMES, FIELD.size, (k) => pickField(k, FIELD.layout), host);
  fillSeg($('lobFieldLayout'), LAYOUTS, FIELD.layout, (k) => pickField(FIELD.size, k), host);
}
showFieldChoice();

// ---------- menu wiring ----------
// the Friend's Night hub passes the player's name as #name=… (never sent to a server): remember it
(function nameFromHub() {
  const m = /(?:^#|&)name=([^&]*)/.exec(location.hash);
  if (!m) return;
  let name = '';
  try { name = decodeURIComponent(m[1]).replace(/\s+/g, ' ').trim().slice(0, 14); } catch (_) { /* bad encoding */ }
  if (name) { try { localStorage.setItem('sg_name', name); } catch (_) { /* private mode */ } }
  history.replaceState(null, '', location.pathname + location.search);
})();
try { $('inName').value = localStorage.getItem('sg_name') || ''; } catch (_) { /* private mode */ }
const roomParam = new URLSearchParams(location.search).get('room');
if (roomParam) $('inCode').value = roomParam.toUpperCase().slice(0, 5);
// opened from an invite link or Friends Night's Join button: join straight away (the menu stays if it fails)
if (roomParam && /^[A-Za-z]{5}$/.test(roomParam)) setTimeout(() => { if (mode === 'menu') joinRoom(roomParam); }, 600);
$('sizes').addEventListener('click', (e) => {
  const n = +e.target.dataset.n;
  if (!n) return;
  teamSize = n;
  for (const b of $('sizes').children) b.classList.toggle('on', b === e.target);
});
$('btnSolo').onclick = startSolo;
$('btnCreate').onclick = createRoom;
$('btnJoin').onclick = () => joinRoom($('inCode').value);
$('inCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinRoom($('inCode').value); });
$('btnStart').onclick = () => { requestFullscreenMode(); if (sim && mode === 'host') { hud.show('game'); input.enabled = true; sim.startMatch(); } };
$('btnAgain').onclick = () => { if (sim && mode !== 'guest') { hud.show('game'); sim.startMatch(); } };
$('btnLeaveLobby').onclick = $('btnLeaveRes').onclick = $('btnMenu').onclick = () => leave('');
$('btnMute').onclick = () => {
  const m = toggleMute();
  $('btnMute').textContent = m ? '🔇' : '🔊';
  $('btnMute').setAttribute('aria-label', m ? 'Unmute sound' : 'Mute sound');
};
function switchMyTeam() {
  if (sim) sim.switchTeam(myId);
  else if (guestNet) guestNet.send({ t: 'switchTeam' });
}
if ($('btnSwitchTeam')) $('btnSwitchTeam').onclick = switchMyTeam;
if ($('lobTeamA')) $('lobTeamA').onclick = () => {
  const r = snap && snap.p.find((x) => x[P.ID] === myId);
  if (r && r[P.TEAM] !== 0) switchMyTeam();
};
if ($('lobTeamB')) $('lobTeamB').onclick = () => {
  const r = snap && snap.p.find((x) => x[P.ID] === myId);
  if (r && r[P.TEAM] !== 1) switchMyTeam();
};
if ($('btnFull')) $('btnFull').onclick = toggleFullscreenMode;
if ($('btnMenuFull')) $('btnMenuFull').onclick = toggleFullscreenMode;
if ($('btnLobbyFull')) $('btnLobbyFull').onclick = toggleFullscreenMode;
if ($('chkOpen')) {
  $('chkOpen').checked = roomOpen;
  $('chkOpen').onchange = () => { roomOpen = $('chkOpen').checked; try { localStorage.setItem('sg_open', roomOpen ? '1' : '0'); } catch (_) { /* private mode */ } listing.touch(); };
}
$('btnCopy').onclick = async () => {
  const url = location.origin + location.pathname + '?room=' + $('lobCode').textContent;
  try { await navigator.clipboard.writeText(url); $('btnCopy').textContent = 'Link copied!'; }
  catch (_) { $('btnCopy').textContent = url; }
  setTimeout(() => { $('btnCopy').textContent = 'Copy invite link'; }, 2500);
};
addEventListener('pointerdown', unlockAudio, { once: true });

// ---------- local player ----------
function doAction(a) {
  if (sim) sim.action(myId, a);
  else if (guestNet) guestNet.send(Object.assign({ t: 'a' }, a));
}
// a soft tick at each quarter of the place timer (louder for the one placing)
let placeQ = 0;
function placeTicks() {
  const q = snap.ph === 'scramble' && snap.pi >= 0 ? Math.min(3, Math.floor(snap.pf * 4)) : 0;
  if (q > placeQ) sfx.placeTick(snap.pi === myId ? 1 : 0.3);
  placeQ = q;
}
function controlLocal(dt) {
  const inp = input.read();
  const row = snap.p.find((r) => r[P.ID] === myId);
  if (!row) return;
  if (row[P.TP] !== me.tp) { // the host moved us (new round, our turn to throw...)
    me.tp = row[P.TP]; me.x = row[P.X]; me.y = row[P.Y]; me.z = row[P.Z]; me.yaw = row[P.YAW]; me.pitch = -0.1; me.vy = 0;
  }
  me.yaw += inp.lookX;
  me.pitch = Math.max(-1.2, Math.min(1.2, me.pitch + inp.lookY));
  const alive = !!(row[P.FLAGS] & 1);
  const ph = snap.ph;
  const hasBall = snap.b[3] === myId;
  // setting the stack's next stone down: careful small steps while inside the base circle
  const placing = ph === 'scramble' && row[P.CARRY] >= 0 && row[P.CARRY] === snap.pc && inBase(me);
  const mult = hasBall && ph === 'scramble' ? C.BALL_MULT : placing ? C.PLACE_MULT : row[P.CARRY] >= 0 ? C.STONE_MULT : 1;
  stepLocal(me, inp.mx, inp.my, inp.jump, dt, {
    mult, frozen: !alive || ph === 'lobby' || ph === 'matchEnd', zone: ph === 'throw' && snap.th === myId,
    line: ph === 'throw' ? (row[P.TEAM] === snap.at ? 'attack' : 'defend') : null,
  });

  if (hasBall && alive) {
    // Aim by target (js/aim.js): a tap throws at the best target, a drag moves the target ring, the mouse or F puts
    // it where the crosshair meets the ground. The game works out the throw itself, so there is no power to judge.
    // Holding still for a moment steadies the aim: the ring shrinks and the throw gets more accurate.
    // (a very quick tap can press and let go between two frames: it still throws)
    if (inp.throwHeld || (inp.release && !charging && !inp.cancel)) {
      if (!charging) { charging = true; holdT = 0; }
      if (inp.throwHeld) holdT += dt;
      const list = targets(snap, myId, view.disp);
      let pt;
      // Free aim: the point goes exactly where you steer it and never jumps onto the stack or a player.
      // The guide line (view.js) still shows in colour what the ball is heading for. A tap with no drag throws
      // at the stack on your knock turn, and otherwise straight ahead where you face.
      const free = (x, z) => ({ x, y: ph === 'scramble' ? 0.95 : 0.35, z, kind: null }); // at a player: chest high
      if (inp.pull >= 0 && !inp.dragged) {
        const st = ph === 'throw' && list.find((q) => q.kind === 'stack');
        pt = st ? free(st.x, st.z) : free(me.x - Math.sin(me.yaw) * 12, me.z - Math.cos(me.yaw) * 12);
      }
      else if (inp.pull >= 0) {
        // The drag, like a golf or pool game: sideways turns the throw left or right (never behind you, at most
        // AIM_ARC either side of where you faced when you started), up the screen sends it further. Both are
        // smoothed so the line glides, and small moves near the middle give fine control.
        if (aimBase === null) {
          const f = aimV.set(0, 0, -1).applyQuaternion(view.camera.quaternion);
          aimBase = Math.atan2(-f.x, -f.z); aimAngS = 0; aimDistS = null;
        }
        const rx = Math.max(130, innerWidth * 0.32), ry = Math.max(150, innerHeight * 0.42);
        const ux = Math.max(-1, Math.min(1, inp.pullX / rx)), uy = Math.max(0, Math.min(1, -inp.pullY / ry));
        const ang = Math.sign(ux) * Math.pow(Math.abs(ux), 1.35) * AIM_ARC;
        const dist = 3 + (MAX_RANGE - 3) * Math.pow(uy, 1.2);
        const kk = 1 - Math.exp(-dt * 14);
        if (aimDistS === null) aimDistS = dist;
        aimAngS += (ang - aimAngS) * kk; aimDistS += (dist - aimDistS) * kk;
        const yaw = aimBase - aimAngS;
        pt = free(me.x - Math.sin(yaw) * aimDistS, me.z - Math.cos(yaw) * aimDistS);
        // the kid turns to face where the ball will go
        let dy = yaw - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        me.yaw += dy * Math.min(1, dt * 9);
      } else {
        // the crosshair's ray from the camera down to the ground, no further than the throw can reach
        const o = view.camera.position, f = aimV.set(0, 0, -1).applyQuaternion(view.camera.quaternion);
        let t = f.y < -0.02 ? (0.3 - o.y) / f.y : 1e9, gx = o.x + f.x * t, gz = o.z + f.z * t;
        let ddx = gx - me.x, ddz = gz - me.z, dd = Math.hypot(ddx, ddz);
        if (!(dd <= MAX_RANGE)) { const h = Math.hypot(f.x, f.z) || 1; gx = me.x + f.x / h * MAX_RANGE; gz = me.z + f.z / h * MAX_RANGE; ddx = gx - me.x; ddz = gz - me.z; dd = Math.hypot(ddx, ddz); }
        // never behind the kid: keep it inside the arc in front of where they face
        let rel = Math.atan2(-ddx, -ddz) - me.yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
        if (Math.abs(rel) > AIM_ARC || dd < 2) {
          const yaw = me.yaw + Math.max(-AIM_ARC, Math.min(AIM_ARC, rel)), r = Math.max(3, Math.min(MAX_RANGE, dd));
          gx = me.x - Math.sin(yaw) * r; gz = me.z - Math.cos(yaw) * r;
        }
        pt = free(gx, gz);
        // steady the point: it glides to a new spot instead of jumping, so the guide line never jitters
        if (aimPtS) {
          const k = 1 - Math.exp(-dt * 14);
          pt = { ...pt, x: aimPtS.x + (pt.x - aimPtS.x) * k, z: aimPtS.z + (pt.z - aimPtS.z) * k };
        }
      }
      aimPtS = pt;
      aimPt = pt; aimCancel = !!inp.inDead;
      // strength comes from timing (pulseAt): let go as the ring closes for a hard, flat throw that sends more
      // stones flying. A hard throw at the stack aims a little lower, where it knocks the most stones.
      aimPulse = inp.throwHeld ? pulseAt(holdT) : 0;
      const st = strengthOf(aimPulse);
      const sol = solveThrow(me, pt, st, ph === 'scramble'); // at players the ball goes fast and flat
      aimStrength = st;
      aimSol = sol;
      aimVel[0] = sol.v[0]; aimVel[1] = sol.v[1]; aimVel[2] = sol.v[2];
    }
    aimSteady = Math.min(1, holdT / 0.9);
    if (inp.release && charging) {
      if (!inp.cancel && aimSol) {
        // a little spread: about 3.4 degrees on a quick tap, 2.2 once the aim has settled (tested: about 70% and 90% on the stack)
        const sp = (3.4 - 1.2 * aimSteady) * Math.PI / 180, ang = gaussish() * sp, c = Math.cos(ang), sn = Math.sin(ang);
        const d = aimSol.d, nd = [d[0] * c - d[2] * sn, d[1] + gaussish() * sp * 0.6, d[0] * sn + d[2] * c];
        doAction({ k: 'throw', d: nd, p: Math.max(0, Math.min(1, aimSol.p * (1 + gaussish() * sp * 0.3))) });
        if (aimStrength >= 1) hud.flash('Perfect!', 'perfect'); else if (aimStrength > 0.45) hud.flash('Strong', 'strong');
      } else if (inp.cancel) hud.feed('Throw cancelled');
      charging = false; aimSol = null; aimPt = null; aimPtS = null; aimPulse = 0; aimBase = null;
    }
  } else { charging = false; aimSol = null; aimPt = null; aimPtS = null; aimPulse = 0; aimBase = null; }
  if (inp.act && alive) doAction({ k: 'act' });
  if (inp.call && alive) doAction({ k: 'call' });
  if (inp.emote && alive) doAction({ k: 'emote' });
  if (inp.cam) fpp = !fpp;

  if (guestNet) {
    sendAcc += dt;
    if (sendAcc >= 1 / 30) {
      sendAcc = 0;
      guestNet.send({ t: 'i', x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2), yaw: +me.yaw.toFixed(3), pitch: +me.pitch.toFixed(3), mv: +me.mv.toFixed(2), tp: me.tp });
    }
  }
}

let fieldShownT = 0;
function showFieldChoiceThrottled() { if (time - fieldShownT > 0.25) { fieldShownT = time; showFieldChoice(); } }

// ---------- main loop ----------
let last = performance.now(), slowT = 0, fastT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now; time += dt;

  if (mode !== 'menu' && snap) { controlLocal(dt); placeTicks(); } else input.read();

  if (sim) {
    if (mode !== 'menu' && myId >= 0) sim.setHumanState(myId, me);
    // slow motion right after the stack is hit: the host runs the game slower for a moment, so everyone sees it
    let sdt = dt;
    if (slowmoT > 0) { slowmoT -= dt; const u = Math.max(0, slowmoT) / SLOW_TIME; sdt = dt * (1 - 0.72 * Math.min(1, u * 1.6)); }
    sim.tick(sdt);
    if (mode === 'menu' && sim.phase === 'matchEnd') sim.startMatch();
    snap = sim.snapshot();
    view.push(snap, true);
    if (hostNet) {
      netAcc += dt;
      if (netAcc >= 1 / C.SNAP_HZ) { netAcc = 0; hostNet.broadcast(snap); }
    }
  }
  while (events.length) handleEvent(events.shift());
  if (world.crowd) world.crowd.update(dt);
  if (mode === 'host') listing.touch();
  syncField();

  if (snap) {
    const inLobby = snap.ph === 'lobby';
    if (mode === 'guest' || mode === 'host') {
      if (inLobby && hud.screen !== 'lobby') { hud.show('lobby'); input.enabled = false; }
      if (inLobby) { hud.lobby(snap, myId, mode === 'host'); if (hud.screen === 'lobby') showFieldChoiceThrottled(); }
      if (!inLobby && hud.screen === 'lobby') { hud.show('game'); input.enabled = true; }
    }
    if (mode !== 'menu') {
      if (wasMatchEnd && snap.ph !== 'matchEnd' && hud.screen === 'result') hud.show('game');
      wasMatchEnd = snap.ph === 'matchEnd';
      hud.update(snap, myId, { fpp, charging, steady: aimSteady, pulse: aimPulse, cancelArmed: charging && aimCancel, aimHit: view.aimHit, touch: input.isTouch });
    }
    const orbit = mode === 'menu' || inLobby;
    view.update(dt, { myId, me: mode === 'menu' ? null : me, fpp, aiming: charging && !aimCancel, aimVel, aimPt, steady: aimSteady, pulse: aimPulse, strength: aimStrength, time });
    if (orbit) {
      const a = time * 0.12;
      camera.position.set(Math.sin(a) * 15, 5.5, Math.cos(a) * 15);
      camera.lookAt(0, 1, 0);
    }
  }
  minimap.update(dt, snap, me, myId, mode !== 'menu' && hud.screen === 'game' && !!snap && snap.ph !== 'lobby');
  if (window.__g.cam) window.__g.cam(camera); // debugging: override the camera from the console
  glowPulse.value = 0.85 + Math.sin(time * 3) * 0.15;
  renderer.render(scene, camera);

  // keep it smooth: drop the render resolution if the device struggles, then shadows; after a long smooth spell
  // (well above 50 fps for 10 s) step the resolution back up a little
  if (dt > 1 / 42) { slowT += dt; fastT = 0; } else { fastT += dt; if (fastT > 2) slowT = 0; }
  if (slowT > 1.5) {
    slowT = 0;
    // cheapest loss first: resolution down to 1x, then shadows, then the watching kids, then resolution again
    if (pixelRatio > 1.05) { pixelRatio = Math.max(1, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); resize(); }
    else if (world.sun.castShadow) { world.sun.castShadow = false; }
    else if (world.crowd && !world.crowdOff) { world.crowdOff = true; world.crowd.visible = false; }
    else if (pixelRatio > 0.8) { pixelRatio = Math.max(0.75, pixelRatio - 0.15); renderer.setPixelRatio(pixelRatio); resize(); }
    upT = -30; // do not climb straight back after slowing down
  }
  if (dt < 1 / 55) upT += dt; else upT = Math.min(upT, 0);
  if (upT > 10 && pixelRatio < Math.min(devicePixelRatio || 1, quality.maxPR) - 0.05) {
    upT = 0; pixelRatio = Math.min(pixelRatio + 0.1, quality.maxPR); renderer.setPixelRatio(pixelRatio); resize();
  }
  perfMeter(dt);
}

// ---------- speed / connection readout (menu checkbox) ----------
let upT = 0;
const perf = { on: false, n: 0, sum: 0, worst: 0, t: 0, snaps: 0, lastSnap: 0, relay: null };
try { perf.on = localStorage.getItem('sg_perf') === '1'; } catch (_) { /* private mode */ }
$('chkPerf').checked = perf.on;
$('chkPerf').onchange = () => { perf.on = $('chkPerf').checked; try { localStorage.setItem('sg_perf', perf.on ? '1' : '0'); } catch (_) { /* private mode */ } };
getIce().then((ice) => { perf.relay = ice.relay; });
function perfMeter(dt) {
  const el = $('perf');
  const show = perf.on && mode !== 'menu';
  el.classList.toggle('hidden', !show);
  if (!show) return;
  perf.n++; perf.sum += dt; perf.worst = Math.max(perf.worst, dt); perf.t += dt;
  if (snap && snap.n !== perf.lastSnap) { perf.lastSnap = snap.n; perf.snaps++; }
  if (perf.t < 1) return;
  const fps = perf.n / perf.sum, info = renderer.info.render;
  const net = mode === 'guest' ? `net   ${perf.snaps} updates/s from host` : mode === 'host' ? `net   hosting, ${hostNet ? hostNet.conns.size : 0} guest(s)` : 'net   solo';
  el.textContent = `fps   ${fps.toFixed(0)} (worst frame ${(perf.worst * 1000).toFixed(0)} ms)
` +
    `res   ${pixelRatio.toFixed(2)}x · shadows ${world.sun.castShadow ? 'on' : 'off'} · ${info.calls} draws
` +
    `${net}
relay ${perf.relay == null ? '…' : perf.relay ? 'on (Cloudflare TURN)' : 'off (direct only)'}`;
  perf.n = perf.sum = perf.worst = perf.t = perf.snaps = 0;
}

// A background tab stops animation frames, which would freeze the match for every guest.
// A worker timer is not throttled, so the host keeps the game running (without drawing) while hidden.
function hostHeartbeat() {
  if (!sim || !hostNet) return;
  const now = performance.now();
  let gap = (now - last) / 1000;
  if (gap < 0.2) return; // frames are flowing normally
  gap = Math.min(gap, 1.5);
  last = now;
  if (myId >= 0) sim.setHumanState(myId, me);
  for (let t = 0; t < gap; t += 1 / 30) sim.tick(Math.min(1 / 30, gap - t));
  snap = sim.snapshot();
  view.push(snap, true);
  hostNet.broadcast(snap);
}
try {
  const src = 'setInterval(function(){postMessage(0)},50)';
  const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  w.onmessage = hostHeartbeat;
} catch (_) { setInterval(hostHeartbeat, 100); }

// While the kids load, the play buttons wait and say so, so no game starts with stand-in figures
function setKidsLoading(on) {
  for (const id of ['btnSolo', 'btnCreate', 'btnJoin']) { const b = $(id); if (!b) continue; b.disabled = on; b.classList.toggle('kids-wait', on); }
  const n = $('kidsLoading'); if (n) n.classList.toggle('hidden', !on);
}
if (!new URLSearchParams(location.search).get('chars')) setKidsLoading(true);
else { kidsDone = true; view.allowFallback = true; if (world.crowd) world.crowd.showOld(); }
startBackground();
hud.show('menu');
// The rigged characters load in the background; the game is playable with the built-in figures meanwhile.
// The KayKit models are only downloaded when asked for with ?chars=kaykit (the village kids are built in code).
if (new URLSearchParams(location.search).get('chars') === 'kaykit') loadRiggedModels().then((ok) => { if (ok) view.rebuildCharacters(); });
// The nine kids (about 6 MB) load in the background; the code-built figures stand in until then.
else if (!new URLSearchParams(location.search).get('chars')) loadPeople().then((ok) => {
  kidsDone = true;
  setKidsLoading(false);
  if (!ok) { view.allowFallback = true; view.rebuildCharacters(); if (world.crowd) world.crowd.showOld(); getPortraits(); showMyChar(); return; }
  if (world.crowd) try { world.crowd.useKids(KidPerson, CAST.length); } catch (err) { console.warn('crowd kids failed', err); }
  view.rebuildCharacters();
  portraits = null; // redraw the picker portraits with the real characters
  if (!$('charPick').classList.contains('hidden')) { $('charGrid').innerHTML = ''; openPicker(); }
  try { getPortraits(); showMyChar(); } catch (err) { console.warn('portraits failed', err); }
});
requestAnimationFrame(frame);

// for debugging in the browser console
window.__g = { frame: (n = 1) => { for (let i = 0; i < n; i++) frame(last + 1000 / 60); }, get sim() { return sim; }, get snap() { return snap; }, me, input, view, get mode() { return mode; }, get myId() { return myId; }, renderer };
