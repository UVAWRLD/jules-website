import { sturdy } from './net.js';
import * as THREE from 'three';

// Architectural scale figures: photographic cut-outs (generated with Figma Weave, keyed and packed
// into one atlas), stood up as vertical cards that turn to face the camera about their own axis,
// the way cut-out people are used in architectural visualisation. They look the same in Réel
// and in Maquette.

// Atlas order: tennis player (f), padel player (m), couple, waiter, woman in a summer dress,
// man with a coffee, junior with a racket.
const HEIGHTS = [1.68, 1.82, 1.75, 1.8, 1.68, 1.8, 1.38];
export const FIG = { tennis: 0, padel: 1, couple: 2, waiter: 3, dress: 4, coffee: 5, junior: 6 };

let atlas = null;
const all = [];

export async function loadPeople() {
  const img = await sturdy('assets/people/people.png', (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; }));
  // find each figure's columns from the transparent gutters between them
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, img.width, img.height).data;
  const filled = (x) => { for (let y = 0; y < img.height; y += 2) if (d[(y * img.width + x) * 4 + 3] > 24) return true; return false; };
  const cols = [];
  let start = -1;
  for (let x = 0; x <= img.width; x++) {
    const on = x < img.width && filled(x);
    if (on && start < 0) start = x;
    if (!on && start >= 0) { if (x - start > 20) cols.push([start, x]); start = -1; }
  }
  // per-figure vertical extent (the cut-outs are scaled to the same height, so feet sit at the bottom)
  const rects = cols.map(([a, b]) => {
    let top = img.height, bot = 0;
    for (let y = 0; y < img.height; y++) for (let x = a; x < b; x += 2) if (d[(y * img.width + x) * 4 + 3] > 24) { top = Math.min(top, y); bot = Math.max(bot, y); break; }
    return { x0: a / img.width, x1: b / img.width, y0: 1 - (bot + 1) / img.height, y1: 1 - top / img.height, aspect: (b - a) / (bot + 1 - top) };
  });
  // Greyscale cut-outs: the figures give scale without competing with the architecture.
  const id = g.getImageData(0, 0, img.width, img.height), px = id.data;
  for (let k = 0; k < px.length; k += 4) {
    const l = 0.299 * px[k] + 0.587 * px[k + 1] + 0.114 * px[k + 2];
    const v = Math.min(255, 40 + l * 0.9);
    px[k] = px[k + 1] = px[k + 2] = v;
  }
  g.putImageData(id, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xf2f0ec, transparent: true, opacity: 0.58, depthWrite: false });
  mat.userData.clay = { amt: 0 }; // unchanged by the Maquette look
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  atlas = { rects, mat, depth };
  return atlas;
}

// A figure standing at (x, y, z) in its parent's space. Returns null if the atlas failed to load.
export function figure(i, x, y, z, s = 1) {
  if (!atlas) return null;
  const r = atlas.rects[i % atlas.rects.length];
  const h = HEIGHTS[i % HEIGHTS.length] * s, w = h * r.aspect;
  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(0, h / 2, 0);
  const uv = geo.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, THREE.MathUtils.lerp(r.x0, r.x1, uv.getX(k)), THREE.MathUtils.lerp(r.y0, r.y1, uv.getY(k)));
  const m = new THREE.Mesh(geo, atlas.mat);
  m.customDepthMaterial = atlas.depth;
  m.castShadow = true;
  m.position.set(x, y, z);
  m.userData.figure = true;
  all.push(m);
  return m;
}

// Turn every figure to face the camera about its vertical axis.
const _p = new THREE.Vector3();
export function faceCamera(camera) {
  for (const m of all) {
    if (!m.parent || !m.visible) continue;
    m.getWorldPosition(_p);
    let ry = Math.atan2(camera.position.x - _p.x, camera.position.z - _p.z);
    for (let o = m.parent; o; o = o.parent) ry -= o.rotation.y; // the plan group is turned to the site axes
    m.rotation.y = ry;
  }
}
