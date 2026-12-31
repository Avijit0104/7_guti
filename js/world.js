// The scenery: sky, ground, playing field markings, village huts, trees, fence, lights.
// Everything is generated in code, so there are no image or model files to load.
import * as THREE from '../vendor/three.module.min.js';
import { C, OBSTACLES } from './config.js';

function rng(seed) { // small deterministic random so the village looks the same for everyone
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// a ball with a bumpy surface (tree crowns, bushes, hills)
function lumpy(detail, seed) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, r = rng(seed), seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = p.getX(i).toFixed(3) + ',' + p.getY(i).toFixed(3) + ',' + p.getZ(i).toFixed(3);
    if (!seen.has(key)) seen.set(key, 0.86 + r() * 0.24);
    const f = seen.get(key); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f);
  }
  g.computeVertexNormals();
  return g;
}
function mergeTwo(a, b) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const A = a.attributes[name], B = b.attributes[name], arr = new Float32Array(A.array.length + B.array.length);
    arr.set(A.array); arr.set(B.array, A.array.length); g.setAttribute(name, new THREE.BufferAttribute(arr, A.itemSize));
  }
  const n = a.attributes.position.count, ia = a.index.array, ib = b.index.array, idx = new Uint16Array(ia.length + ib.length);
  idx.set(ia); for (let i = 0; i < ib.length; i++) idx[ia.length + i] = ib[i] + n;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
}

function grassTexture() {
  const r = rng(7);
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#5c9a3a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { // soft clumps of lighter and darker grass
      const x = r() * w, y = r() * h, rad = 30 + r() * 90, light = r() < 0.5;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, light ? 'rgba(150,190,80,0.35)' : 'rgba(40,96,36,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { g.save(); g.translate(ox, oy); g.fillRect(x - rad, y - rad, rad * 2, rad * 2); g.restore(); }
    }
    for (let i = 0; i < 14000; i++) { // blades
      const v = r(), x = r() * w, y = r() * h, l = 3 + r() * 6;
      g.strokeStyle = v < 0.35 ? 'rgba(46,104,36,0.55)' : v < 0.75 ? 'rgba(120,176,66,0.5)' : v < 0.95 ? 'rgba(168,196,92,0.45)' : 'rgba(150,130,70,0.4)';
      g.lineWidth = 1 + r();
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - l); g.stroke();
    }
  }, 48);
}

// a tuft of grass: a few blades on a transparent background, used on crossed planes round the field
function tuftTexture() {
  const r = rng(31);
  return canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 38; i++) {
      const x = 20 + r() * 88, top = 18 + r() * 60, bend = (r() - 0.5) * 30;
      const gr = g.createLinearGradient(0, h, 0, top);
      gr.addColorStop(0, '#2f6a26'); gr.addColorStop(1, r() < 0.3 ? '#b6c869' : '#7fb54a');
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(x - 3, h); g.quadraticCurveTo(x + bend * 0.4, (h + top) / 2, x + bend, top); g.quadraticCurveTo(x + bend * 0.4 + 2, (h + top) / 2, x + 3, h); g.fill();
    }
  });
}

function cloudTexture() {
  const r = rng(5);
  return canvasTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 22; i++) {
      const x = 40 + r() * 176, y = 50 + r() * 40 - Math.abs(x - 128) * 0.12, rad = 18 + r() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.6, 'rgba(255,252,246,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  });
}

