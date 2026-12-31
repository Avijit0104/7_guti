// The nine kids from Double Take (Avijit, his cousins and his childhood friends), playing Sat Guti.
// js/kids/ is Double Take's character code as it is (bodies: Quaternius CC0; heads, hair and clothes:
// MakeHuman CC0). This wrapper gives a kid the same interface as the game's other character classes
// (group, label, glow, handWorld, update, dispose, carryY, carryF, throwT) and drives its animations
// from the game state: running, holding the ball, throwing, carrying and setting stones, being hit.
import * as THREE from '../vendor/three.module.min.js';
import { makeLabel } from './character.js';
import { makeGroundGlow, glowPulse } from './glow.js';
import { Kid, kidsReady, loadKids } from './kids/kids.js';
import { CAST } from './kids/cast.js';

const HIT_TIME = 0.28;  // the stumble when hit, before falling
const PICK_TIME = 0.45; // the quick bend to pick a stone up
const THROW_SPEED = 1.7;
const ARM_AXIS = new THREE.Vector3(0, 0, 1);
const SMALL = matchMedia('(pointer: coarse)').matches;

export const KIDS = CAST;
export const loadKidPeople = (base = 'models/kids/chars/') => loadKids(base).then(() => true)
  .catch((err) => { console.warn('Kid models unavailable, using the built-in figures:', err); return false; });
export const kidPeopleReady = kidsReady;

export class KidPerson {
  constructor({ id = 0, outfit = -1, shirt = 0xe2483d, name = '', labelCss = '#fff' }) {
    const ci = outfit >= 0 ? outfit % CAST.length : id % CAST.length, c = CAST[ci];
    this.outfit = ci;
    // phones get the lighter head and clothes pictures, computers the sharp ones
    const kid = this.kid = new Kid(ci, { outline: !SMALL });
    this.group = kid.group;
    this.model = kid.model;
    kid.model.rotation.y = Math.PI; // the kid faces +Z, the game faces -Z
    // the team colour: a rim of light round the kid, a glow on the ground, the name in team colour
    const u = kid.mat.userData.u;
    u.rimCol.value.setHex(shirt); u.rimAmt.value = 1.05;
    this._u = u;
    if (kid.hairMat) kid.hairMat.emissive = new THREE.Color(shirt).multiplyScalar(0.05);
    kid.shadow.visible = false; // the scene has real shadows
    this.mesh = kid.mesh;
    kid.mesh.castShadow = true;
    if (kid.hairMesh) kid.hairMesh.castShadow = true;
    this.glow = makeGroundGlow(shirt, 1.3);
    this.group.add(this.glow);
    this.label = makeLabel(name, labelCss);
    this.label.position.y = c.h + 0.32;
    this.group.add(this.label);
    this.hand = kid.hand;
    this.upper = [kid.bones.upperarm_l, kid.bones.upperarm_r];
    this.armOut = /BodySkirt/.test(c.body || '') ? 0.14 : 0.05; // frocks and kameez: arms a little away from the cloth
    const A = this.act = kid.act;
    A.kneel.L.setEffectiveTimeScale(0); A.kneel.U.setEffectiveTimeScale(0); // driven by the place timer
    this.throwDur = A.shout.dur / THROW_SPEED;
    this.throwT = 9; this.lastThr = -1; this.dead = false; this.deadT = 0;
    this.carryY = 0.6 * c.h; this.carryF = 0.32;
  }

  handWorld(out) {
    if (this.hand) return this.hand.getWorldPosition(out);
    return out.copy(this.group.position).setY(this.group.position.y + 1.1);
  }

  _only(key) {
    const A = this.act;
    for (const k in A) { const w = k === key ? 1 : 0; A[k].L.setEffectiveWeight(w); A[k].U.setEffectiveWeight(w); A[k].wL = A[k].wU = w; }
  }

