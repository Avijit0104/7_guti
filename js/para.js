// The para (neighbourhood) round the field at golden hour: painted pucca houses with a rok (raised porch) where
// kids stand and watch, a big banyan tree with a cement platform round its trunk, a pond with brick ghat steps,
// a low brick boundary wall with cycles leaning on it, a tea stall, electric poles with sagging wires.
// Most of it is built from simple shapes merged into a few meshes with vertex colours, so it costs a handful of
// draw calls even on a weak phone. The kids watching cheer when the stack falls or someone is out.
import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { Kid } from './kid.js';

// Collects shapes with a colour each and merges them into one mesh.
class Batch {
  constructor() { this.parts = []; this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._c = new THREE.Color(); }
  add(geo, x, y, z, color, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, shade = 0 } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    this._q.setFromEuler(this._e.set(rx, ry, rz, 'YXZ'));
    g.applyMatrix4(this._m.compose(new THREE.Vector3(x, y, z), this._q, new THREE.Vector3(sx, sy, sz)));
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    this._c.setHex(color);
    if (shade) this._c.offsetHSL(0, 0, shade);
    for (let i = 0; i < n; i++) { col[i * 3] = this._c.r; col[i * 3 + 1] = this._c.g; col[i * 3 + 2] = this._c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    return this;
  }
  mesh(cast = true, flat = false) {
    if (!this.parts.length) return null;
    const m = new THREE.Mesh(mergeGeometries(this.parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: flat }));
    m.castShadow = cast; m.receiveShadow = true;
    for (const p of this.parts) p.dispose();
    return m;
  }
}

const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10), CYL6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
const WHEEL = new THREE.TorusGeometry(0.33, 0.025, 5, 18);

// A painted pucca house: walls, parapet on the flat roof, green shuttered windows under a sunshade, a door,
// a black water tank, and in front a rok: a raised porch with steps, two pillars and a slab roof.
function house(b, x, z, ry, w, d, floors, wall, rok) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];   // local (lx across the front, lz out of it)
  const at = (geo, lx, y, lz, color, o = {}) => { const [wx, wz] = P(lx, lz); b.add(geo, wx, y, wz, color, { ...o, ry: ry + (o.ry || 0) }); };
  const H = floors * 3;
  at(BOX, 0, H / 2, 0, wall, { sx: w, sy: H, sz: d });
  at(BOX, 0, 0.15, 0, 0x8c7a66, { sx: w + 0.1, sy: 0.3, sz: d + 0.1 });                 // plinth
  for (const [lx, lz, sx, sz] of [[0, d / 2, w, 0.15], [0, -d / 2, w, 0.15], [w / 2, 0, 0.15, d], [-w / 2, 0, 0.15, d]])
    at(BOX, lx, H + 0.4, lz, wall, { sx, sy: 0.8, sz, shade: -0.05 });                   // parapet
  at(CYL, w * 0.25, H + 0.75, -d * 0.2, 0x2a2a2a, { sx: 1.2, sy: 1.5, sz: 1.2 });          // water tank
  const shutter = 0x2f7a4c, frame = 0xf4efe2;
  for (let f = 0; f < floors; f++) {
    const y = f * 3 + 1.6, nWin = Math.max(1, Math.floor(w / 2.6));
    for (let i = 0; i < nWin; i++) {
      const lx = -w / 2 + (i + 0.5) * (w / nWin);
      if (f === 0 && i === Math.floor(nWin / 2)) continue;                                   // the door goes here
      at(BOX, lx, y, d / 2 + 0.03, frame, { sx: 1.05, sy: 1.35, sz: 0.06 });
      at(BOX, lx, y, d / 2 + 0.06, shutter, { sx: 0.85, sy: 1.15, sz: 0.06 });
      at(BOX, lx, y + 0.85, d / 2 + 0.25, wall, { sx: 1.3, sy: 0.08, sz: 0.5, shade: -0.08 }); // sunshade
    }
    if (f > 0) at(BOX, 0, f * 3, d / 2 + 0.06, wall, { sx: w, sy: 0.12, sz: 0.12, shade: -0.1 }); // floor band
  }
  const di = Math.floor(Math.max(1, Math.floor(w / 2.6)) / 2), dlx = -w / 2 + (di + 0.5) * (w / Math.max(1, Math.floor(w / 2.6)));
  at(BOX, dlx, 1.25, d / 2 + 0.04, 0x6b3f24, { sx: 1.1, sy: 2.2, sz: 0.08 });            // door
  if (rok) {
    const rw = Math.min(w - 0.6, 5.2), rd = 2.2, rh = 0.75;
    at(BOX, dlx * 0.3, rh / 2, d / 2 + rd / 2, 0xbdb3a3, { sx: rw, sy: rh, sz: rd });       // the rok
    at(BOX, dlx * 0.3, rh + 0.03, d / 2 + rd / 2, 0xd9d1c2, { sx: rw + 0.1, sy: 0.06, sz: rd + 0.1 });
    for (let k = 0; k < 2; k++) at(BOX, dlx * 0.3, rh * (0.25 + k * 0.33), d / 2 + rd + 0.3 - k * 0.3, 0xbdb3a3, { sx: 1.6, sy: rh * (0.5 + k * 0.33), sz: 0.6 });
    for (const sx of [-1, 1]) at(CYL6, dlx * 0.3 + sx * (rw / 2 - 0.25), rh + 1.2, d / 2 + rd - 0.25, 0xeeeadf, { sx: 0.22, sy: 2.4, sz: 0.22 });
    at(BOX, dlx * 0.3, rh + 2.45, d / 2 + rd / 2, wall, { sx: rw + 0.4, sy: 0.14, sz: rd + 0.3, shade: -0.06 });
    const [px, pz] = P(dlx * 0.3, d / 2 + rd / 2);
    return { x: px, z: pz, y: rh + 0.06, w: rw - 0.8, ry, face: ry + Math.PI }; // a figure at yaw 0 faces -z
  }
  return null;
}