function fieldTexture(W, H) {
  const ppm = 15, w = Math.round(W * ppm), h = Math.round(H * ppm); // 15 px per metre keeps the big field texture phone-friendly
  const r = rng(11);
  return canvasTex(w, h, (g) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#b8895a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { // big soft patches: packed earth and loose dust
      const x = r() * w, y = r() * h, rad = 30 + r() * 120;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, r() < 0.5 ? 'rgba(150,104,62,0.28)' : 'rgba(214,176,122,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 18000; i++) {
      const v = r();
      g.fillStyle = v < 0.5 ? 'rgba(130,92,56,0.35)' : v < 0.85 ? 'rgba(206,170,120,0.35)' : 'rgba(96,120,60,0.3)';
      const s = 1 + r() * 2.5;
      g.fillRect(r() * w, r() * h, s, s);
    }
    for (let i = 0; i < 700; i++) { // little pebbles with a shadow
      const x = r() * w, y = r() * h, s = 1.2 + r() * 2.2;
      g.fillStyle = 'rgba(70,50,30,0.35)'; g.beginPath(); g.ellipse(x + 0.8, y + 0.8, s, s * 0.7, 0, 0, 7); g.fill();
      g.fillStyle = `rgba(${170 + r() * 50 | 0},${150 + r() * 40 | 0},${120 + r() * 40 | 0},0.9)`; g.beginPath(); g.ellipse(x, y, s, s * 0.7, r() * 3, 0, 7); g.fill();
    }
    for (let i = 0; i < 60; i++) { // worn patches
      g.fillStyle = `rgba(${150 + r() * 40 | 0},${115 + r() * 30 | 0},${75 + r() * 20 | 0},0.18)`;
      g.beginPath(); g.ellipse(r() * w, r() * h, 20 + r() * 70, 14 + r() * 40, r() * 3, 0, 7); g.fill();
    }
    // chalk lines
    const X = (x) => (x + W / 2) * ppm, Z = (z) => (z + H / 2) * ppm;
    g.strokeStyle = 'rgba(255,252,240,0.85)'; g.lineWidth = 4; g.lineCap = 'round';
    g.strokeRect(X(-C.FIELD_X), Z(-C.FIELD_Z), C.FIELD_X * 2 * ppm, C.FIELD_Z * 2 * ppm);
    // throw line (attackers) and defence line (defenders) run the full width: nobody crosses them until the stack is hit
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(X(-C.FIELD_X), Z(C.THROW_Z)); g.lineTo(X(C.FIELD_X), Z(C.THROW_Z)); g.stroke();
    g.beginPath(); g.moveTo(X(-C.FIELD_X), Z(-C.DEF_LINE)); g.lineTo(X(C.FIELD_X), Z(-C.DEF_LINE)); g.stroke();
    g.lineWidth = 4;
    g.lineWidth = 3; g.setLineDash([10, 9]);
    g.beginPath(); g.arc(X(0), Z(0), C.BASE_R * ppm, 0, 7); g.stroke();
    g.setLineDash([]);
    // soft edge so the dirt blends into the grass
    g.globalCompositeOperation = 'destination-in';
    const m = 46;
    let gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(m / h, '#000'); gr.addColorStop(1 - m / h, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(m / w, '#000'); gr.addColorStop(1 - m / w, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

function sky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x2a6fc9) }, mid: { value: new THREE.Color(0x8cc4ee) },
      hor: { value: new THREE.Color(0xfbe2b6) }, sun: { value: new THREE.Vector3(-0.62, 0.46, 0.38).normalize() },
    },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sun;
      void main(){ float h = max(d.y, 0.0);
        vec3 c = mix(hor, mid, smoothstep(0.0, 0.22, h)); c = mix(c, top, smoothstep(0.18, 0.75, h));
        float s = max(dot(normalize(d), sun), 0.0);
        c += vec3(1.0,0.86,0.58) * (pow(s, 700.0) * 2.4 + pow(s, 18.0) * 0.32 + pow(s, 4.0) * 0.08);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 12), mat);
  m.frustumCulled = false;
  return m;
}

