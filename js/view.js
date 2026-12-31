// Draws the game state: players, ball, stones, markers, effects, and drives the camera (TPP / FPP).
// It only reads snapshots; it never changes the game.
import * as THREE from '../vendor/three.module.min.js';
import { C, STONES, TEAMS, handPos, stackY, placeTime } from './config.js';
import { Human } from './character.js';
import { RigHuman, riggedReady } from './rigged.js';
import { Kid } from './kid.js';
import { KidPerson as Person, kidPeopleReady as peopleReady } from './kidperson.js';
import { CAST } from './cast.js';

// Which characters to draw: the village kids (default), ?chars=kaykit for the KayKit models, ?chars=simple for the first figures.
function ballTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#e9f76a'); gr.addColorStop(0.5, '#d7ec45'); gr.addColorStop(1, '#c4dc35');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`; g.fillRect(Math.random() * 256, Math.random() * 128, 1.5, 1.5); }
  g.strokeStyle = '#fbfff0'; g.lineWidth = 5; g.lineCap = 'round';
  g.beginPath();
  for (let x = 0; x <= 256; x += 2) { const y = 64 + Math.sin((x / 256) * Math.PI * 4) * 30; x ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const CHARS = new URLSearchParams(location.search).get('chars') || 'kids';

function callMarker() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffe066'; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 6;
  g.beginPath(); g.arc(64, 56, 44, 0, Math.PI * 2); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(48, 96); g.lineTo(64, 122); g.lineTo(80, 96); g.closePath(); g.fill();
  g.fillStyle = '#2a1c06'; g.font = '900 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('PASS', 64, 58);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(0.7, 0.7, 1); s.renderOrder = 5; s.visible = false;
  return s;
}

// snapshot player array indexes
export const P = { ID: 0, TEAM: 1, X: 2, Y: 3, Z: 4, YAW: 5, PITCH: 6, MV: 7, FLAGS: 8, CARRY: 9, THR: 10, TP: 11, NAME: 12, CHAR: 13 };

const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function stoneTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d8d2c8'; g.fillRect(0, 0, 256, 256);
  let s = 77; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  for (let i = 0; i < 40; i++) { const x = r() * 256, y = r() * 256, rad = 20 + r() * 60, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, r() < 0.5 ? 'rgba(120,110,100,0.18)' : 'rgba(255,250,240,0.2)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  for (let i = 0; i < 5000; i++) { const v = r(); g.fillStyle = v < 0.5 ? 'rgba(70,64,58,0.35)' : v < 0.8 ? 'rgba(255,255,255,0.35)' : 'rgba(150,120,90,0.35)'; g.fillRect(r() * 256, r() * 256, 1 + r() * 1.5, 1 + r() * 1.5); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function rockGeometry(hw, hh, seed) {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position;
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const bump = new Map(); // same offset for duplicated vertices so the rock has no cracks
  for (let i = 0; i < p.count; i++) {
    const key = p.getX(i).toFixed(3) + p.getY(i).toFixed(3) + p.getZ(i).toFixed(3);
    if (!bump.has(key)) bump.set(key, 0.9 + rnd() * 0.2);
    const k = bump.get(key);
    // squash into a flat pebble with a fairly flat top and bottom
    const y = Math.sign(p.getY(i)) * Math.pow(Math.abs(p.getY(i)), 0.55);
    p.setXYZ(i, p.getX(i) * hw * 1.06 * k, y * hh * 1.12, p.getZ(i) * hw * 0.96 * k);
  }
  g.computeVertexNormals();
  return g;
}

export class View {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.chars = new Map();
    this.A = null; this.B = null; this.direct = true;
    this.shake = 0; this.shakeAmp = 0.25;
    this.hitStop = 0; // a split-second freeze of the picture when someone is hit
    this.disp = new Map(); // id -> displayed {x,y,z,yaw}
    this.markers = new Map(); // id -> 'PASS' sprite
    this._v = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion();