// a thatched mud hut, for the edge of the para
function hut(b, x, z, ry, w, d) {
  b.add(BOX, x, 1.2, z, 0xb98a5c, { sx: w, sy: 2.4, sz: d, ry });
  b.add(new THREE.ConeGeometry(1, 1, 4), x, 3.25, z, 0xc9a44e, { sx: w * 0.86, sy: 1.9, sz: d * 0.86, ry: ry + Math.PI / 4 });
  const c = Math.cos(ry), s = Math.sin(ry);
  b.add(BOX, x + s * (d / 2 + 0.02), 0.86, z + c * (d / 2 + 0.02), 0x3a2a1c, { sx: 0.9, sy: 1.7, sz: 0.04, ry });
}

// a bicycle leaning on a wall: two wheels, the frame, handlebar and seat
function cycle(b, x, z, ry, color) {
  const c = Math.cos(ry), s = Math.sin(ry), lean = 0.22;
  const at = (geo, lx, y, color, o = {}) => b.add(geo, x + lx * c + y * Math.sin(lean) * s, y * Math.cos(lean), z - lx * s + y * Math.sin(lean) * c, color, { ...o, ry: ry + (o.ry || 0), rx: lean + (o.rx || 0) });
  at(WHEEL, -0.55, 0.35, 0x1b1b1b); at(WHEEL, 0.55, 0.35, 0x1b1b1b);           // wheels stand in the frame's plane
  at(CYL6, 0, 0.62, color, { sx: 0.05, sy: 0.95, sz: 0.05, rz: Math.PI / 2 });              // top tube
  at(CYL6, -0.25, 0.5, color, { sx: 0.05, sy: 0.75, sz: 0.05, rz: -0.6 });                  // down tube
  at(CYL6, 0.45, 0.62, color, { sx: 0.05, sy: 0.6, sz: 0.05, rz: 0.3 });                    // fork
  at(BOX, -0.35, 0.82, 0x222222, { sx: 0.26, sy: 0.06, sz: 0.12 });                         // seat
  at(CYL6, 0.52, 0.95, 0x9a9a9a, { sx: 0.035, sy: 0.6, sz: 0.035, rx: Math.PI / 2 });        // handlebar
}