export function buildWorld(scene, quality) {
  const r = rng(2024);
  scene.background = new THREE.Color(0xfbe2b6);
  scene.fog = new THREE.Fog(0xf1dfbd, 70, 360);
  scene.add(sky());

  // lights
  // late afternoon: a warm, low sun with long soft shadows, and cool blue light from the sky
  const hemi = new THREE.HemisphereLight(0xc4ddff, 0x7a6644, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe4bc, 2.55);
  sun.position.set(-30, 26, 19);
  const fill = new THREE.DirectionalLight(0xbcd4ff, 0.35); // a soft back light, so faces in shadow are not flat
  fill.position.set(24, 14, -20);
  scene.add(fill);
  sun.castShadow = quality.shadows;
  sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
  const sc = sun.shadow.camera;
  sc.near = 1;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  scene.add(sun);

  // ground
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
  const set = (im, i, x, y, z, rx, ry, rz, sx, sy, sz) => {
    Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')); M.compose(P.set(x, y, z), Q, S.set(sx, sy, sz)); im.setMatrixAt(i, M);
  };
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshLambertMaterial({ map: grassTexture() }));
  grass.material.map.repeat.set(110, 110);
  grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true;
  scene.add(grass);

  // far hills and clouds
  const hillMat = new THREE.MeshLambertMaterial({ color: 0x6b9a5e });
  const hills = new THREE.InstancedMesh(lumpy(2, 3), hillMat, 16);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + r() * 0.2, d = 190 + r() * 60;
    set(hills, i, Math.cos(a) * d, -6, Math.sin(a) * d, 0, r() * 6, 0, 50 + r() * 45, 16 + r() * 22, 40 + r() * 30);
  }
  scene.add(hills);
  const cloudMat = new THREE.SpriteMaterial({ map: cloudTexture(), transparent: true, opacity: 0.92, fog: false, depthWrite: false });
  const clouds = new THREE.Group();
  for (let i = 0; i < 11; i++) {
    const a = r() * 6.3, d = 140 + r() * 150, y = 55 + r() * 55, sp = new THREE.Sprite(cloudMat);
    sp.position.set(Math.cos(a) * d, y, Math.sin(a) * d); const w = 60 + r() * 50; sp.scale.set(w, w * 0.45, 1);
    clouds.add(sp);
  }
  scene.add(clouds);

  // everything that depends on the field size and obstacle layout lives in one group, rebuilt when they change
  let group = null;
  const rebuild = () => {
    if (group) {
      scene.remove(group);
      const seen = new Set();
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        for (const m of [].concat(o.material || [])) if (!seen.has(m)) { seen.add(m); if (m.map) m.map.dispose(); m.dispose(); }
      });
    }
    group = new THREE.Group();
    buildField(group, quality, set);
    scene.add(group);
    sc.left = -(C.FIELD_X + 10); sc.right = C.FIELD_X + 10; sc.top = C.FIELD_Z + 12; sc.bottom = -(C.FIELD_Z + 12);
    sc.far = 70 + C.FIELD_X * 1.5;
    sc.updateProjectionMatrix();
  };
  rebuild();
  return { sun, clouds, rebuild };
}

