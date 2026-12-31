// Everything drawn with HTML on top of the 3D view: score, timer, hints, banners, lobby and result screens.
import { TEAMS, placeTime, inBase } from './config.js';
import { P } from './view.js';
import { CHARACTER_NAMES } from './cast.js';

// 360 -> '6:00', 75 -> '1:15', 9 -> '9'
const clock = (v) => (v >= 60 ? `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}` : String(v));

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Hud {
  constructor() {
    this.el = {
      hud: $('hud'), scA: $('scA'), scB: $('scB'), timer: $('timer'), pips: [...$('pips').children], role: $('role'), placeBar: $('placeBar'), placeTxt: $('placeTxt'), placeFill: $('placeFill'),
      banner: $('banner'), feed: $('feed'), cross: $('cross'),
      bThrow: $('btnThrow'), bAct: $('btnAct'), bCall: $('btnCall'), bCam: $('btnCam'), sides: [...document.querySelectorAll('#top .side')],
      menu: $('menu'), lobby: $('lobby'), result: $('result'), lobA: $('lobA'), lobB: $('lobB'),
    };
    this.cache = {};
    this.bannerT = 0;
  }

  _set(key, val, fn) { if (this.cache[key] !== val) { this.cache[key] = val; fn(val); } }

  show(name) { // 'menu' | 'lobby' | 'game' | 'result'
    const e = this.el;
    e.menu.classList.toggle('hidden', name !== 'menu');
    e.lobby.classList.toggle('hidden', name !== 'lobby');
    e.result.classList.toggle('hidden', name !== 'result');
    e.hud.classList.toggle('hidden', name !== 'game' && name !== 'result');
    document.body.classList.toggle('playing', name === 'game');
    this.screen = name;
  }

  // a quick word over the aim when a throw goes: 'Perfect!' or 'Strong'
  flash(text, cls) {
    const el = this.flashEl || (this.flashEl = document.getElementById('aimFlash'));
    if (!el) return;
    el.textContent = text; el.className = ''; void el.offsetWidth; el.className = 'on ' + cls;
    if (this.tipsLeft > 0) { this.tipsLeft--; try { localStorage.setItem('sg_pulse_tip', String(6 - this.tipsLeft)); } catch (_) { /* private mode */ } }
  }
  banner(html, secs = 2.2) {
    const b = this.el.banner;
    b.innerHTML = html; b.classList.add('on');
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => b.classList.remove('on'), secs * 1000);
  }

  feed(html) {
    const d = document.createElement('div');
    d.innerHTML = html;
    this.el.feed.appendChild(d);
    while (this.el.feed.children.length > 5) this.el.feed.firstChild.remove();
    setTimeout(() => d.remove(), 5000);
  }

  lobby(snap, myId, isHost) {
    const pics = this.getPics ? this.getPics() : null;
    const key = snap.p.map((r) => r[P.NAME] + r[P.TEAM] + (r[P.FLAGS] & 2) + '/' + r[P.CHAR]).join('|') + myId + (pics ? pics.length + (pics[0] || '').length : 0) + isHost;
    this._set('lobby', key, () => {
      const li = (r, i) => {
        const bot = r[P.FLAGS] & 2, me = r[P.ID] === myId, pic = pics && pics[r[P.CHAR]];
        const badge = me ? '<em class="you">You</em>' : bot ? '<em>Bot</em>' : '';
        return `<li class="${bot ? 'bot' : ''} ${me ? 'me' : ''}" style="--i:${i}">${pic ? `<img alt="" src="${pic}">` : '<span class="ph"></span>'}`
          + `<span class="who"><b>${esc(r[P.NAME])}</b><small>${esc(CHARACTER_NAMES[r[P.CHAR]] || '')}</small></span>${badge}</li>`;
      };
      const team = (t) => snap.p.filter((r) => r[P.TEAM] === t);
      for (const [t, ul, cnt] of [[0, this.el.lobA, 'lobCntA'], [1, this.el.lobB, 'lobCntB']]) {
        const rows = team(t);
        ul.innerHTML = rows.map(li).join('');
        const humans = rows.filter((r) => !(r[P.FLAGS] & 2)).length;
        if ($(cnt)) $(cnt).textContent = `${humans} player${humans === 1 ? '' : 's'} · ${rows.length - humans} bot${rows.length - humans === 1 ? '' : 's'}`;
      }
      const me = snap.p.find((r) => r[P.ID] === myId);
      const myTeam = me ? me[P.TEAM] : 0;
      const targetTeam = myTeam ^ 1;
      const targetHasBot = snap.p.some((r) => r[P.TEAM] === targetTeam && (r[P.FLAGS] & 2));
      const btn = $('btnSwitchTeam');
      if (btn) { btn.textContent = `Move to ${TEAMS[targetTeam].name}`; btn.disabled = !targetHasBot; }
      if ($('lobTeamA')) $('lobTeamA').classList.toggle('active-team', myTeam === 0);
      if ($('lobTeamB')) $('lobTeamB').classList.toggle('active-team', myTeam === 1);
    });
    $('btnStart').classList.toggle('hidden', !isHost);
    $('lobWait').classList.toggle('hidden', isHost);
    if ($('lobOpenRow')) $('lobOpenRow').classList.toggle('hidden', !isHost);
  }

  // extra: { st: rows [id, name, team, char, knock, best, place, hits, catches, outs, score, bot], mvp: [id, id], myId, pics, record }
  result(winner, sc, myTeam, isHost, extra = {}) {
    $('resTitle').innerHTML = `<span style="color:${TEAMS[winner].css}">${TEAMS[winner].name}</span> wins${winner === myTeam ? ' — well played!' : ''}`;
    $('resScore').textContent = `${sc[0]} : ${sc[1]}`;
    const st = extra.st || [], byId = new Map(st.map((r) => [r[0], r]));
    const line = (r) => {
      const bits = [];
      if (r[7]) bits.push(`${r[7]} hit${r[7] > 1 ? 's' : ''}`);
      if (r[6]) bits.push(`${r[6]} stone${r[6] > 1 ? 's' : ''} placed`);
      if (r[4]) bits.push(`${r[4]} knocked down`);
      if (r[8]) bits.push(`${r[8]} catch${r[8] > 1 ? 'es' : ''}`);
      return bits.join(' · ') || 'kept going';
    };
    $('resMvp').innerHTML = (extra.mvp || []).map((id, t) => {
      const r = byId.get(id);
      if (!r) return '';
      const pic = extra.pics && extra.pics[r[3]] ? `<img alt="" src="${extra.pics[r[3]]}">` : '';
      return `<div class="mvp ${t ? 'blue' : 'red'}">${pic}<div><small>MVP · ${TEAMS[t].name.toUpperCase()}</small><b>${esc(r[1])}${r[0] === extra.myId ? ' (you)' : ''}</b><span>${line(r)}</span></div></div>`;
    }).join('');
    const rows = st.slice().sort((a, b) => a[2] - b[2] || b[10] - a[10]).map((r) =>
      `<tr class="${r[0] === extra.myId ? 'me' : ''} ${r[11] ? 'bot' : ''}"><td style="color:${TEAMS[r[2]].css}">${esc(r[1])}</td><td>${r[7]}</td><td>${r[6]}</td><td>${r[4]}</td><td>${r[8]}</td><td>${r[9]}</td></tr>`).join('');
    $('resStats').innerHTML = st.length ? `<table><tr><th>Player</th><th title="attackers hit">Hits</th><th title="stones placed">Placed</th><th title="stones knocked down by their throws">Knocked</th><th title="balls caught">Catches</th><th title="times out">Out</th></tr>${rows}</table>` : '';
    $('resStatsBox').classList.toggle('hidden', !st.length);
    $('resRecord').textContent = extra.record || '';
    $('btnAgain').classList.toggle('hidden', !isHost);
    $('resWait').classList.toggle('hidden', isHost);
    this.show('result');
  }

  // called every frame while in a game
  update(snap, myId, st) {
    const e = this.el;
    const me = snap.p.find((r) => r[P.ID] === myId);
    this._set('scA', snap.sc[0], (v) => { e.scA.textContent = v; });
    this._set('scB', snap.sc[1], (v) => { e.scB.textContent = v; });
    this._set('at', snap.ph === 'lobby' ? -1 : snap.at, (v) => e.sides.forEach((s, i) => s.classList.toggle('attack', i === v)));
    const showTime = snap.ph === 'scramble' || (snap.ph === 'throw' && !snap.fl);
    this._set('tm', showTime ? snap.tm : '–', (v) => { e.timer.textContent = v === '–' ? v : clock(v); e.timer.classList.toggle('low', v !== '–' && v <= 10 && snap.ph === 'scramble'); });
    this._set('pc', snap.ph === 'scramble' || snap.ph === 'roundEnd' ? snap.pc : 0, (v) => e.pips.forEach((p, i) => p.classList.toggle('on', i < v)));

    let role = '';
    const placer = snap.ph === 'scramble' && snap.pi >= 0 ? snap.p.find((r) => r[P.ID] === snap.pi) : null;
    const hasBall = !!me && snap.b[3] === myId;
    const alive = !!me && !!(me[P.FLAGS] & 1);
    const attack = !!me && me[P.TEAM] === snap.at;
    if (me) {
      if (snap.ph === 'throw') {
        if (snap.th === myId) role = hasBall ? 'Your throw! Harder hit = more stones down = more points' : 'Good throw?';
        else role = attack ? 'Your team\'s throw: stay behind the throw line, your turn comes soon' : 'Other team\'s throw: stay back, get the ball if they hit the stack';
      } else if (snap.ph === 'scramble') {
        if (alive && !attack && !hasBall && placer && snap.b[3] < 0) role = `${placer[P.NAME]} is setting stone ${snap.pc + 1} down — get the ball!`;
        else if (!alive) role = 'You are out — watching your team';
        else if (attack) {
          const c = me[P.CARRY];
          if (c < 0 && placer && snap.pc < 6) role = `${placer[P.NAME]} is setting stone ${snap.pc + 1} — bring stone ${snap.pc + 2} next!`;
          else if (c < 0) role = `Grab stone ${snap.pc + 1} (yellow arrow) — dodge the ball!`;
          else if (c === snap.pc) role = snap.pi === myId ? `Setting stone ${c + 1} down — stay in the circle!` : `Bring stone ${c + 1} into the base circle and stay there`;
          else role = `You hold stone ${c + 1}, but stone ${snap.pc + 1} goes first — GRAB drops it`;
        } else if (hasBall && placer) {
          role = `${placer[P.NAME]} is setting a stone down — hit them!`;
        } else if (hasBall) {
          const caller = snap.p.find((r) => r[P.ID] !== myId && r[P.TEAM] === me[P.TEAM] && (r[P.FLAGS] & 5) === 5);
          role = caller ? `${caller[P.NAME]} is calling for the ball — pass or throw!` : 'You have the ball — throw it at an attacker!';
          if (snap.hl >= 0 && snap.hl <= 30) role = `Throw or pass now: the ball drops from your hand in ${snap.hl} s`;
          else if (snap.hl > 30) role += ` (you can hold it ${clock(snap.hl)} more)`;
        } else role = snap.b[3] >= 0 ? 'A team-mate has the ball — CALL for it when you are close to a runner' : 'Get the ball!';
      }
    }
    this._set('role', role, (v) => { e.role.textContent = v; });

    // place timer: who is setting which stone down, and how far along
    const pk = placer ? `${placer[P.ID]}|${snap.pc}|${me && me[P.TEAM] !== snap.at ? 1 : 0}` : '';
    this._set('placeBar', pk, () => {
      e.placeBar.classList.toggle('on', !!placer);
      if (!placer) return;
      e.placeBar.classList.toggle('mine', placer[P.ID] === myId);
      e.placeBar.classList.toggle('foe', !!me && me[P.TEAM] !== snap.at);
    });
    if (placer) {
      const left = Math.max(0, (1 - snap.pf) * placeTime(snap.pc));
      const who = placer[P.ID] === myId ? 'You' : placer[P.NAME];
      this._set('placeTxt', `${who}|${snap.pc}|${left.toFixed(1)}`, () => { e.placeTxt.textContent = `${who}: stone ${snap.pc + 1} · ${left.toFixed(1)}s`; });
      e.placeFill.style.width = Math.round(snap.pf * 100) + '%';
    }

    const holderRow = snap.b[3] >= 0 ? snap.p.find((r) => r[P.ID] === snap.b[3]) : null;
    const canCall = alive && !attack && snap.ph === 'scramble' && !!holderRow && holderRow[P.ID] !== myId && holderRow[P.TEAM] === me[P.TEAM];
    this._set('callBtn', canCall ? ((me[P.FLAGS] & 4) ? 2 : 1) : 0, (v) => { e.bCall.classList.toggle('hidden-btn', v === 0); e.bCall.classList.toggle('called', v === 2); });
    this._set('throwBtn', hasBall ? (st.charging ? 2 : 1) : 0, (v) => { e.bThrow.classList.toggle('off', v === 0); e.bThrow.classList.toggle('hot', v > 0); });
    const canAct = alive && attack && snap.ph === 'scramble';
    // in the base circle with the needed stone the button does nothing (the stone is being set down)
    const setting = canAct && me[P.CARRY] === snap.pc && inBase({ x: me[P.X], z: me[P.Z] });
    this._set('actBtn', setting ? 3 : canAct ? (me[P.CARRY] >= 0 ? 2 : 1) : 0, (v) => {
      e.bAct.classList.toggle('off', v === 0 || v === 3); e.bAct.classList.toggle('go', v === 1); e.bAct.textContent = v === 3 ? 'SET…' : v === 2 ? 'DROP' : 'GRAB';
    });
    this._set('cam', st.fpp, (v) => { e.bCam.textContent = v ? 'FPP' : 'TPP'; });
    if (st.charging) {
      if (!e.aimTip) e.aimTip = document.getElementById('aimTip');
      const tip = st.cancelArmed ? 'Let go to cancel' : st.aimHit === 'stack' ? 'On the stack' : st.aimHit === 'enemy' ? 'On target' : st.aimHit === 'mate' ? 'Pass' : 'Aim';
      const ready = !st.cancelArmed && (st.pulse || 0) > 0.88;
      const cls = (st.cancelArmed ? 'cancel' : st.aimHit || '') + (ready ? ' ready' : '');
      if (!this.tipsLeft) { try { this.tipsLeft = 6 - (+localStorage.getItem('sg_pulse_tip') || 0); } catch (_) { this.tipsLeft = 6; } }
      const sub = st.cancelArmed ? '' : ready ? 'Let go now' : this.tipsLeft > 0 ? 'Let go as the ring closes' : '';
      this._set('aimTip', tip + cls + sub, () => {
        e.aimTip.innerHTML = tip + (sub ? `<small>${sub}</small>` : ''); e.aimTip.className = 'on ' + cls;
      });
    } else this._set('aimTip', '', () => { if (e.aimTip) { e.aimTip.textContent = ''; e.aimTip.className = ''; } });
  }
}