// One banyan: a fat trunk with buttress roots, wide spreading branches, roots hanging down from them to the
// ground, a broad canopy, and a round cement platform (bedi) round the trunk where people sit.
function banyan(scene, b, x, z, r, low, lumpyGeo) {
  b.add(CYL, x, 0.3, z, 0xd8d0c0, { sx: 6.2, sy: 0.6, sz: 6.2 });                          // the bedi
  b.add(CYL, x, 0.62, z, 0xc9bfac, { sx: 6.4, sy: 0.06, sz: 6.4 });
  b.add(new THREE.CylinderGeometry(0.75, 1.25, 1, 9), x, 2.6, z, 0x6e5a48, { sy: 5.2 });
  for (let k = 0; k < 5; k++) { // buttress roots and big branches
    const a = k * 1.26 + r() * 0.4;
    b.add(new THREE.ConeGeometry(0.45, 1, 6), x + Math.cos(a) * 1.0, 0.9, z + Math.sin(a) * 1.0, 0x66523f, { sy: 1.8, rz: Math.cos(a) * 0.5, rx: -Math.sin(a) * 0.5 });
    const L = 5 + r() * 2;
    b.add(new THREE.CylinderGeometry(0.22, 0.45, 1, 6), x + Math.cos(a) * L * 0.45, 5.4 + r(), z + Math.sin(a) * L * 0.45, 0x6e5a48, { sy: L, rz: -Math.cos(a) * 1.15, rx: Math.sin(a) * 1.15 }); // slanting up and out
  }
  const roots = low ? 14 : 30;
  for (let i = 0; i < roots; i++) { // hanging aerial roots
    const a = r() * 6.28, d = 3 + r() * 5.5, h = 4.6 + r() * 2;
    const toGround = r() < 0.4;
    const len = toGround ? h : 1.5 + r() * 2.5;
    b.add(CYL6, x + Math.cos(a) * d, h - len / 2, z + Math.sin(a) * d, toGround ? 0x705c48 : 0x8a7457, { sx: toGround ? 0.14 : 0.05, sy: len, sz: toGround ? 0.14 : 0.05 });
  }
  const crown = new THREE.InstancedMesh(lumpyGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), 9);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.28 + r() * 0.5, d = i === 0 ? 0 : 4.5 + r() * 2.5, s = i === 0 ? 5 : 3.3 + r() * 1.2;
    m.compose(new THREE.Vector3(x + Math.cos(a) * d, 7.4 + r() * 1.2 + (i === 0 ? 1 : 0), z + Math.sin(a) * d), q.setFromEuler(new THREE.Euler(0, r() * 6, 0)), new THREE.Vector3(s, s * 0.55, s));
    crown.setMatrixAt(i, m);
    crown.setColorAt(i, col.setHSL(0.25 + r() * 0.04, 0.42 + r() * 0.1, 0.24 + r() * 0.07));
  }
  crown.castShadow = true;
  scene.add(crown);
}

// electric poles along a lane, with wires sagging between them
function poles(scene, b, pts) {
  const wires = [];
  pts.forEach(([x, z]) => {
    b.add(CYL6, x, 3.5, z, 0x8f8a80, { sx: 0.2, sy: 7, sz: 0.22 });
    b.add(BOX, x, 6.6, z, 0x5a5048, { sx: 1.4, sy: 0.1, sz: 0.1 });
  });
  for (let i = 1; i < pts.length; i++) for (const off of [-0.6, 0.6]) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    for (let k = 0; k < 10; k++) {
      const t0 = k / 10, t1 = (k + 1) / 10, sag = (t) => 6.55 - Math.sin(Math.PI * t) * 0.7;
      wires.push(ax + (bx - ax) * t0 + off, sag(t0), az + (bz - az) * t0, ax + (bx - ax) * t1 + off, sag(t1), az + (bz - az) * t1);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x2a2622 })));
}