function buildField(scene, quality, set) {
  const r = rng(2024 + C.FIELD_X);
  const col = new THREE.Color();
  const FW = C.FIELD_X * 2 + 7, FH = C.FIELD_Z * 2 + 7;
  const field = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH),
    new THREE.MeshLambertMaterial({ map: fieldTexture(FW, FH), transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  field.rotation.x = -Math.PI / 2; field.position.y = 0.01; field.receiveShadow = true;
  scene.add(field);

  // bamboo fence around the field
  const fx = C.FIELD_X + 2.6, fz = C.FIELD_Z + 2.6;
  const posts = [];
  for (let x = -fx; x <= fx + 0.01; x += 2.08) { posts.push([x, -fz], [x, fz]); }
  for (let z = -fz + 2.08; z < fz - 0.01; z += 2.08) { posts.push([-fx, z], [fx, z]); }
  const bamboo = new THREE.MeshLambertMaterial({ color: 0xc2a25a });
  const postIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.065, 1.25, 6), bamboo, posts.length);
  posts.forEach(([x, z], i) => set(postIM, i, x, 0.62, z, (r() - 0.5) * 0.08, 0, (r() - 0.5) * 0.08, 1, 0.9 + r() * 0.2, 1));
  postIM.castShadow = true;
  scene.add(postIM);
  const railIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 5), bamboo, 8);
  let ri = 0;
  for (const y of [0.45, 0.95]) {
    set(railIM, ri++, 0, y, -fz, 0, 0, Math.PI / 2, 1, fx * 2, 1);
    set(railIM, ri++, 0, y, fz, 0, 0, Math.PI / 2, 1, fx * 2, 1);
    set(railIM, ri++, -fx, y, 0, Math.PI / 2, 0, 0, 1, fz * 2, 1);
    set(railIM, ri++, fx, y, 0, Math.PI / 2, 0, 0, 1, fz * 2, 1);
  }
  scene.add(railIM);

  // grass tufts round the field and along the fence, and flowering bushes by the fence
  {
    const n = quality.low ? 700 : 1800;
    const g1 = new THREE.PlaneGeometry(1, 1); g1.translate(0, 0.5, 0);
    const g2 = g1.clone(); g2.rotateY(Math.PI / 2);
    const tuftGeo = mergeTwo(g1, g2);
    const tuftMat = new THREE.MeshLambertMaterial({ map: tuftTexture(), alphaTest: 0.5, side: THREE.DoubleSide });
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, n);
    let k = 0;
    for (let guard = 0; k < n && guard < n * 6; guard++) {
      const x = (r() - 0.5) * (fx * 2 + 70), z = (r() - 0.5) * (fz * 2 + 70);
      const inX = Math.abs(x) < C.FIELD_X + 2.2, inZ = Math.abs(z) < C.FIELD_Z + 2.2;
      if (inX && inZ) continue; // keep the playing field clear
      const near = Math.max(Math.abs(x) - fx, Math.abs(z) - fz);
      if (near > 6 && r() < 0.6) continue; // thicker near the fence
      const sz = 0.35 + r() * 0.45;
      set(tufts, k, x, 0, z, 0, r() * 3.1, 0, sz * 1.3, sz, sz * 1.3);
      tufts.setColorAt(k, col.setHSL(0.24 + r() * 0.06, 0.45, 0.42 + r() * 0.14));
      k++;
    }
    tufts.count = k;
    scene.add(tufts);
    const bushGeo = new THREE.IcosahedronGeometry(1, 2);
    const bp = bushGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) { const f = 0.85 + 0.3 * Math.abs(Math.sin(bp.getX(i) * 7 + bp.getZ(i) * 5)); bp.setXYZ(i, bp.getX(i) * f, bp.getY(i) * f * 0.75, bp.getZ(i) * f); }
    bushGeo.computeVertexNormals();
    const nb = quality.low ? 18 : 34;
    const bushes = new THREE.InstancedMesh(bushGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), nb);
    const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x220500 }), nb * 6);
    for (let i = 0; i < nb; i++) {
      const side = r() * 4 | 0, t = (r() - 0.5) * 2;
      const x = side < 2 ? t * fx : (side === 2 ? -1 : 1) * (fx + 1.2 + r() * 1.5);
      const z = side < 2 ? (side === 0 ? -1 : 1) * (fz + 1.2 + r() * 1.5) : t * fz;
      const sz = 0.6 + r() * 0.5;
      set(bushes, i, x, sz * 0.45, z, 0, r() * 6, 0, sz, sz, sz);
      bushes.setColorAt(i, col.setHSL(0.3 + r() * 0.05, 0.5, 0.25 + r() * 0.08));
      const fc = r() < 0.5 ? 0xe0283a : r() < 0.5 ? 0xffb020 : 0xff6fa8; // hibiscus, marigold, pink
      for (let f = 0; f < 6; f++) {
        const a = r() * 6.3, e = 0.2 + r() * 0.9;
        set(flowers, i * 6 + f, x + Math.cos(a) * sz * 0.85 * Math.cos(e), sz * 0.45 + Math.sin(e) * sz * 0.6, z + Math.sin(a) * sz * 0.85 * Math.cos(e), 0, 0, 0, 1, 1, 1);
        flowers.setColorAt(i * 6 + f, col.setHex(fc));
      }
    }
    bushes.castShadow = true;
    scene.add(bushes, flowers);
  }

  // trees
  const spots = [];
  const tryPlace = (minR, maxR, n) => {
    for (let i = 0, guard = 0; i < n && guard < 400; guard++) {
      const a = r() * Math.PI * 2, d = minR + r() * (maxR - minR);
      const x = Math.cos(a) * d * 1.25, z = Math.sin(a) * d;
      if (Math.abs(x) < fx + 3 && Math.abs(z) < fz + 3) continue;
      if (spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 5)) continue;
      spots.push([x, z]); i++;
    }
  };
  const nPalm = quality.low ? 9 : 16, nTree = quality.low ? 12 : 22;
  tryPlace(C.FIELD_X + 6, C.FIELD_X + 50, nPalm);
  const palms = spots.slice();
  tryPlace(C.FIELD_X + 8, C.FIELD_X + 75, nTree);
  const trees = spots.slice(palms.length);

  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a5a3a });
  const palmTrunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.24, 1, 6), trunkMat, palms.length);
  // palm fronds: a long leaf with leaflets, bending down towards its tip
  const leafGeo = new THREE.PlaneGeometry(1.3, 3.8, 1, 8);
  leafGeo.translate(0, 1.9, 0); leafGeo.rotateY(Math.PI / 2);
  { const lp = leafGeo.attributes.position; for (let i = 0; i < lp.count; i++) { const t = lp.getY(i) / 3.8; lp.setX(i, lp.getX(i) + t * t * 1.5); } leafGeo.computeVertexNormals(); }
  const frondTex = canvasTex(64, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#6b8a3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 0); g.stroke();
    for (let y = 8; y < h - 6; y += 6) {
      const L = (w / 2 - 2) * Math.sin(Math.PI * (1 - y / h) * 0.95 + 0.1);
      g.strokeStyle = y % 12 ? '#4f9a3c' : '#3f8530'; g.lineWidth = 3.2;
      g.beginPath(); g.moveTo(w / 2, y + 5); g.lineTo(w / 2 - L, y - 4); g.moveTo(w / 2, y + 5); g.lineTo(w / 2 + L, y - 4); g.stroke();
    }
  });
  const palmLeaf = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ map: frondTex, alphaTest: 0.5, side: THREE.DoubleSide }), palms.length * 9);
  palms.forEach(([x, z], i) => {
    const h = 7 + r() * 4, tx = (r() - 0.5) * 0.16, tz = (r() - 0.5) * 0.16;
    set(palmTrunk, i, x + tx * h * 0.5, h / 2, z + tz * h * 0.5, tz, 0, -tx, 1, h, 1);
    const cx = x + tx * h, cz = z + tz * h;
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + r() * 0.4;
      set(palmLeaf, i * 9 + k, cx, h - 0.1, cz, 0, a, -(0.75 + r() * 0.55), 1, 0.85 + r() * 0.4, 1);
      palmLeaf.setColorAt(i * 9 + k, col.setHSL(0.24 + r() * 0.06, 0.35, 0.75 + r() * 0.25));
    }
  });
  palmTrunk.castShadow = palmLeaf.castShadow = true;
  scene.add(palmTrunk, palmLeaf);

  const treeTrunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.42, 1, 7), trunkMat, trees.length);
  const blob = new THREE.InstancedMesh(lumpy(2, 11), new THREE.MeshLambertMaterial({ color: 0xffffff }), trees.length * 4);
  trees.forEach(([x, z], i) => {
    const h = 3 + r() * 2.2, s = 2.2 + r() * 1.6;
    set(treeTrunk, i, x, h / 2, z, 0, r() * 3, 0, 1, h, 1);
    for (let k = 0; k < 4; k++) {
      const a = r() * 6.3, d = k === 0 ? 0 : s * 0.55;
      set(blob, i * 4 + k, x + Math.cos(a) * d, h + s * (k === 0 ? 0.55 : 0.2 + r() * 0.3), z + Math.sin(a) * d, r(), r() * 6, r(), s * (0.75 + r() * 0.3), s * (0.6 + r() * 0.25), s * (0.75 + r() * 0.3));
      blob.setColorAt(i * 4 + k, col.setHSL(0.27 + r() * 0.07, 0.48 + r() * 0.15, 0.24 + r() * 0.1));
    }
  });
  treeTrunk.castShadow = blob.castShadow = true;
  scene.add(treeTrunk, blob);

  // mud huts with thatched roofs
  const mud = new THREE.MeshLambertMaterial({ color: 0xb98a5c });
  const thatch = new THREE.MeshLambertMaterial({ color: 0xc9a44e, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: 0x3a2a1c });
  const hut = (x, z, ry, w, d) => {
    const g = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, d), mud);
    walls.position.y = 1.2; walls.castShadow = walls.receiveShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1, 1.9, 4), thatch);
    roof.rotation.y = Math.PI / 4; roof.scale.set(w * 0.86, 1, d * 0.86); roof.position.y = 3.3; roof.castShadow = true;
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.7), dark);
    door.position.set(0, 0.86, d / 2 + 0.01);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), dark);
    win.position.set(w * 0.3, 1.5, d / 2 + 0.01);
    g.add(walls, roof, door, win);
    g.position.set(x, 0, z); g.rotation.y = ry;
    scene.add(g);
  };
  hut(-(fx + 5), -(fz + 4), 0.7, 5, 3.6); hut(-(fx + 8), -8, 1.2, 4.2, 3.4); hut(fx + 5, -(fz + 4), -0.6, 5.2, 3.8);
  hut(fx + 7, fz - 2, -2.4, 4.4, 3.4); hut(-(fx + 5), fz + 3, 2.5, 4.8, 3.6);

  // haystacks, clay pots
  const hay = new THREE.MeshLambertMaterial({ color: 0xd8b85a, flatShading: true });
  for (const [x, z, s] of [[-(fx + 3.5), -15, 1.5], [fx + 3.5, 8, 1.8], [fx + 4, -14, 1.3]]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6, 0, 7, 0, Math.PI * 0.6), hay);
    m.scale.set(s, s * 1.5, s); m.position.set(x, 0, z); m.castShadow = true; scene.add(m);
  }
  const clay = new THREE.MeshLambertMaterial({ color: 0xa5532e });
  for (const [x, z] of [[-(fx + 2.2), -(fz + 1.6)], [-(fx + 1.6), -(fz + 0.9)], [fx + 2.4, -(fz + 1.5)]]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), clay);
    m.scale.y = 1.1; m.position.set(x, 0.34, z); m.castShadow = true; scene.add(m);
  }

  // pond
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshPhongMaterial({ color: 0x3f93ad, shininess: 90, specular: 0xffffff, transparent: true, opacity: 0.92 }));
  pond.rotation.x = -Math.PI / 2; pond.scale.set(11, 7, 1); pond.position.set(8, 0.03, -(fz + 13));
  scene.add(pond);

  // obstacles on the field (positions and sizes come from config.OBSTACLES, the physics uses the same list)
  const stone = new THREE.MeshLambertMaterial({ color: 0x9b8f84, flatShading: true });
  const water = new THREE.MeshLambertMaterial({ color: 0x2f6f86 });
  const wood = new THREE.MeshLambertMaterial({ color: 0x6b4a2c });
  const leaf = new THREE.MeshLambertMaterial({ color: 0x3f8a3a });
  const add = (m, cast = true) => { m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m; };
  for (const o of OBSTACLES) {
    if (o.kind === 'hay') {
      const body = add(new THREE.Mesh(new THREE.CylinderGeometry(o.r, o.r * 1.04, o.h * 0.72, 14), hay));
      body.position.set(o.x, o.h * 0.36, o.z);
      const top = add(new THREE.Mesh(new THREE.SphereGeometry(o.r, 14, 6, 0, 7, 0, Math.PI / 2), hay));
      top.scale.y = (o.h * 0.28) / o.r; top.position.set(o.x, o.h * 0.72, o.z);
      const band = add(new THREE.Mesh(new THREE.CylinderGeometry(o.r * 1.02, o.r * 1.05, 0.08, 14), wood), false);
      band.position.set(o.x, o.h * 0.4, o.z);
    } else if (o.kind === 'well') {
      const wall = add(new THREE.Mesh(new THREE.CylinderGeometry(o.r, o.r * 1.05, o.h, 12, 1, true), stone.clone()));
      wall.material.side = THREE.DoubleSide; wall.position.set(o.x, o.h / 2, o.z);
      const rim = add(new THREE.Mesh(new THREE.TorusGeometry(o.r * 0.94, 0.1, 6, 14), stone));
      rim.rotation.x = Math.PI / 2; rim.position.set(o.x, o.h, o.z);
      const w = add(new THREE.Mesh(new THREE.CircleGeometry(o.r * 0.9, 14), water), false);
      w.rotation.x = -Math.PI / 2; w.position.set(o.x, o.h * 0.7, o.z);
    } else if (o.kind === 'pots') {
      const big = add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 9), clay));
      big.scale.y = o.h / 1.0; big.position.set(o.x - 0.22, o.h * 0.5, o.z + 0.1);
      const neck = add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.16, 10), clay), false);
      neck.position.set(o.x - 0.22, o.h + 0.03, o.z + 0.1);
      const p2 = add(new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), clay));
      p2.position.set(o.x + 0.42, 0.36, o.z - 0.25);
      const p3 = add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), clay));
      p3.position.set(o.x + 0.3, 0.3, o.z + 0.48);
    } else { // tree: the trunk blocks, the crown is high above the players
      const trunk = add(new THREE.Mesh(new THREE.CylinderGeometry(o.r * 0.8, o.r, o.h * 0.7, 8), trunkMat));
      trunk.position.set(o.x, o.h * 0.35, o.z);
      for (let k = 0; k < 3; k++) {
        const b = add(new THREE.Mesh(lumpy(2, 20 + k), leaf.clone()));
        b.material.color.setHSL(0.28 + r() * 0.05, 0.5, 0.26 + r() * 0.07); b.scale.setScalar(1.7 + r() * 0.7);
        b.position.set(o.x + (k - 1) * 1.3, o.h * 0.75 + (k === 1 ? 0.9 : 0), o.z + (r() - 0.5) * 1.6);
        b.scale.y *= 0.8;
      }
    }
  }

}
