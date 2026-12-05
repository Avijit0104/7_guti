// Small round map in the top-right corner. Two views (tap or M to switch):
//  - around you: 30 m round you, turned so that where you look is up (the default);
//  - whole field: the full field, your team's throw line at the bottom.
// Shows the stack, loose stones (the one the stack needs next is bright), the ball, obstacles and players.
// Drawn on a 2D canvas about 12 times a second.
import { C, OBSTACLES, TEAMS } from './config.js';
import { P } from './view.js';

export class Minimap {
  constructor(el) {
    this.el = el;
    this.g = el.getContext('2d');
    this.whole = false;
    this.t = 0;
    el.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.toggle(); });
    try { this.whole = localStorage.getItem('sg_map') === 'whole'; } catch (_) { /* private mode */ }
  }

  toggle() {
    this.whole = !this.whole;
    try { localStorage.setItem('sg_map', this.whole ? 'whole' : 'near'); } catch (_) { /* private mode */ }
    this.t = 1;
  }

  // snap: latest snapshot, me: {x, z, yaw} (your displayed position), myId
  update(dt, snap, me, myId, show) {
    this.el.classList.toggle('hidden', !show);
    if (!show || !snap) return;
    this.t += dt;
    if (this.t < 1 / 12) return;
    this.t = 0;

    const el = this.el, g = this.g;
    const css = el.clientWidth || 120, dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(css * dpr);
    if (el.width !== W) { el.width = W; el.height = W; }
    const R = W / 2;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath(); g.arc(R, R, R - 1, 0, Math.PI * 2); g.clip();
    g.fillStyle = 'rgba(30,48,26,0.82)'; g.fillRect(0, 0, W, W);

    const myRow = snap.p.find((r) => r[P.ID] === myId);
    const myTeam = myRow ? myRow[P.TEAM] : 0;
    let cx, cz, rot, scale;
    if (this.whole) {
      // the whole field fits; attackers' side (+z) at the bottom when you attack, at the top when you defend
      cx = 0; cz = 0; rot = myTeam === snap.at ? 0 : Math.PI;
      scale = (R * 0.92) / Math.hypot(C.FIELD_X, C.FIELD_Z);
    } else {
      cx = me ? me.x : 0; cz = me ? me.z : 0; rot = me ? me.yaw : 0; // turns the way you look to 'up'
      scale = R / 30; // 30 m from the centre to the edge
    }
    // world (x, z) -> canvas: forward (-z when yaw 0) is up
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const tx = (x, z) => { const dx = x - cx, dz = z - cz; return [R + (dx * cs - dz * sn) * scale, R + (dx * sn + dz * cs) * scale]; };
    const edge = (p) => { // keep a point inside the circle (for things off the map)
      const dx = p[0] - R, dy = p[1] - R, d = Math.hypot(dx, dy), m = R - 7;
      return d > m ? [R + dx / d * m, R + dy / d * m, true] : [p[0], p[1], false];
    };

    // field: dirt area, lines
    const corners = [[-C.FIELD_X, -C.FIELD_Z], [C.FIELD_X, -C.FIELD_Z], [C.FIELD_X, C.FIELD_Z], [-C.FIELD_X, C.FIELD_Z]].map(([x, z]) => tx(x, z));
    g.beginPath(); corners.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath();
    g.fillStyle = 'rgba(176,138,90,0.75)'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1.2 * dpr; g.stroke();
    const line = (z, color) => { const a = tx(-C.FIELD_X, z), b = tx(C.FIELD_X, z); g.strokeStyle = color; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
    line(C.THROW_Z, 'rgba(255,255,255,0.55)'); line(-C.DEF_LINE, 'rgba(255,255,255,0.55)');

    // obstacles
    g.fillStyle = 'rgba(70,50,30,0.85)';
    for (const o of OBSTACLES) { const p = tx(o.x, o.z); g.beginPath(); g.arc(p[0], p[1], Math.max(1.5 * dpr, o.r * scale), 0, Math.PI * 2); g.fill(); }

    // the stack / base circle
    const base = tx(0, 0);
    g.strokeStyle = '#ffe066'; g.lineWidth = 1.5 * dpr;
    g.beginPath(); g.arc(base[0], base[1], Math.max(3 * dpr, C.BASE_R * scale), 0, Math.PI * 2); g.stroke();

    // stones on the ground; the one needed next is bright and pulses (shown at the edge when far away)
    const scr = snap.ph === 'scramble';
    if (scr) {
      for (let i = 0; i < 7; i++) {
        const s = snap.s[i];
        if (s[7] !== 1) continue;
        const next = i === snap.pc;
        let p = tx(s[0], s[2]);
        if (next) p = edge(p);
        const r = (next ? 3.2 + Math.sin(performance.now() / 160) * 0.8 : 2) * dpr;
        g.fillStyle = next ? '#ffe066' : 'rgba(220,214,200,0.9)';
        g.beginPath(); g.arc(p[0], p[1], r, 0, Math.PI * 2); g.fill();
      }
    }

    // players
    for (const r of snap.p) {
      if (!(r[P.FLAGS] & 1)) continue;
      const p = tx(r[P.X], r[P.Z]);
      const isMe = r[P.ID] === myId;
      if (isMe) continue;
      g.fillStyle = TEAMS[r[P.TEAM]].css;
      g.beginPath(); g.arc(p[0], p[1], 3 * dpr, 0, Math.PI * 2); g.fill();
      if (r[P.CARRY] >= 0) { g.strokeStyle = '#fff'; g.lineWidth = 1.2 * dpr; g.stroke(); }
    }

    // ball (at the edge when off the map)
    const b = snap.b;
    if (snap.ph === 'scramble' || snap.ph === 'throw') {
      const p = edge(tx(b[0], b[2]));
      g.fillStyle = b[4] ? '#ff6a3d' : '#d9f04a';
      g.strokeStyle = '#1c2a1a'; g.lineWidth = 1 * dpr;
      g.beginPath(); g.arc(p[0], p[1], 3.4 * dpr, 0, Math.PI * 2); g.fill(); g.stroke();
    }

    // you: an arrow pointing where you look
    if (me && myRow) {
      const p = tx(me.x, me.z);
      const a = rot - me.yaw; // 0 in the "around you" view: up is where you look
      g.save(); g.translate(p[0], p[1]); g.rotate(a);
      g.fillStyle = '#fff'; g.strokeStyle = TEAMS[myTeam].css; g.lineWidth = 1.5 * dpr;
      g.beginPath(); g.moveTo(0, -6 * dpr); g.lineTo(4.5 * dpr, 4.5 * dpr); g.lineTo(0, 2 * dpr); g.lineTo(-4.5 * dpr, 4.5 * dpr); g.closePath();
      g.fill(); g.stroke(); g.restore();
    }
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1.5 * dpr;
    g.beginPath(); g.arc(R, R, R - 1, 0, Math.PI * 2); g.stroke();
  }
}