  // s: { speed, mv, air, carry, bench, dance, place, placeT, ball, alive, thr, pitch }
  update(dt, s) {
    const A = this.act, kid = this.kid;
    if (this._saved) { for (const [b, q] of this._saved) b.quaternion.copy(q); this._saved = null; }
    this._u.rimAmt.value = 0.95 * glowPulse.value;
    if (this.lastThr < 0) this.lastThr = s.thr;
    if (s.thr !== this.lastThr) {
      this.lastThr = s.thr; this.throwT = 0;
      A.shout.U.reset(); A.shout.U.setEffectiveTimeScale(THROW_SPEED); A.shout.U.play();
    }
    this.throwT += dt;

    if (!s.alive) {
      if (s.bench) { // out: squatting behind the throw line, watching the rest of the round
        this.benched = true;
        this._only('crouch');
        kid.mixer.update(dt);
        this.group.visible = true; this.glow.visible = false;
        return;
      }
      if (!this.dead) {
        this.dead = true; this.deadT = 0; this.falling = false;
        for (const p of ['L', 'U']) { A.hit[p].reset(); A.hit[p].play(); }
      }
      this.deadT += dt;
      if (this.deadT >= HIT_TIME && !this.falling) { this.falling = true; for (const p of ['L', 'U']) { A.death[p].reset(); A.death[p].play(); } }
      this._only(this.falling ? 'death' : 'hit');
      kid.mixer.update(dt);
      this.group.visible = this.deadT < 2.2;
      this.label.visible = this.glow.visible = false;
      return;
    }
    if (this.dead || this.benched) { this.dead = this.benched = false; this.glow.visible = true; A.idle.wL = A.idle.wU = 1; }
    this.group.visible = true;
    if (s.carry && !this.hadCarry) this.pickT = 0;
    this.hadCarry = !!s.carry;
    this.pickT = (this.pickT ?? 9) + dt;

    const k = 1 - Math.exp(-12 * dt);
    const sp = s.speed !== undefined ? s.speed : s.mv * 6.2;
    const kneel = !!s.place && sp < 0.6 && !s.air;
    const picking = !kneel && this.pickT < PICK_TIME && !s.air;
    const dancing = !!s.dance && sp < 0.6 && !s.air && !s.ball && !kneel && !picking;
    const loco = s.air ? 'jump' : s.place ? (kneel ? 'kneel' : 'crouchWalk') : picking ? 'kneel' : dancing ? 'dance'
      : sp > 0.5 ? (sp > 4.3 ? 'sprint' : sp > 1.9 ? 'jog' : 'walk') : 'idle';
    const throwing = this.throwT < this.throwDur;
    const over = throwing ? 'shout' : kneel || picking ? 'kneel' : dancing ? 'dance' : s.ball ? 'ball' : s.carry ? 'carry' : null;
    if (kneel) A.kneel.L.time = A.kneel.U.time = Math.min(3.9, s.placeT || 0);
    else if (picking) A.kneel.L.time = A.kneel.U.time = 0.8 * Math.sin(Math.PI * this.pickT / PICK_TIME);
    for (const key in A) {
      const a = A[key];
      const tL = key === loco ? 1 : 0;
      const tU = over ? (key === over ? 1 : 0) : tL;
      a.wL += (tL - a.wL) * k;
      a.wU += (tU - a.wU) * (over === 'shout' ? Math.min(1, k * 3) : k);
      a.L.setEffectiveWeight(a.wL); a.U.setEffectiveWeight(a.wU);
    }
    const ts = (a, v) => { a.L.setEffectiveTimeScale(v); a.U.setEffectiveTimeScale(v); };
    ts(A.walk, Math.max(0.6, Math.min(1.6, sp / 1.5)));
    ts(A.jog, Math.max(0.75, Math.min(1.45, sp / 3.4)));
    ts(A.sprint, Math.max(0.8, Math.min(1.3, sp / 6.2)));
    kid.mixer.update(dt);
    this._saved = this.upper.filter(Boolean).map((b) => [b, b.quaternion.clone()]);
    const out = this.armOut * (1 - Math.max(A.shout.wU, A.carry.wU, A.ball.wU));
    if (out > 0.001) {
      if (this.upper[0]) this.upper[0].rotateOnAxis(ARM_AXIS, out);
      if (this.upper[1]) this.upper[1].rotateOnAxis(ARM_AXIS, -out);
    }
  }

  dispose() {
    this.kid.dispose();
    this.glow.material.dispose();
    this.label.material.map.dispose();
    this.label.material.dispose();
  }
}