function signTex(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#f6d34a'; g.fillRect(0, 0, 256, 96); g.strokeStyle = '#b5382b'; g.lineWidth = 8; g.strokeRect(4, 4, 248, 88);
  g.fillStyle = '#b5382b'; g.font = 'bold 54px "Noto Sans Bengali", "Hind Siliguri", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// The kids who watch: plain little figures (no names) standing on a rok or on the banyan's platform.
// They sway while they watch and jump and wave when something big happens.
class Crowd {
  constructor(scene, spots) {
    this.kids = spots.map((p, i) => {
      const k = new Kid({ id: 3 + i * 5, shirt: [0xe2483d, 0x2d6fd0, 0xf0b429, 0x3aa35a, 0xff7a3d, 0x8a5bd6][i % 6] });
      if (k.label) k.label.visible = false;
      if (k.glow) k.glow.visible = false;
      // light on the phone: no shadow, and skipped when off screen (they stand still at the edge of the scene)
      k.mesh.castShadow = false; k.mesh.frustumCulled = true;
      k.mesh.geometry.computeBoundingSphere(); k.mesh.geometry.boundingSphere.radius *= 1.6;
      k.group.position.set(p.x, p.y, p.z); k.group.rotation.y = p.face;
      k.baseY = p.y; k.ph = i * 1.7; k.cheer = 0;
      k.group.visible = false; // hidden until the new kids load (useKids)
      scene.add(k.group);
      return k;
    });
    this.waiting = true;
  }
  cheer(strength = 1) { for (const k of this.kids) k.cheer = Math.max(k.cheer, strength * (0.8 + Math.random() * 0.6)); }
  set visible(v) { this._vis = v; for (const k of this.kids) k.group.visible = v && !this.waiting; }
  // Until the new kids have loaded nobody watches; then they take the old figures' places.
  // Make: the kid class (KidPerson); count: how many kids there are to pick from.
  useKids(Make, count) {
    this.waiting = false;
    this.kids = this.kids.map((old, i) => {
      const k = new Make({ id: 40 + i, outfit: (i * 5 + 3) % count, shirt: [0xe2483d, 0x2d6fd0, 0xf0b429, 0x3aa35a, 0xff7a3d, 0x8a5bd6][i % 6] });
      k.label.visible = false; k.glow.visible = false;
      if (k.mesh) k.mesh.castShadow = false;
      k.group.position.copy(old.group.position); k.group.rotation.copy(old.group.rotation);
      k.baseY = old.baseY; k.ph = old.ph; k.cheer = 0;
      k.group.visible = this._vis !== false;
      old.group.parent.add(k.group); old.group.parent.remove(old.group); old.dispose && old.dispose();
      for (let f = 0; f < 2; f++) k.update(1 / 30, { alive: true, mv: 0, thr: 0, air: false, pitch: -0.15 });
      return k;
    });
  }
  // the new kids could not load: show the old figures after all
  showOld() { this.waiting = false; this.visible = this._vis !== false; }
  update(dt) {
    // while nobody is cheering they only sway, so their pose is refreshed a few times a second, not every frame
    this.acc = (this.acc || 0) + dt;
    const busy = this.kids.some((k) => k.cheer > 0);
    if (!busy && this.acc < 0.2) return;
    dt = this.acc; this.acc = 0;
    for (const k of this.kids) {
      if (!k.group.visible) continue;
      k.ph += dt;
      const c = k.cheer = Math.max(0, k.cheer - dt * 0.6);
      const hop = c > 0 ? Math.abs(Math.sin(k.ph * 9)) * 0.28 * Math.min(1, c) : 0;
      k.group.position.y = k.baseY + hop;
      k.update(dt, { alive: true, mv: 0, thr: 0, air: c > 0.15 && hop > 0.05, pitch: -0.15 });
      k.group.rotation.z = c > 0 ? 0 : Math.sin(k.ph * 1.3) * 0.03;
    }
  }
}

// fx, fz: where the field's edge is. r: the seeded random. lumpyGeo: a bumpy ball for the banyan's crown.
export function buildPara(scene, quality, fx, fz, r, lumpyGeo) {
  const low = quality.low;
  const walls = new Batch(), props = new Batch(), houses = new Batch();

  // a low brick boundary wall along both ends of the field, with gaps to walk through
  const brick = 0xa8553a, capC = 0xcfc4b2;
  for (const zs of [-1, 1]) {
    const z = zs * (fz + 2.8);
    for (let x = -fx; x < fx; x += 7.2) {
      if (Math.abs(x + 3.6) < 5 && zs > 0) continue;                       // the gap behind the throwers
      if (r() < 0.12) continue;                                             // a few broken sections
      walls.add(BOX, x + 3.6, 0.5, z, brick, { sx: 7, sy: 1, sz: 0.35, shade: (r() - 0.5) * 0.06 });
      walls.add(BOX, x + 3.6, 1.04, z, capC, { sx: 7.1, sy: 0.08, sz: 0.45 });
    }
  }
  // cycles leaning on the front wall (behind the throwers), facing the field
  const cyc = [0x1f5fa8, 0x2b2b2b, 0xb3261e, 0x2f7a4c, 0x1b1b1b];
  const nCyc = low ? 3 : 5;
  for (let i = 0; i < nCyc; i++) cycle(props, -16 + i * 7.5 + r() * 2, fz + 2.45, 0, cyc[i]);

  // houses: a row behind the far end (seen past the stack when you throw), more behind the throwers and at the sides
  const paint = [0xf2d98b, 0x9cc9de, 0xeeeadf, 0xb5dcb6, 0xe8c3a5, 0xf0e0b0, 0xc9d8e8];
  const spots = [];
  const backZ = -(fz + 12), rowN = low ? 5 : 8;
  for (let i = 0; i < rowN; i++) {
    const x = -fx * 0.9 + (i + 0.5) * (fx * 1.8 / rowN) + (r() - 0.5) * 3;
    if (Math.abs(x + fx * 0.55) < 9) continue;                              // room for the banyan
    const rok = Math.abs(x - 7) < fx * 1.8 / rowN * 0.6 || (!low && i === rowN - 2);
    const s = house(houses, x, backZ + (r() - 0.5) * 2, 0, 7 + r() * 2.5, 6.5, r() < 0.55 ? 2 : 1, paint[i % paint.length], rok);
    if (s) spots.push(s);
  }
  const frontZ = fz + 13;
  for (let i = 0; i < (low ? 3 : 6); i++) {
    const x = -fx * 0.8 + (i + 0.5) * (fx * 1.6 / (low ? 3 : 6));
    house(houses, x, frontZ + (r() - 0.5) * 2, Math.PI, 7 + r() * 2, 6, r() < 0.5 ? 2 : 1, paint[(i + 3) % paint.length], false);
  }
  hut(houses, -(fx + 9), fz * 0.35, Math.PI / 2, 5, 3.8); hut(houses, -(fx + 10), -fz * 0.1, Math.PI / 2 + 0.2, 4.4, 3.5);
  if (!low) hut(houses, fx + 10, fz * 0.55, -Math.PI / 2, 4.8, 3.6);

  // the banyan at the far left corner, kids on its platform
  const bx = -fx * 0.55, bz = -(fz + 7.5);
  banyan(scene, props, bx, bz, r, low, lumpyGeo);
  spots.push({ x: bx + 2.2, z: bz + 2.0, y: 0.63, w: 0, ry: 0, face: Math.atan2(-0.3, -1) }); // facing the field

  // the pond on the right with brick ghat steps going down into it from the field side
  const px = fx + 15, pz = -fz * 0.15;
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 36), new THREE.MeshPhongMaterial({ color: 0x3f7f8f, shininess: 120, specular: 0xffe0b0, transparent: true, opacity: 0.95 }));
  pond.rotation.x = -Math.PI / 2; pond.scale.set(9, 13, 1); pond.position.set(px, 0.03, pz);
  scene.add(pond);
  const bank = new THREE.Mesh(new THREE.RingGeometry(1, 1.14, 36), new THREE.MeshLambertMaterial({ color: 0x7d6a4c }));
  bank.rotation.x = -Math.PI / 2; bank.scale.set(9, 13, 1); bank.position.set(px, 0.025, pz); bank.receiveShadow = true;
  scene.add(bank);
  for (let k = 0; k < 5; k++) props.add(BOX, px - 9.4 + k * 0.55, 0.32 - k * 0.07, pz, 0xb5674a, { sx: 0.6, sy: 0.18, sz: 4.2, shade: (k % 2) * -0.04 });
  for (const s of [-1, 1]) props.add(BOX, px - 8.3, 0.45, pz + s * 2.25, 0xa8553a, { sx: 3.2, sy: 0.9, sz: 0.35 });
  const pads = new THREE.InstancedMesh(new THREE.CircleGeometry(0.45, 8), new THREE.MeshLambertMaterial({ color: 0x4f8a3a, side: THREE.DoubleSide }), low ? 10 : 22);
  { const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    for (let i = 0; i < pads.count; i++) { const a = r() * 6.28, d = 0.35 + r() * 0.55; m.compose(new THREE.Vector3(px + 2 + Math.cos(a) * d * 6, 0.045, pz + Math.sin(a) * d * 10), q, new THREE.Vector3(1, 1, 1).multiplyScalar(0.7 + r() * 0.6)); pads.setMatrixAt(i, m); } }
  scene.add(pads);

  // a tea stall at the left side with a bench in front and a yellow sign
  const tx = -(fx + 6), tz = fz * 0.15;
  props.add(BOX, tx - 1.0, 1.1, tz, 0x7a5a3a, { sx: 2.2, sy: 2.2, sz: 3 });
  props.add(BOX, tx + 0.25, 0.55, tz, 0x8c6a46, { sx: 0.6, sy: 1.1, sz: 2.8 });                    // counter
  props.add(BOX, tx - 0.1, 2.55, tz, 0x9aa3a8, { sx: 3.6, sy: 0.06, sz: 3.6, rz: -0.18 });          // tin roof
  props.add(BOX, tx + 1.6, 0.4, tz, 0x6b4a2c, { sx: 0.5, sy: 0.08, sz: 2.4 });                     // bench
  for (const s of [-1, 1]) props.add(BOX, tx + 1.6, 0.2, tz + s * 1.0, 0x6b4a2c, { sx: 0.4, sy: 0.4, sz: 0.08 });
  props.add(CYL, tx + 0.25, 1.25, tz + 0.7, 0x9a9a9a, { sx: 0.3, sy: 0.3, sz: 0.3 });               // kettle
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.68), new THREE.MeshLambertMaterial({ map: signTex('চা') }));
  sign.position.set(tx + 0.75, 2.2, tz); sign.rotation.y = Math.PI / 2; scene.add(sign);

  // electric poles along the lane behind the far wall
  const pl = [];
  for (let x = -fx; x <= fx + 0.1; x += 15) pl.push([x, -(fz + 5)]);
  poles(scene, props, pl);

  for (const m of [walls.mesh(), props.mesh(), houses.mesh(true)]) if (m) scene.add(m);

  // the kids watching: up to three on each rok, one on the banyan platform
  const watch = [];
  for (const s of spots) {
    const n = s.w > 0 ? (low ? 2 : 3) : 1;
    for (let i = 0; i < n; i++) {
      const off = n > 1 ? (i / (n - 1) - 0.5) * s.w : 0;
      watch.push({ x: s.x + Math.cos(s.ry) * off, z: s.z - Math.sin(s.ry) * off, y: s.y, face: s.face + (Math.random() - 0.5) * 0.4 });
    }
  }
  return new Crowd(scene, watch.slice(0, low ? 4 : 7));
}
