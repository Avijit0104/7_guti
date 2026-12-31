// Portraits for the character picker: each character is rendered once, off screen, with the game's own
// renderer and kept as an image. No image files are needed.
import * as THREE from '../vendor/three.module.min.js';
import { Kid } from './kid.js';
import { KidPerson as Person, kidPeopleReady as peopleReady } from './kidperson.js';
import { CAST } from './cast.js';
import { kidTexturesSettled } from './kids/kids.js';

// The real kids' face and clothes pictures arrive a moment after the kid is made, so the portraits are drawn
// once straight away and again, into the same list, when every picture is in; onRedraw is called then.
export function characterPortraits(renderer, w = 168, h = 224, onRedraw) {
  let cache;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xe8f1ff, 0x8a7550, 1.6));
  const sun = new THREE.DirectionalLight(0xfff2dc, 2.2);
  sun.position.set(1.5, 3, 4);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 20);
  const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const px = new Uint8Array(w * h * 4);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  const img = g.createImageData(w, h);
  cache = [];
  const real = peopleReady();
  const kids = [];
  for (let i = 0; i < CAST.length; i++) {
    const kid = real ? new Person({ outfit: i, shirt: 0xffc14d, name: '' }) : new Kid({ outfit: CAST[i].kid, shirt: 0xffc14d, name: '' });
    kid.label.visible = false; kid.glow.visible = false;
    kid.group.rotation.y = Math.PI - 0.32; // turn to face the camera, slightly to one side
    for (let f = 0; f < 3; f++) kid.update(1 / 60, { mv: 0, air: false, carry: false, ball: false, alive: true, thr: 0, pitch: 0 });
    kids.push(kid);
  }
  const draw = (i) => {
    const kid = kids[i];
    scene.add(kid.group);
    const top = real ? CAST[i].h : 1.4 * kid.scale;
    cam.position.set(0, top * (real ? 0.72 : 0.6), real ? 3.2 : 4.6);
    cam.lookAt(0, top * (real ? 0.62 : 0.5), 0);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); // flip rows
    g.putImageData(img, 0, 0);
    cache[i] = canvas.toDataURL('image/png');
    scene.remove(kid.group);
  };
  const drawAll = () => {
    const prevTarget = renderer.getRenderTarget();
    const prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (let i = 0; i < kids.length; i++) draw(i);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
  };
  const finish = () => { kids.forEach((k) => k.dispose()); rt.dispose(); };
  drawAll();
  if (real) kidTexturesSettled().then(() => { drawAll(); finish(); onRedraw && onRedraw(); });
  else finish();
  return cache;
}