    // ball
    // a rubber play ball: yellow-green felt with a white seam
    this.ballMat = new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.82, emissive: 0xff3b1f, emissiveIntensity: 0 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(C.BALL_R, 24, 16), this.ballMat);
    this.ball.scale.setScalar(0.8); // drawn a little smaller than its hit size, so it sits in a child's hand
    this.ball.castShadow = true;
    scene.add(this.ball);

    // stones
    // river stones, each a slightly different shade, with a speckled surface
    const tones = [0xb7ab9b, 0xc4b6a2, 0xa9a8a4, 0xcbbfae, 0xb3a596, 0xc8c1b6, 0xa49d94];
    const stoneTex = stoneTexture();
    this.stones = STONES.map((s, i) => {
      const m = new THREE.Mesh(rockGeometry(s.hw, s.hh, i + 3), new THREE.MeshStandardMaterial({ color: tones[i], map: stoneTex, roughness: 0.78 }));
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      return m;
    });

    // base ring + "next stone" arrow
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(C.BASE_R - 0.12, C.BASE_R, 48), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.04;
    scene.add(this.ring);
    // place timer: a ring inside the base circle that fills while someone sets a stone down
    const PSEG = this.placeSeg = 72;
    this.placeTrack = new THREE.Mesh(new THREE.RingGeometry(C.BASE_R - 0.42, C.BASE_R - 0.18, PSEG),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    this.placeFillMat = new THREE.MeshBasicMaterial({ color: 0x6dff7a, transparent: true, opacity: 0.9, depthWrite: false });
    this.placeFill = new THREE.Mesh(new THREE.RingGeometry(C.BASE_R - 0.42, C.BASE_R - 0.18, PSEG, 1, Math.PI / 2, Math.PI * 2), this.placeFillMat);
    for (const m of [this.placeTrack, this.placeFill]) { m.rotation.x = -Math.PI / 2; m.position.y = 0.045; m.visible = false; m.renderOrder = 2; scene.add(m); }
    this.placeFill.position.y = 0.05;
    this._stackQ = new THREE.Quaternion(); this._eul = new THREE.Euler(); this._top = new THREE.Vector3();
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.5, 4), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
    this.arrow.rotation.x = Math.PI;
    scene.add(this.arrow);
    // ring under the current thrower
    this.turnRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
    this.turnRing.rotation.x = -Math.PI / 2;
    scene.add(this.turnRing);

    // aim arc: the whole flight, dot by dot, to where the ball first meets something (the stack, a player, the
    // ground). The ring at the end turns green over the stack, red over a player you can hit, blue for a pass.
    this.arcN = 36;
    this.arc = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }), this.arcN);
    this.arc.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.arcN * 3), 3);
    this.arc.frustumCulled = false; this.arc.visible = false; this.arc.renderOrder = 3;
    scene.add(this.arc);
    this.land = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    this.land.rotation.x = -Math.PI / 2; this.land.visible = false; this.land.renderOrder = 3;
    scene.add(this.land);
    // The reticle on the ground where the throw is going: a soft glow, a thin ring with four small ticks that turn
    // slowly, a centre dot, and an outer strength ring that closes in while THROW is held (let go as it closes).
    // aimRing is the group, so the rest of the code can show, move and size it as one.
    const rmat = (o = 0.9) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    this.aimRing = new THREE.Group(); this.aimRing.visible = false; scene.add(this.aimRing);
    const gc = document.createElement('canvas'); gc.width = gc.height = 64;
    const gg = gc.getContext('2d'), grd = gg.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,0.55)'); grd.addColorStop(0.55, 'rgba(255,255,255,0.18)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    gg.fillStyle = grd; gg.fillRect(0, 0, 64, 64);
    const flat = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.renderOrder = 3; this.aimRing.add(m); return m; };
    this.retGlow = flat(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gc), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7 }));
    this.retRing = flat(new THREE.RingGeometry(0.86, 1, 64), rmat(0.95));
    this.retDot = flat(new THREE.CircleGeometry(0.07, 16), rmat(0.95));
    this.retTicks = new THREE.Group(); this.aimRing.add(this.retTicks);
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.26), rmat(0.95));
      const a = i * Math.PI / 2; t.position.set(Math.sin(a) * 1.22, 0, Math.cos(a) * 1.22); t.rotation.set(-Math.PI / 2, 0, -a); t.renderOrder = 3;
      this.retTicks.add(t);
    }
    this.retPulse = flat(new THREE.RingGeometry(0.93, 1, 64), rmat(0.7));
    this.retMats = [this.retRing, this.retDot, this.retPulse, this.retGlow, ...this.retTicks.children].map((m) => m.material);
    this.retCol = new THREE.Color(0xffffff); this.retScale = 1;
    this.lockRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.6, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    this.lockRing.rotation.x = -Math.PI / 2; this.lockRing.visible = false; this.lockRing.renderOrder = 3;
    scene.add(this.lockRing);
    // The guide, like a pool or golf aiming line: a solid line through the air with a dark edge so it reads on the
    // sunny ground, its shadow line on the ground (direction at a glance), a see-through "ghost ball" where the ball
    // will hit, a bold ring on what it will hit, and for a runner a short line from them to where they'll be.
    // All drawn on top of the scene, so a tree, a wall or a kid never hides it.
    const ribbon = (n, color, opacity, order) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3));
      const idx = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = order; m.userData.n = n; scene.add(m); return m;
    };
    this.gN = 96;
    this.gEdge = ribbon(this.gN, 0x1a0d04, 0.5, 20);
    this.gCore = ribbon(this.gN, 0xffffff, 0.95, 21);
    this.gShadow = ribbon(this.gN, 0xffffff, 0.45, 19);
    this.gLead = ribbon(2, 0xffffff, 0.7, 21);
    this.ghost = new THREE.Mesh(new THREE.SphereGeometry(C.BALL_R * 1.15, 18, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false }));
    this.ghost.renderOrder = 22; this.ghost.visible = false; scene.add(this.ghost);
    this.ghostRim = new THREE.Mesh(new THREE.RingGeometry(C.BALL_R * 1.15, C.BALL_R * 1.5, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    this.ghostRim.renderOrder = 22; this.ghostRim.visible = false; scene.add(this.ghostRim);
    this.tRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.66, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    this.tRing.rotation.x = -Math.PI / 2; this.tRing.renderOrder = 18; this.tRing.visible = false; scene.add(this.tRing);
    this._v1 = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._v3 = new THREE.Vector3();
    this.aimHit = null; // what the aim arc meets: 'stack', 'enemy', 'mate' or null
    this._c = new THREE.Color(); this._tc = new THREE.Color();
    // a short streak behind the ball in flight, in the colour of the kid who threw it, so everyone sees whose ball it is
    this.trailN = 22;
    this.trail = ribbon(this.trailN, 0xffffff, 0.9, 17);
    // a soft glow round the ball while it flies, so it reads against the ground and the trees
    {
      const gc = document.createElement('canvas'); gc.width = gc.height = 64;
      const g2 = gc.getContext('2d'), gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
      this.ballHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 }));
      this.ballHalo.scale.setScalar(0.75); this.ballHalo.visible = false; this.ballHalo.renderOrder = 18; scene.add(this.ballHalo);
    }
    this.trail.material.depthTest = true;
    this.trailPts = [];
    this._trailCol = new THREE.Color();
    // each kid's own colour: the brightest colour in their clothes (team colour for an all-white outfit)
    this.kidCol = CAST.map((c) => {
      let best = null, bs = 0.12;
      for (const v of Object.values(c.pieces || {})) {
        const col = new THREE.Color(v[0]), hsl = {}; col.getHSL(hsl);
        const sc = hsl.s * Math.min(1, hsl.l * 2.2);
        if (sc > bs) { bs = sc; best = col; }
      }
      if (!best) return null;
      const hsl = {}; best.getHSL(hsl);
      return new THREE.Color().setHSL(hsl.h, Math.max(0.7, hsl.s), Math.min(0.62, Math.max(0.5, hsl.l)));
    });
    this._m = new THREE.Matrix4();

    // a soft round dot, so dust and sparks are not drawn as flat squares
    const dc = document.createElement('canvas'); dc.width = dc.height = 64;
    const dg = dc.getContext('2d'), grad = dg.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.45, 'rgba(255,255,255,0.7)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    dg.fillStyle = grad; dg.fillRect(0, 0, 64, 64);
    const dot = new THREE.CanvasTexture(dc);
    // dust particles
    const N = this.pN = 160;
    this.pPos = new Float32Array(N * 3); this.pVel = new Float32Array(N * 3); this.pLife = new Float32Array(N);
    for (let i = 0; i < N; i++) this.pPos[i * 3 + 1] = -50;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    this.particles = new THREE.Points(pg, new THREE.PointsMaterial({ map: dot, color: 0xd8c09a, size: 0.5, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true }));
    this.particles.frustumCulled = false;
    scene.add(this.particles);
    this.pNext = 0;
    // sparks
    const SN = this.sN = 96;
    this.sPos = new Float32Array(SN * 3); this.sVel = new Float32Array(SN * 3); this.sLife = new Float32Array(SN);
    for (let i = 0; i < SN; i++) this.sPos[i * 3 + 1] = -50;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.sPos, 3));
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ map: dot, color: 0xfff3c0, size: 0.2, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.sparks.frustumCulled = false;
    scene.add(this.sparks);
    this.sNext = 0;
    // shock rings
    this.rings = [0, 1, 2].map(() => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m);
      return { m, t: 9, dur: 0.45, size: 1 };
    });
  }

  push(snap, direct) {
    this.direct = direct;
    if (this.B && snap.n <= this.B.n && !direct) return; // old packet
    snap.rt = performance.now();
    this.A = this.B || snap;
    this.B = snap;
  }

  burst(x, y, z, n, speed) {
    for (let i = 0; i < n; i++) {
      const k = this.pNext = (this.pNext + 1) % this.pN;
      const a = Math.random() * 6.283, s = speed * (0.3 + Math.random() * 0.7);
      this.pPos[k * 3] = x; this.pPos[k * 3 + 1] = y; this.pPos[k * 3 + 2] = z;
      this.pVel[k * 3] = Math.cos(a) * s; this.pVel[k * 3 + 1] = 0.6 + Math.random() * speed * 0.6; this.pVel[k * 3 + 2] = Math.sin(a) * s;
      this.pLife[k] = 0.6 + Math.random() * 0.6;
    }
  }

  // hit feedback: dust, sparks, a shock ring on the ground, a camera shake and (for a hit) a tiny freeze
  onEvent(e, myId = -1) {
    if (e.k === 'scatter') {
      const k = Math.min(1, (e.n || 1) / 7);
      this.burst(0, 0.4, 0, 20 + Math.round(40 * k), 2.4 + 2.6 * k);
      this.spark(0, 0.6, 0, 6 + Math.round(16 * k), 3 + 4 * k);
      this.ringFx(0, 0, 1 + 3 * k, 0xfff1c4);
      this.shake = 0.3 + 0.35 * k; this.shakeAmp = 0.16 + 0.3 * k;
    } else if (e.k === 'out') {
      const d = this.disp.get(e.id);
      if (d) { this.burst(d.x, d.y + 1, d.z, 26, 2.6); this.spark(d.x, d.y + 1.1, d.z, 18, 4.5); this.ringFx(d.x, d.z, 2.2, 0xffffff); }
      const close = d && this.camera.position.distanceTo(this._v.set(d.x, d.y + 1, d.z)) < 14;
      if (e.id === myId || e.by === myId || close) { this.hitStop = 0.085; this.shake = e.id === myId ? 0.45 : 0.25; this.shakeAmp = e.id === myId ? 0.4 : 0.2; }
    } else if (e.k === 'place') { this.burst(0, 0.3, 0, 12, 1.5); this.ringFx(0, 0, C.BASE_R, 0x6dff7a); }
    else if (e.k === 'catch') { const d = this.disp.get(e.id); if (d) this.spark(d.x, d.y + 1.2, d.z, 8, 2); }
    else if (e.k === 'pick') { const d = this.disp.get(e.id); if (d) this.burst(d.x, 0.15, d.z, 6, 1); }
  }

  // bright sparks that fly out fast and fade quickly
  spark(x, y, z, n, speed) {
    for (let i = 0; i < n; i++) {
      const k = this.sNext = (this.sNext + 1) % this.sN;
      const a = Math.random() * 6.283, el = (Math.random() - 0.3) * 1.6, s = speed * (0.5 + Math.random() * 0.5);
      this.sPos[k * 3] = x; this.sPos[k * 3 + 1] = y; this.sPos[k * 3 + 2] = z;
      this.sVel[k * 3] = Math.cos(a) * Math.cos(el) * s; this.sVel[k * 3 + 1] = Math.sin(el) * s + 1.5; this.sVel[k * 3 + 2] = Math.sin(a) * Math.cos(el) * s;
      this.sLife[k] = 0.25 + Math.random() * 0.3;
    }
  }

  // a ring on the ground that grows and fades (a shock wave)
  ringFx(x, z, size, color) {
    const f = this.rings.find((r) => r.t >= r.dur) || this.rings[0];
    f.t = 0; f.dur = 0.45; f.size = size;
    f.m.position.set(x, 0.06, z); f.m.material.color.setHex(color); f.m.visible = true;
  }

  // Throw away the current figures so they are rebuilt (used when the rigged models finish loading).
  rebuildCharacters() {
    for (const c of this.chars.values()) { this.scene.remove(c.h.group); c.h.dispose(); }
    this.chars.clear();
  }

  _char(row) {
    const id = row[P.ID];
    let c = this.chars.get(id);
    if (c && (c.name !== row[P.NAME] || c.team !== row[P.TEAM] || c.char !== row[P.CHAR])) { this.scene.remove(c.h.group); c.h.dispose(); c = null; }
    if (!c) {
      const team = TEAMS[row[P.TEAM]];
      // the human models once they have loaded; until then the code-built figure of the same outfit
      const ci = row[P.CHAR] ?? -1;
      let h;
      const opts = { id, shirt: team.color, name: row[P.NAME], labelCss: team.css };
      if (CHARS === 'kaykit') h = new (riggedReady() ? RigHuman : Human)(opts);
      else if (CHARS === 'simple') h = new Human(opts);
      else if (peopleReady()) h = new Person({ ...opts, outfit: ci });
      else {
        h = new Kid({ ...opts, outfit: ci >= 0 ? CAST[ci % CAST.length].kid : -1 });
        // the old code-built figure only shows if the new kids fail to load; until they arrive nothing shows
        if (!this.allowFallback) h.group.visible = false;
      }
      this.scene.add(h.group);
      c = { h, name: row[P.NAME], team: row[P.TEAM], char: row[P.CHAR] };
      this.chars.set(id, c);
    }
    return c.h;
  }

  // ctx: { myId, me, fpp, aiming, charge, time }
  update(dt, ctx) {
    const A = this.A, B = this.B;
    if (!B) return;
    if (this.hitStop > 0) { this.hitStop -= dt; return; } // hold the picture for a moment on a hit
    let t = 1;
    if (!this.direct) {
      const span = Math.max(16, B.rt - A.rt);
      t = Math.min(1.3, (performance.now() - B.rt) / span);
    }
    const cam = this.camera;

    // ---- players
    for (let i = 0; i < B.p.length; i++) {
      const b = B.p[i], a = (A.p[i] && A.p[i][P.ID] === b[P.ID] && A.p[i][P.TP] === b[P.TP]) ? A.p[i] : b;
      const id = b[P.ID], h = this._char(b);
      let d = this.disp.get(id);
      if (!d) { d = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, mv: 0 }; this.disp.set(id, d); }
      const alive = !!(b[P.FLAGS] & 1);
      if (id === ctx.myId && ctx.me && alive) {
        const m = ctx.me;
        d.x = m.x; d.y = m.y; d.z = m.z; d.yaw = m.yaw; d.pitch = m.pitch; d.mv = m.mv;
      } else {
        d.x = lerp(a[P.X], b[P.X], t); d.y = lerp(a[P.Y], b[P.Y], t); d.z = lerp(a[P.Z], b[P.Z], t);
        d.yaw = lerpAngle(a[P.YAW], b[P.YAW], Math.min(1, t)); d.pitch = b[P.PITCH]; d.mv = lerp(a[P.MV], b[P.MV], Math.min(1, t));
      }
      h.group.position.set(d.x, d.y, d.z);
      // ground speed, and the direction actually travelled (players can run sideways or backwards)
      if (d.px !== undefined && dt > 0) {
        const vx = (d.x - d.px) / dt, vz = (d.z - d.pz) / dt, v = Math.hypot(vx, vz);
        if (v > 20) d.sp = 0; // a teleport (new round, own throw turn)
        else {
          d.sp = lerp(d.sp || 0, v, Math.min(1, dt * 10)); if (v > 0.8) d.moveYaw = Math.atan2(-vx, -vz);
          const k = Math.min(1, dt * 6); d.vx = lerp(d.vx || 0, vx, k); d.vz = lerp(d.vz || 0, vz, k);   // for aiming ahead of runners
        }
      }
      // little dust puffs from the feet of anyone running on the dry ground
      if (alive && d.sp > 4.2 && d.y < 0.12) {
        d.dustT = (d.dustT || 0) - dt;
        if (d.dustT <= 0) { d.dustT = 0.16 + Math.random() * 0.12; this.burst(d.x, 0.1, d.z, 2, 0.6); }
      }
      d.px = d.x; d.pz = d.z;
      // the body turns to face where it runs, except while holding or throwing the ball (then it faces the aim)
      const aiming = B.b[3] === id || (h.throwT !== undefined && h.throwT < 0.6);
      const settingStone = B.ph === 'scramble' && B.pi === id && (d.sp || 0) < 0.6; // kneels facing the stack
      const faceTo = settingStone ? Math.atan2(d.x, d.z) : !aiming && (d.sp || 0) > 1.2 && d.moveYaw !== undefined ? d.moveYaw : d.yaw;
      d.fy = d.fy === undefined ? faceTo : lerpAngle(d.fy, faceTo, Math.min(1, dt * 12));
      h.group.rotation.y = d.fy;
      h.update(dt, { speed: alive ? (d.sp || 0) : 0, mv: d.mv, air: d.y > 0.06, carry: b[P.CARRY] >= 0, bench: !!(b[P.FLAGS] & 8),
        // dancing: an emote, or the winning team celebrating at the end of a round
        dance: alive && (!!(b[P.FLAGS] & 16) || (B.ph === 'roundEnd' && B.lw === b[P.TEAM])),
        place: B.ph === 'scramble' && B.pi === id, placeT: (B.pf || 0) * placeTime(Math.min(6, B.pc)), ball: B.b[3] === id, alive, thr: b[P.THR], pitch: d.pitch });
      if (id === ctx.myId && ctx.fpp && alive) h.group.visible = false;
      if (!peopleReady() && !this.allowFallback && CHARS !== 'kaykit' && CHARS !== 'simple') h.group.visible = false;
      // name tags: not for yourself, and not when someone is right in front of the camera (they would fill the screen)
      h.label.visible = alive && id !== ctx.myId && this.camera.position.distanceToSquared(h.group.position) > 9;
      // 'PASS' bubble over a player who is calling for the ball
      const calling = alive && !!(b[P.FLAGS] & 4);
      let mk = this.markers.get(id);
      if (calling && !mk) { mk = callMarker(); this.scene.add(mk); this.markers.set(id, mk); }
      if (mk) {
        mk.visible = calling && !(id === ctx.myId && ctx.fpp);
        if (mk.visible) mk.position.set(d.x, d.y + 2.05 + Math.sin(ctx.time * 9) * 0.07, d.z);
      }
    }
    for (const [id, c] of this.chars) if (!B.p.some((r) => r[P.ID] === id)) { this.scene.remove(c.h.group); c.h.dispose(); this.chars.delete(id); }

    // ---- camera
    this._camera(dt, ctx, B);

    // ---- ball
    const holder = B.b[3];
    if (holder >= 0 && this.chars.has(holder)) {
      if (holder === ctx.myId && ctx.fpp) {
        this.ball.position.set(0.26, -0.2, -0.55).applyMatrix4(cam.matrixWorld);
      } else {
        const ch = this.chars.get(holder).h;
        ch.group.updateMatrixWorld(true);
        ch.handWorld(this.ball.position);
      }
    } else {
      const a = A.b[3] >= 0 ? B.b : A.b;
      this.ball.position.set(lerp(a[0], B.b[0], t), Math.max(C.BALL_R, lerp(a[1], B.b[1], t)), lerp(a[2], B.b[2], t));
      this.ball.rotation.x += dt * 9; this.ball.rotation.z += dt * 5;
    }
    this.ballMat.emissiveIntensity = B.b[4] ? 0.55 + Math.sin(ctx.time * 20) * 0.25 : 0;
    if (!this._bp) { this._bp = this.ball.position.clone(); this._ballSpeed = 0; }
    this._ballSpeed = dt > 0 ? this._ballSpeed + (this.ball.position.distanceTo(this._bp) / dt - this._ballSpeed) * Math.min(1, dt * 20) : this._ballSpeed;
    this._bp.copy(this.ball.position);

    const meRowEarly = B.p.find((r) => r[P.ID] === ctx.myId);
    // ---- place timer (interpolated so the ring fills smoothly between snapshots)
    const placing = B.ph === 'scramble' && B.pi >= 0 ? B.pi : -1;
    const pf = placing < 0 ? 0 : A.pi === B.pi && A.pf !== undefined ? lerp(A.pf, B.pf, Math.min(1, t)) : B.pf;
    this.placeTrack.visible = this.placeFill.visible = placing >= 0;
    if (placing >= 0) {
      this.placeFill.geometry.setDrawRange(0, 6 * Math.round(pf * this.placeSeg));
      const pr = B.p.find((r) => r[P.ID] === placing);
      const foe = meRowEarly && pr && meRowEarly[P.TEAM] !== pr[P.TEAM];
      this.placeFillMat.color.setHex(foe ? 0xff6a5c : 0x6dff7a);
    }

    // ---- stones
    for (let i = 0; i < 7; i++) {
      const b = B.s[i], a = A.s[i], m = this.stones[i];
      if (b[7] === 2) {
        const d = this.disp.get(b[8]);
        if (b[8] === ctx.myId && ctx.fpp) {
          m.position.set(0, -0.34, -0.72).applyMatrix4(cam.matrixWorld);
          m.quaternion.copy(cam.quaternion);
        } else if (d) {
          const ch = this.chars.get(b[8]), cf = ch ? ch.h.carryF : 0.42, cy = ch ? ch.h.carryY : 1.08;
          const fy = d.fy !== undefined ? d.fy : d.yaw;
          m.position.set(d.x - Math.sin(fy) * cf, d.y + cy, d.z - Math.cos(fy) * cf);
          m.rotation.set(0, fy, 0);
        }
        // being set on the stack: after a moment the stone is lowered from the hands onto its place
        if (b[8] === placing && i === B.pc) {
          const ch = this.chars.get(b[8]);
          if (ch && ch.h.handWorld && !(b[8] === ctx.myId && ctx.fpp)) ch.h.handWorld(m.position); // kneeling: it sits in the hands
          const k = Math.max(0, Math.min(1, (pf - 0.15) / 0.85)), e = k * k * (3 - 2 * k);
          m.position.lerp(this._top.set(0, stackY(i), 0), e);
          m.quaternion.slerp(this._stackQ.setFromEuler(this._eul.set(0, i * 0.9, 0)), e);
        }
      } else if (a[7] === 2 || t >= 1) {
        m.position.set(b[0], b[1], b[2]); m.quaternion.set(b[3], b[4], b[5], b[6]);
      } else {
        m.position.set(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));
        this._q.set(a[3], a[4], a[5], a[6]); this._q2.set(b[3], b[4], b[5], b[6]);
        m.quaternion.slerpQuaternions(this._q, this._q2, Math.min(1, t));
      }
    }

    // ---- markers
    const meRow = B.p.find((r) => r[P.ID] === ctx.myId);
    const iAttack = meRow && meRow[P.TEAM] === B.at;
    const scr = B.ph === 'scramble';
    // the arrow marks the next stone still lying on the ground (the one after, if a team-mate has the needed one)
    let ni = B.pc;
    while (ni < 7 && B.s[ni][7] !== 1) ni++;
    this.arrow.visible = !!(scr && iAttack && ni < 7 && !(meRow && meRow[P.CARRY] === B.pc));
    if (this.arrow.visible) {
      const m = this.stones[ni];
      this.arrow.position.set(m.position.x, m.position.y + 0.75 + Math.sin(ctx.time * 5) * 0.12, m.position.z);
      this.arrow.rotation.y = ctx.time * 2.5;
    }
    const carryingNext = meRow && meRow[P.CARRY] === B.pc && scr;
    this.ringMat.color.setHex(carryingNext ? 0x6dff7a : 0xffe066);
    this.ringMat.opacity = scr && iAttack ? (carryingNext ? 0.75 + Math.sin(ctx.time * 8) * 0.2 : 0.35) : 0;
    const th = B.ph === 'throw' && B.th >= 0 ? this.disp.get(B.th) : null;
    this.turnRing.visible = !!th && !B.fl;
    if (th) { this.turnRing.position.set(th.x, 0.05, th.z); this.turnRing.scale.setScalar(1 + Math.sin(ctx.time * 5) * 0.08); }

    // ---- aim guide
    this.arc.visible = this.land.visible = this.lockRing.visible = this.aimRing.visible = false;
    this.gEdge.visible = this.gCore.visible = this.gShadow.visible = this.gLead.visible = this.ghost.visible = this.ghostRim.visible = this.tRing.visible = false;
    this.aimHit = null;
    if (ctx.aiming && ctx.me) {
      const hp = handPos(ctx.me), v = ctx.aimVel, step = 1 / 60, dampK = Math.pow(1 - C.BALL_DAMP, step);
      const myRow = B.p.find((r) => r[P.ID] === ctx.myId), myTeam = myRow ? myRow[P.TEAM] : -1;
      const stackTop = STONES.reduce((a, s) => a + s.hh * 2, 0), stackR = STONES[0].hw + C.BALL_R;
      const people = [];
      for (const r of B.p) {
        if (r[P.ID] === ctx.myId || !(r[P.FLAGS] & 1) || (r[P.FLAGS] & 8)) continue;
        const d = this.disp.get(r[P.ID]);
        if (d) people.push({ id: r[P.ID], x: d.x, y: d.y, z: d.z, vx: d.vx || 0, vz: d.vz || 0, mate: r[P.TEAM] === myTeam });
      }
      // fly the ball the same way the game does; runners move on as it flies, so the hit matches where they'll be
      let x = hp[0], y = hp[1], z = hp[2], vx = v[0], vy = v[1], vz = v[2], hit = null, hq = null, hx = x, hy = y, hz = z;
      const pts = [x, y, z];
      for (let i = 1; i < 240; i++) {
        vy -= C.GRAV * step; vx *= dampK; vy *= dampK; vz *= dampK;
        x += vx * step; y += vy * step; z += vz * step;
        if (i % 3 === 0) pts.push(x, y, z);
        const tt = i * step;
        if (B.ph === 'throw' && Math.hypot(x, z) < stackR && y < stackTop + C.BALL_R) { hit = 'stack'; break; }
        let ph = null;
        for (const q of people) {
          const qx = q.x + q.vx * tt, qz = q.z + q.vz * tt;
          if (Math.hypot(x - qx, z - qz) < 0.38 && y > q.y && y < q.y + C.PLAYER_H) { ph = q; q.hx = qx; q.hz = qz; break; }
        }
        if (ph) { hit = ph.mate ? 'mate' : 'enemy'; hq = ph; break; }
        if (y < C.BALL_R) { y = C.BALL_R; break; }
      }
      hx = x; hy = y; hz = z; pts.push(x, y, z);
      const col = hit === 'stack' ? 0x5dffb0 : hit === 'enemy' ? 0xff4f45 : hit === 'mate' ? 0x6fb8ff : 0xffffff;
      this._tc.setHex(col);
      // the line: through the air, facing the camera, a little thinner near the hand
      const cam = this.camera.position, n = Math.min(this.gN, pts.length / 3);
      const fill = (mesh, P3, count, width, flat) => {
        const arr = mesh.geometry.attributes.position.array, N = mesh.userData.n;
        for (let i = 0; i < N; i++) {
          const j = Math.min(i, count - 1), j0 = Math.max(0, j - 1), j1 = Math.min(count - 1, j + 1);
          const px = P3[j * 3], py = P3[j * 3 + 1], pz = P3[j * 3 + 2];
          const tx = P3[j1 * 3] - P3[j0 * 3], ty = P3[j1 * 3 + 1] - P3[j0 * 3 + 1], tz = P3[j1 * 3 + 2] - P3[j0 * 3 + 2];
          let sx, sy, sz;
          if (flat) { sx = -tz; sy = 0; sz = tx; }
          else { const cx = cam.x - px, cy = cam.y - py, cz = cam.z - pz; sx = ty * cz - tz * cy; sy = tz * cx - tx * cz; sz = tx * cy - ty * cx; }
          // never thinner than a few pixels, however far away it is
          const far = Math.hypot(cam.x - px, cam.y - py, cam.z - pz) * 0.012;
          const L = Math.hypot(sx, sy, sz) || 1, w = Math.max(width(j / Math.max(1, count - 1)), far * (width(1) / 0.11)) / 2 / L;
          arr.set([px + sx * w, py + sy * w, pz + sz * w, px - sx * w, py - sy * w, pz - sz * w], i * 6);
        }
        mesh.geometry.attributes.position.needsUpdate = true; mesh.visible = count > 1;
      };
      const wCore = (k) => 0.11 * (0.6 + 0.4 * Math.min(1, k * 6)), wEdge = (k) => wCore(k) + 0.07;
      fill(this.gEdge, pts, n, wEdge, false);
      fill(this.gCore, pts, n, wCore, false);
      this.gCore.material.color.lerp(this._tc, Math.min(1, dt * 16));
      // its shadow on the ground, from your feet to under the hit
      const sh = []; for (let i = 0; i < n; i++) sh.push(pts[i * 3], 0.04, pts[i * 3 + 2]);
      fill(this.gShadow, sh, n, () => 0.12, true);
      this.gShadow.material.color.copy(this.gCore.material.color);
      // ghost ball where the ball meets the target, with a rim facing you
      this.ghost.visible = this.ghostRim.visible = true;
      this.ghost.position.set(hx, hy, hz); this.ghostRim.position.set(hx, hy, hz); this.ghostRim.lookAt(cam);
      this.ghost.material.color.lerp(this._tc, Math.min(1, dt * 16)); this.ghostRim.material.color.copy(this.ghost.material.color);
      // a bold ring on what it will hit: round the stack, or under the player where they'll be
      if (hit === 'stack' || hq) {
        this.tRing.visible = true;
        const tx = hit === 'stack' ? 0 : hq.hx, tz = hit === 'stack' ? 0 : hq.hz;
        this.tRing.position.set(tx, 0.05, tz);
        this.tRing.scale.setScalar((hit === 'stack' ? 1.35 : 1) * (1 + Math.sin(ctx.time * 7) * 0.06));
        this.tRing.material.color.copy(this._tc);
        if (hq && Math.hypot(hq.hx - hq.x, hq.hz - hq.z) > 0.5) {   // a runner: from where they are to where they'll be
          fill(this.gLead, [hq.x, 0.05, hq.z, hq.hx, 0.05, hq.hz], 2, () => 0.12, true);
          this.gLead.material.color.copy(this._tc);
        }
      }
      // the reticle (with the strength ring) sits where you aimed
      const want = ctx.aimPt || { x: hx, z: hz };
      this.aimHit = hit;
      const dist = Math.hypot(want.x - hp[0], want.z - hp[2]), sp = (3.4 - 1.2 * (ctx.steady || 0)) * Math.PI / 180;
      const size = Math.max(0.45, dist * Math.tan(sp) * 1.5) * (hit === 'stack' ? 1.25 : 1);
      this.retScale += (size - this.retScale) * Math.min(1, dt * 14);   // eases instead of jumping
      this.aimRing.visible = true;
      this.aimRing.position.set(want.kind === 'stack' ? 0 : hit && hq ? hq.hx : hx, 0.06, want.kind === 'stack' ? 0 : hit && hq ? hq.hz : hz);
      this.aimRing.scale.setScalar(this.retScale);
      this.retTicks.rotation.y = ctx.time * 0.9;
      const pulse = ctx.pulse || 0, perfect = pulse > 0.88;
      this.retPulse.visible = pulse > 0;
      this.retPulse.scale.setScalar(1 + (1 - pulse) * 1.3);
      this.retPulse.material.opacity = 0.35 + 0.6 * pulse;
      this.retCol.setHex(perfect ? 0xffe7a3 : col);
      for (const m of this.retMats) m.color.lerp(this.retCol, Math.min(1, dt * 16));
      this.retGlow.material.opacity = perfect ? 1 : hit ? 0.75 : 0.45;
      this.retDot.scale.setScalar(hit ? 1 + Math.sin(ctx.time * 9) * 0.15 : 1);
    }
    // ---- ball trail
    const flying = this.ball.visible && B.b[3] < 0 && (B.fl || B.ph === 'scramble') && this._ballSpeed > 6;
    if (flying) {
      if (!this.trailPts.length) {
        const row = B.p.find((r) => r[P.ID] === B.b[5]);
        const kc = row && this.kidCol[row[P.CHAR]];
        this._trailCol.copy(kc || new THREE.Color(row ? TEAMS[row[P.TEAM]].color : 0xfff6c8));
        this.trail.material.color.copy(this._trailCol);
      }
      this.trailPts.unshift(this.ball.position.x, this.ball.position.y, this.ball.position.z);
      this.trailPts.length = Math.min(this.trailPts.length, this.trailN * 3);
    } else if (this.trailPts.length) this.trailPts.length = Math.max(0, this.trailPts.length - 6); // the tail fades out
    const tn = this.trailPts.length / 3;
    if (tn > 1) {
      const arr = this.trail.geometry.attributes.position.array, T = this.trailPts, cp = cam.position;
      for (let i = 0; i < this.trailN; i++) {
        const j = Math.min(i, tn - 1), j0 = Math.max(0, j - 1), j1 = Math.min(tn - 1, j + 1);
        const px = T[j * 3], py = T[j * 3 + 1], pz = T[j * 3 + 2];
        const tx = T[j1 * 3] - T[j0 * 3], ty = T[j1 * 3 + 1] - T[j0 * 3 + 1], tz = T[j1 * 3 + 2] - T[j0 * 3 + 2];
        const cx = cp.x - px, cy = cp.y - py, cz = cp.z - pz;
        const sx = ty * cz - tz * cy, sy = tz * cx - tx * cz, sz = tx * cy - ty * cx;
        const L = Math.hypot(sx, sy, sz) || 1, w = C.BALL_R * 2.6 * Math.pow(1 - j / this.trailN, 0.8) / L;
        arr.set([px + sx * w, py + sy * w, pz + sz * w, px - sx * w, py - sy * w, pz - sz * w], i * 6);
      }
      this.trail.geometry.attributes.position.needsUpdate = true;
    }
    this.trail.visible = tn > 1;
    // in flight the ball is drawn full size with a glow in the thrower's colour
    this.ball.scale.setScalar(flying ? 1.15 : 0.8);
    this.ballHalo.visible = flying;
    if (flying) { this.ballHalo.position.copy(this.ball.position); this.ballHalo.material.color.copy(this._trailCol).lerp(this._white || (this._white = new THREE.Color(1, 1, 1)), 0.35); }

    // ---- particles
    const pp = this.pPos, pv = this.pVel;
    for (let i = 0; i < this.pN; i++) {
      if (this.pLife[i] <= 0) continue;
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) { pp[i * 3 + 1] = -50; continue; }
      pv[i * 3 + 1] -= 3.5 * dt;
      pp[i * 3] += pv[i * 3] * dt; pp[i * 3 + 1] = Math.max(0.05, pp[i * 3 + 1] + pv[i * 3 + 1] * dt); pp[i * 3 + 2] += pv[i * 3 + 2] * dt;
      pv[i * 3] *= 0.96; pv[i * 3 + 2] *= 0.96;
    }
    this.particles.geometry.attributes.position.needsUpdate = true;
    const sp = this.sPos, sv = this.sVel;
    for (let i = 0; i < this.sN; i++) {
      if (this.sLife[i] <= 0) continue;
      this.sLife[i] -= dt;
      if (this.sLife[i] <= 0) { sp[i * 3 + 1] = -50; continue; }
      sv[i * 3 + 1] -= 9 * dt;
      sp[i * 3] += sv[i * 3] * dt; sp[i * 3 + 1] = Math.max(0.03, sp[i * 3 + 1] + sv[i * 3 + 1] * dt); sp[i * 3 + 2] += sv[i * 3 + 2] * dt;
    }
    this.sparks.geometry.attributes.position.needsUpdate = true;
    for (const r of this.rings) {
      if (r.t >= r.dur) { r.m.visible = false; continue; }
      r.t += dt;
      const k = Math.min(1, r.t / r.dur);
      r.m.scale.setScalar(0.2 + r.size * (1 - (1 - k) * (1 - k)));
      r.m.material.opacity = 0.8 * (1 - k);
    }
  }

  _camera(dt, ctx, B) {
    const cam = this.camera;
    let tgt = ctx.me, fpp = ctx.fpp;
    const myRow = B.p.find((r) => r[P.ID] === ctx.myId);
    const dead = !myRow || !(myRow[P.FLAGS] & 1);
    if (dead || !ctx.me) {
      // spectate a living team-mate (or anyone alive)
      const pick = B.p.find((r) => (r[P.FLAGS] & 1) && myRow && r[P.TEAM] === myRow[P.TEAM]) || B.p.find((r) => r[P.FLAGS] & 1) || B.p[0];
      const d = pick && this.disp.get(pick[P.ID]);
      tgt = d ? { x: d.x, y: d.y, z: d.z, yaw: ctx.me ? ctx.me.yaw : d.yaw, pitch: ctx.me ? ctx.me.pitch : -0.2 } : { x: 0, y: 0, z: 8, yaw: 0, pitch: -0.2 };
      fpp = false;
    }
    const sy = Math.sin(tgt.yaw), cy = Math.cos(tgt.yaw), cp = Math.cos(tgt.pitch), sp = Math.sin(tgt.pitch);
    if (fpp) {
      cam.position.set(tgt.x - sy * 0.1, tgt.y + 1.3, tgt.z - cy * 0.1);
    } else {
      const dist = dead ? 5 : 3.5;
      const px = tgt.x, py = tgt.y + 1.32, pz = tgt.z;
      cam.position.set(px + sy * cp * dist + cy * 0.6, Math.max(0.35, py - sp * dist + 0.3), pz + cy * cp * dist - sy * 0.6);
    }
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const s = this.shake * this.shakeAmp;
      cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s;
    }
    cam.rotation.set(tgt.pitch, tgt.yaw, 0, 'YXZ');
    const fov = fpp ? 72 : 62;
    if (Math.abs(cam.fov - fov) > 0.1) { cam.fov = lerp(cam.fov, fov, Math.min(1, dt * 8)); cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
  }
}
