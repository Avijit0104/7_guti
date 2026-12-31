// Aim by target, not by power. You pick WHERE the ball should land (a tap picks the best target for you; a drag
// moves the target ring; the mouse puts it where the crosshair meets the ground) and this works out the throw that
// gets it there, so there is no power to judge. Same idea as the attack stick in popular phone arena games.
// The throw it makes is the same {direction, power} the game always sent, so online play is untouched.
import { C, STONES, handPos } from './config.js';
const P = { ID: 0, TEAM: 1, X: 2, Y: 3, Z: 4, FLAGS: 8 }; // the snapshot row layout (P in view.js)

export const MAX_RANGE = 24;     // furthest target, metres
const MAGNET = 2.3;              // the ring jumps onto a player or the stack this close to it
const STEP = 1 / 60, DAMP = Math.pow(1 - C.BALL_DAMP, STEP);
export const STACK_Y = STONES.reduce((a, s) => a + s.hh * 2, 0) * 0.5; // aim at the middle of the stack

// height of a ball thrown from hp at speed s and angle a when it has gone R metres sideways (same steps as the arc)
function heightAt(hp, R, s, a) {
  let h = 0, y = hp[1], vh = s * Math.cos(a), vy = s * Math.sin(a);
  for (let i = 0; i < 400; i++) {
    vy -= C.GRAV * STEP; vh *= DAMP; vy *= DAMP;
    const nh = h + vh * STEP, ny = y + vy * STEP;
    if (nh >= R) return y + (ny - y) * (R - h) / (nh - h);
    if (ny < -1) return -99;
    h = nh; y = ny;
  }
  return -99;
}

// The throw that lands on target t {x,y,z}: a flat, quick arc for near targets, a higher one for far targets.
// strength 0..1: 0 is the easy throw (just enough speed, a soft arc), 1 is the hardest throw the game allows
// (fast and flat). How hard the ball meets the stack decides how many stones come off (config.js stonesKnocked).
// fast: a throw at a player, sent fast and flat so it gets there before they run far
export function solveThrow(me, t, strength = 0, fast = false) {
  const hp = handPos(me), dx = t.x - hp[0], dz = t.z - hp[2], R = Math.max(0.5, Math.hypot(dx, dz));
  let easy = Math.min(C.THROW_MAX, Math.max(C.THROW_MIN + 1, 7 + R * 0.62));
  if (fast) easy = Math.max(easy, C.THROW_MAX * 0.8);
  let s = easy + (C.THROW_MAX - easy) * Math.pow(Math.max(0, Math.min(1, strength)), 1.8), a = 0.15;
  for (let tries = 0; tries < 8; tries++) {
    // the low arc: height at R rises with the angle up to about 0.75 rad
    let lo = -0.35, hi = 0.75;
    if (heightAt(hp, R, s, hi) < t.y) { if (s >= C.THROW_MAX) { a = hi; break; } s = Math.min(C.THROW_MAX, s + 2.5); continue; }
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (heightAt(hp, R, s, m) < t.y) lo = m; else hi = m; }
    a = (lo + hi) / 2; break;
  }
  const c = Math.cos(a), d = [dx / R * c, Math.sin(a), dz / R * c];
  const p = (s - C.THROW_MIN) / (C.THROW_MAX - C.THROW_MIN);
  // how long the ball takes to get there, for leading a running player
  let h = 0, vh = s * c, T = 0;
  for (let i = 0; i < 400 && h < R; i++) { vh *= DAMP; h += vh * STEP; T += STEP; }
  return { d, p, v: [d[0] * s, d[1] * s, d[2] * s], T };
}

// What can be aimed at: the stack (only while it's being thrown at) and every player standing.
export function targets(snap, myId, disp) {
  const me = snap.p.find((r) => r[P.ID] === myId), myTeam = me ? me[P.TEAM] : -1, out = [];
  if (snap.ph === 'throw') out.push({ x: 0, y: STACK_Y, z: 0, kind: 'stack' });
  for (const r of snap.p) {
    if (r[P.ID] === myId || !(r[P.FLAGS] & 1) || (r[P.FLAGS] & 8)) continue;
    const d = disp && disp.get(r[P.ID]), x = d ? d.x : r[P.X], y = d ? d.y : r[P.Y], z = d ? d.z : r[P.Z];
    out.push({ x, y: y + 0.95, z, kind: r[P.TEAM] === myTeam ? 'mate' : 'enemy', id: r[P.ID], vx: d ? d.vx || 0 : 0, vz: d ? d.vz || 0 : 0 });
  }
  return out;
}

// The ring snaps onto the nearest target close to the point (the stack wins over a player standing by it).
export function snapTo(pt, list) {
  let best = null, bd = MAGNET;
  for (const q of list) {
    const dd = Math.hypot(q.x - pt.x, q.z - pt.z) - (q.kind === 'stack' ? 0.6 : 0);
    if (dd < bd) { bd = dd; best = q; }
  }
  return best ? { ...best } : { x: pt.x, y: 0.15, z: pt.z, kind: null };
}

// A tap: the stack when it's your turn to knock it; in the scramble the nearest opponent you're facing
// (the one most in front of you, then the nearest); otherwise a point well ahead.
export function autoTarget(me, snap, list, wantEnemy) {
  const st = list.find((q) => q.kind === 'stack');
  if (st) return { ...st };
  const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  let best = null, bs = Infinity;
  if (wantEnemy) for (const q of list) {
    if (q.kind !== 'enemy') continue;
    const dx = q.x - me.x, dz = q.z - me.z, d = Math.hypot(dx, dz);
    if (d > MAX_RANGE || d < 0.8) continue;
    const cos = (dx * fx + dz * fz) / d;
    if (cos < 0.35) continue;                       // about 70 degrees either side of where you face
    const score = d * (2 - cos);
    if (score < bs) { bs = score; best = q; }
  }
  if (best) return { ...best };
  return { x: me.x + fx * 14, y: 0.15, z: me.z + fz * 14, kind: null };
}

// The strength pulse: while you hold THROW a thin ring closes in on the target and opens again (once a second).
// Let go as it closes for a hard throw. A quick tap is the easy throw. Returns 0..1.
export const PULSE = 1.1;
export function pulseAt(holdT) {
  if (holdT < 0.12) return 0;
  const f = ((holdT - 0.12) % PULSE) / PULSE;   // 0 open, 0.5 closed, 1 open again
  return 1 - Math.abs(2 * f - 1);
}
// how the strength is scored: near the closed ring counts as a perfect release
export const PERFECT = 0.88; // the closed ring: a window of about an eighth of a second
export function strengthOf(pulse) { return pulse > PERFECT ? 1 : Math.pow(pulse, 1.5) * 0.62; }

// Aim where a running player will be when the ball gets there (two passes are plenty). Returns the new point,
// with its own x/z moved ahead and the player's spot now kept in px/pz so the guide can show the lead.
export function leadTarget(me, t, strength) {
  if (!t.id && t.id !== 0 || (!t.vx && !t.vz)) return t;
  const sp = Math.hypot(t.vx, t.vz); if (sp < 0.6) return t;
  let q = t;
  for (let i = 0; i < 2; i++) {
    const T = solveThrow(me, q, strength).T, k = Math.min(1, 6 / (sp * T || 1));   // lead at most 6 m
    q = { ...t, x: t.x + t.vx * T * k, z: t.z + t.vz * T * k, px: t.x, pz: t.z };
  }
  return q;
}
