import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { pbr, pbrSet } from './materials.js';
import { worldUV } from './geo.js';
import { kerb } from './edges.js';
import { finish, grainUV } from './finishes.js';
import { WEAR } from './wear.js';

// Tennis and padel courts in 3D: surfaces with real markings, nets, fences, glass cages, lights.

const FRAME = finish('coat', 0x1f2b24, .4);
const POST_LIGHT = finish('coat', 0xd9dcd8, .4);
const GLASS = new THREE.MeshStandardMaterial({ color: 0xc9dfe0, transparent: true, opacity: 0.16, roughness: 0.04, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2 });
let slabMat = null; // cast concrete footing, made once the texture pack has loaded
const SLAB = () => (slabMat ||= pbrSet('concrete') ? pbr('concrete', { color: new THREE.Color(.414, .339, .254) }) : new THREE.MeshStandardMaterial({ color: 0x9a948a, roughness: 1 }));
// The footing box: sides in world metres for the concrete, the top kept 0..1 for the painted court.
function slabGeometry(w, d, l) {
  const g = new THREE.BoxGeometry(w, d, l);
  const top = g.attributes.uv.array.slice(16, 24);
  worldUV(g);
  g.attributes.uv.array.set(top, 16);
  // BoxGeometry orders +Y third. Keep its painted UVs and draw all five
  // concrete faces as a single contiguous group, preserving winding.
  const indices = g.index.array;
  const cap = indices.slice(12, 18);
  indices.copyWithin(12, 18);
  indices.set(cap, 30);
  g.clearGroups();
  g.addGroup(0, 30, 0);
  g.addGroup(30, 6, 1);
  return g;
}
// Concrete kerb round a court, flush with the play surface. `sides` picks which edges carry one.
let kerbMat = null;
function courtKerb(g, W, L, sides = [1, 1, 1, 1]) {
  kerbMat ||= pbrSet('concrete') ? pbr('concrete', { color: new THREE.Color(1.12, 1.03, .92) }) : SLAB();
  const p = [[-W / 2, 0, -L / 2], [W / 2, 0, -L / 2], [W / 2, 0, L / 2], [-W / 2, 0, L / 2]];
  sides.forEach((on, i) => on && kerb([p[i], p[(i + 1) % 4]], (geo, x, y, z, a) => {
    const stone = new THREE.Mesh(worldUV(geo), kerbMat);
    stone.position.set(x, y, z); stone.rotation.y = a; stone.castShadow = stone.receiveShadow = true;
    g.add(stone);
  }, { width: .15, height: .42, over: .15 }));
}
// Court surface: the painted canvas (colours and lines) over a real material: its normal and
// roughness maps, and its colour map as brightness detail, tiled at real size across W x L.
function courtSurface(tex, key, W, L) {
  const s = pbrSet(key);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 });
  if (!s) { mat.roughness = 0.9; return mat; }
  const tile = (t) => { const c = t.clone(); c.repeat.set(W / s.metres, L / s.metres); c.needsUpdate = true; return c; };
  mat.normalMap = tile(s.normalMap);
  mat.roughnessMap = mat.aoMap = tile(s.orm);
  const detail = tile(s.map);
  mat.addEventListener('dispose', () => detail.dispose());
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detail };
    sh.uniforms.uCourt = { value: new THREE.Vector2(W, L) };
    sh.fragmentShader = 'uniform sampler2D detailMap; uniform vec2 uCourt;\n' + WEAR + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float d = dot(texture2D(detailMap, vNormalMapUv).rgb, vec3(0.299, 0.587, 0.114));
        float avg = dot(textureLod(detailMap, vec2(0.5), 12.0).rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb *= clamp(d / max(avg, 0.01), 0.7, 1.3); }
      { // played on: ball marks, slides behind the baselines, dust and sand blown to the edges
        vec2 p = vMapUv * uCourt, e2 = min(p, uCourt - p); float e = min(e2.x, e2.y);
        diffuseColor.rgb *= 1. - .05 * wGash(p, .7, .6, .012) - .035 * wGash(p + 3.7, 1.9, .5, .03);
        diffuseColor.rgb *= 1. + .07 * (wN(p * .35 + 2.) - .5) + .04 * (wN(p * 1.6 + 8.) - .5);
        float blown = smoothstep(1.5, .0, e + .9 * wN(p * .8) - .3) * (.4 + .6 * wN(p * 3.1));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .34, .25), .2 * blown); }`);
  };
  mat.customProgramCacheKey = () => 'court-surface2';
  return mat;
}

function chainLink(color = '#1f3a2a') {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.strokeStyle = color; x.lineWidth = 3;
  x.beginPath(); x.moveTo(0, 32); x.lineTo(32, 0); x.lineTo(64, 32); x.lineTo(32, 64); x.closePath(); x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const MESH_TEX = chainLink();
function meshMat(w, h) {
  const t = MESH_TEX.clone(); t.needsUpdate = true; t.repeat.set(w / 0.12, h / 0.12);
  return new THREE.MeshStandardMaterial({ map: t, alphaMap: null, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4, depthWrite: true });
}
// The green windbreak: a knitted net that lets the light and what is behind it through. One drawing covers
// 6 m of it from hem to hem: uneven rows of knit, the seam at each post, webbing hems and brass eyelets.
function windTexture() {
  const c = document.createElement('canvas'), W = c.width = 2048, H = c.height = 640, x = c.getContext('2d');
  const image = x.createImageData(W, H), d = image.data;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const waves = Array.from({ length: 9 }, () => [1 + Math.floor(rnd() * 5), rnd() * 6.28, 2 + rnd() * 5]);
  const rows = []; for (let i = 0, v = 0; i < H + 80; i++) { v = v * .72 + (rnd() - .5) * .9; rows.push(v); }
  const wide = []; for (let i = 0, v = 0; i < H + 80; i++) { v = v * .965 + (rnd() - .5) * .3; wide.push(v); }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let bend = 0; for (const [n, a, k] of waves) bend += Math.sin(i / W * 6.2832 * n + a) * k * .4;
    const r = Math.min(H + 79, Math.max(0, Math.round(j + 40 + bend)));
    const knit = ((i & 3) === 0 ? -.05 : .017) + ((j & 3) === 0 ? -.05 : .017);
    const dense = rows[r] * .1 + wide[r] * .1 + knit + (rnd() - .5) * .05;
    const hem = j < 18 || j > H - 19, seam = i % 1024 < 7;
    // bleached by the sun in places, with a few dusty runs below the top hem
    const faded = .1 * Math.sin(i / W * 6.2832 * 2 + j * .004) * Math.sin(j * .011 + 2 + Math.sin(i / W * 6.2832)) + .09 * Math.max(0, Math.sin(i / W * 6.2832 * 23 + 3 * Math.sin(i / W * 6.2832 * 3))) ** 14 * (1 - j / H);
    const tone = 1 + faded - dense * .55 - (hem ? .34 : seam ? .22 : 0), k = (j * W + i) * 4;
    d[k] = 16 * tone; d[k + 1] = 104 * tone; d[k + 2] = 76 * tone;
    d[k + 3] = 255 * (hem ? .985 : seam ? .95 : Math.min(.93, Math.max(.6, .8 + dense)));
  }
  x.putImageData(image, 0, 0);
  for (const y of [9, H - 9]) for (let i = 0; i < 12; i++) {
    const cx = (i + .5) * W / 12;
    x.fillStyle = '#a89a74'; x.beginPath(); x.ellipse(cx, y, 5.5, 5.5, 0, 0, 7); x.fill();
    x.fillStyle = '#10231b'; x.beginPath(); x.ellipse(cx, y, 2.6, 2.6, 0, 0, 7); x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const WIND = new THREE.MeshStandardMaterial({ map: windTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, roughness: .82, metalness: 0, envMapIntensity: .6 });
WIND.userData.net = 1;
WIND.onBeforeCompile = (sh) => {
  // Seen at an angle the knit closes up; with the sun behind it, the net glows.
  sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    diffuseColor.a = 1. - pow(1. - diffuseColor.a, 1. / max(.22, abs(dot(normalize(vViewPosition), normalize(vNormal)))));`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    #if NUM_DIR_LIGHTS > 0
      reflectedLight.directDiffuse += max(0., -dot(normal, directionalLights[0].direction)) * .5 * directionalLights[0].color * BRDF_Lambert(diffuseColor.rgb);
    #endif`);
};
WIND.customProgramCacheKey = () => 'windbreak';
// It hangs from its eyelets, so the hems dip between them, and the wind fills each bay a little.
function windbreak(len, bays) {
  const nx = Math.max(6, Math.round(len / .25)), low = .1, high = 1.82, g = new THREE.PlaneGeometry(len, high - low, nx, 5), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + len / 2, v = uv.getY(i), bay = x / len * bays, k = Math.floor(bay), belly = Math.sin((bay - k) * Math.PI), free = Math.sin(v * Math.PI);
    const fill = .5 + .5 * Math.sin(k * 2.4 + len), fold = Math.sin(x * 7.3 + v * 2.2) * .008 + Math.sin(x * 2.9 - v * 3.1) * .012;
    p.setXYZ(i, x, low + v * (high - low) - Math.abs(Math.sin(x * Math.PI * 2)) * .012 * (v > .5 ? 1 : -1) * Math.abs(v * 2 - 1), .045 + belly * free * (.02 + .07 * fill) + fold * (.3 + free));
    uv.setX(i, x / 6);
  }
  g.computeVertexNormals();
  return g;
}

function surfaceTexture({ W, L, outer, inner, line = '#f4f1ea', kind }) {
  const ppm = 48; // pixels per metre
  const c = document.createElement('canvas');
  c.width = Math.round(W * ppm); c.height = Math.round(L * ppm);
  const x = c.getContext('2d');
  x.fillStyle = outer; x.fillRect(0, 0, c.width, c.height);
  const cx = c.width / 2, cy = c.height / 2, m = (v) => v * ppm;
  x.strokeStyle = line; x.lineWidth = Math.max(2, m(0.05));
  if (kind === 'tennis') {
    const dw = 10.97, sw = 8.23, ln = 23.77, sl = 6.4;
    if (inner) { x.fillStyle = inner; x.fillRect(cx - m(dw / 2 + 1), cy - m(ln / 2 + 1.5), m(dw + 2), m(ln + 3)); }
    x.strokeRect(cx - m(dw / 2), cy - m(ln / 2), m(dw), m(ln));
    x.beginPath();
    x.moveTo(cx - m(sw / 2), cy - m(ln / 2)); x.lineTo(cx - m(sw / 2), cy + m(ln / 2));
    x.moveTo(cx + m(sw / 2), cy - m(ln / 2)); x.lineTo(cx + m(sw / 2), cy + m(ln / 2));
    x.moveTo(cx - m(sw / 2), cy - m(sl)); x.lineTo(cx + m(sw / 2), cy - m(sl));
    x.moveTo(cx - m(sw / 2), cy + m(sl)); x.lineTo(cx + m(sw / 2), cy + m(sl));
    x.moveTo(cx, cy - m(sl)); x.lineTo(cx, cy + m(sl));
    x.moveTo(cx, cy - m(ln / 2)); x.lineTo(cx, cy - m(ln / 2) + m(0.15));
    x.moveTo(cx, cy + m(ln / 2)); x.lineTo(cx, cy + m(ln / 2) - m(0.15));
    x.stroke();
  } else {
    // padel 10 x 20, service lines 6.95 from the net
    x.beginPath();
    x.moveTo(0, cy - m(6.95)); x.lineTo(c.width, cy - m(6.95));
    x.moveTo(0, cy + m(6.95)); x.lineTo(c.width, cy + m(6.95));
    x.moveTo(cx, cy - m(6.95)); x.lineTo(cx, cy + m(6.95));
    x.stroke();
  }
  // Wear follows traffic behind the baselines and near service positions.
  // Bake into the existing colour texture once. No per-frame noise or decals.
  const clay = kind === 'tennis' && !inner;
  let seed = (c.width * 7919 + c.height * 173 + parseInt(outer.slice(1), 16)) >>> 0;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  const haze = (u, v, w, h, tone, opacity) => {
    x.save();
    x.translate(cx + m(u), cy + m(v));
    x.scale(m(w), m(h));
    const wash = x.createRadialGradient(0,0,0,0,0,1);
    wash.addColorStop(0, tone);
    wash.addColorStop(1, 'transparent');
    x.globalAlpha = opacity;
    x.fillStyle = wash;
    x.fillRect(-1,-1,2,2);
    x.restore();
  };
  for (let i = 0; i < 76; i++)
    haze((rand()-.5)*W, (rand()-.5)*L, 1+rand()*4, .62+rand()*3,
      i%2 ? '#43362c' : '#f4dbbe', clay ? .088 : .055);
  for (const end of [-1,1]) {
    const baseline = end * (kind === 'tennis' ? 12.62 : 7.62);
    haze(0, baseline, 5.3, 1.46, '#efd3b2', clay ? .21 : .104);
    for (let i = 0; i < (clay ? 220 : 80); i++) {
      const u = (rand()+rand()-1)*5, v = baseline + rand()*1.6-.8;
      x.strokeStyle = i%3 ? 'rgba(251,222,198,.105)' : 'rgba(69,48,31,.092)';
      x.lineWidth = m(.015 + rand()*.067);
      x.beginPath();
      x.moveTo(cx+m(u), cy+m(v));
      x.lineTo(cx+m(u+rand()*.52-.26), cy+m(v+rand()*.26-.13));
      x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  if (mat.userData.grain) grainUV(m.geometry, w, h, d, x * 3.1 + y * 7.7 + z * 5.3);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(r, h, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, r > .1 ? 24 : 12), mat);
  m.position.set(x, y, z); m.castShadow = true;
  return m;
}

function net(width) {
  const tennis = width > 11;
  const h = tennis ? 1.07 : .92, centre = tennis ? .914 : .88;
  const top = x => centre + (h - centre) * (2 * x / width) ** 2;
  const drape = (geo, band) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = top(p.getX(i));
      p.setY(i, band ? y - .033 + p.getY(i) : (p.getY(i)/h + .5)*y);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const g = new THREE.Group();
  const t = MESH_TEX.clone(); t.needsUpdate = true; t.repeat.set(width / 0.05, h / 0.05);
  const n = new THREE.Mesh(drape(new THREE.PlaneGeometry(width, h, 24), false),
    new THREE.MeshStandardMaterial({ map: t, transparent: true, side: THREE.DoubleSide, color: 0x45413c, depthWrite: false }));
  n.material.forceSinglePass = true;
  g.add(n);
  const tape = finish('canvas', 0xeeeadd);
  const band = new THREE.Mesh(drape(new THREE.BoxGeometry(width, .066, .016, 24), true), tape);
  band.receiveShadow = band.castShadow = true;
  g.add(band);
  if (tennis) g.add(box(.05, centre, .024, tape, 0, centre/2, 0));
  g.add(cyl(0.04, h + 0.1, FRAME, -width / 2 - 0.05, (h + 0.1) / 2, 0), cyl(0.04, h + 0.1, FRAME, width / 2 + 0.05, (h + 0.1) / 2, 0));
  return g;
}

// LED floodlight: a slim finned housing on a U bracket, its driver behind, a glazed face with rows
// of lenses. Built once; every mast shares these pieces.
const LENS = new THREE.MeshStandardMaterial({ color: 0xf3f1ea, roughness: .22, metalness: .1, envMapIntensity: 1.2 });
const flood = (() => {
  const at = (geo, x, y, z, rx = 0) => { if (rx) geo.rotateX(rx); geo.translate(x, y, z); return geo.index ? geo.toNonIndexed() : geo; };
  const dark = [at(new RoundedBoxGeometry(.58, .045, .36, 2, .018), 0, 0, 0)], pale = [], led = [];
  for (let i = 0; i < 13; i++) dark.push(at(new THREE.BoxGeometry(.008, .05, .3), -.252 + i * .042, .042, 0)); // cooling fins
  dark.push(at(new RoundedBoxGeometry(.24, .06, .12, 2, .012), 0, .098, 0)); // driver
  for (const [x, z, w, d] of [[0, .162, .54, .018], [0, -.162, .54, .018], [.261, 0, .018, .32], [-.261, 0, .018, .32]]) dark.push(at(new THREE.BoxGeometry(w, .012, d), x, -.027, z)); // rim
  for (const s of [-1, 1]) { pale.push(at(new THREE.BoxGeometry(.01, .2, .045), s * .3, .08, 0)); const b = new THREE.CylinderGeometry(.018, .018, .026, 10); b.rotateZ(Math.PI / 2); pale.push(at(b, s * .308, 0, 0)); }
  pale.push(at(new THREE.BoxGeometry(.61, .01, .045), 0, .18, 0));
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) led.push(at(new THREE.ConeGeometry(.021, .012, 8, 1, true), -.21 + i * .06, -.0285, -.105 + j * .07, Math.PI));
  return [[mergeGeometries(dark), FRAME], [mergeGeometries(led), LENS], [mergeGeometries(pale), POST_LIGHT]];
})();
const plate = new THREE.CylinderGeometry(.15, .15, .025, 20), collar = new THREE.CylinderGeometry(.062, .085, .16, 16), bolt = new THREE.CylinderGeometry(.013, .013, .045, 6);
const masts = {}, crossarm = {}, reach = {}, armShort = new THREE.BoxGeometry(.045, .035, .22);
// One mast, a row of `n` lamps for each direction in `faces`, held `off` metres out from it.
function lightPole(h, x, y, z, faces, n, off = 0) {
  const g = new THREE.Group(), tall = h > 8;
  const part = (parent, geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  part(g, masts[h] ||= new THREE.CylinderGeometry(tall ? .055 : .045, tall ? .105 : .075, h, 18, 1), POST_LIGHT, 0, h / 2, 0);
  part(g, plate, POST_LIGHT, 0, .0125, 0); part(g, collar, POST_LIGHT, 0, .1, 0);
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; part(g, bolt, FRAME, Math.cos(a) * .118, .04, Math.sin(a) * .118); }
  for (const face of faces) {
    const side = new THREE.Group(); side.rotation.y = face; g.add(side);
    if (off) part(side, reach[off] ||= new THREE.BoxGeometry(.055, .055, off), POST_LIGHT, 0, h - .05, off / 2);
    part(side, crossarm[n] ||= new THREE.BoxGeometry(n * .72 - .06, .06, .06), POST_LIGHT, 0, h + .01, off + .02);
    for (let i = 0; i < n; i++) {
      const u = i - (n - 1) / 2, head = new THREE.Group();
      head.position.set(u * .72, h, off + .2); head.rotation.order = 'YXZ'; head.rotation.x = -.42; head.rotation.y = off ? 0 : u * .22;
      for (const [geo, mat] of flood) part(head, geo, mat, 0, -.1, 0);
      side.add(head);
      part(side, armShort, POST_LIGHT, u * .72, h + .06, off + .12);
    }
  }
  g.position.set(x, y, z);
  return g;
}
// The site's floodlights. Where courts meet they share a mast, with lamps toward each of them.
export function floodlights(list, heightAt) {
  const group = new THREE.Group(), spots = [];
  group.name = 'floodlights';
  for (const { f, tall } of list) {
    const co = Math.cos(f.ang), si = Math.sin(f.ang), y = footing(f, heightAt).y;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const lx = sx * (tall ? f.W * .52 : 5.3), lz = sz * (tall ? f.L * .51 : 6);
      spots.push({ x: f.c.x + lx * co + lz * si, z: f.c.y - lx * si + lz * co, y, tall,
        aim: f.ang + (tall ? Math.atan2(-lx, -lz) : Math.atan2(-sx, 0)), diagonal: f.ang + (tall ? Math.atan2(-sx, -sz) : Math.atan2(-sx, 0)) });
    }
  }
  const onCourt = (x, z) => list.some(({ f }) => inFrame(f, x, z, .3));
  while (spots.length) {
    const set = [spots.shift()];
    for (let i = 0; i < set.length; i++) for (let k = spots.length - 1; k >= 0; k--)
      if (spots[k].tall === set[i].tall && Math.hypot(spots[k].x - set[i].x, spots[k].z - set[i].z) < (set[i].tall ? 4 : 1.5)) set.push(...spots.splice(k, 1));
    let x = set.reduce((a, s) => a + s.x, 0) / set.length, z = set.reduce((a, s) => a + s.z, 0) / set.length;
    if (set.length > 1 && onCourt(x, z)) { // step off the courts if there is ground close by
      search: for (let r = .15; r < 1.3; r += .15) for (let a = 0; a < 6.28; a += .39) if (!onCourt(x + Math.cos(a) * r, z + Math.sin(a) * r)) { x += Math.cos(a) * r; z += Math.sin(a) * r; break search; }
    }
    const top = Math.max(...set.map((s) => s.y)) + (set[0].tall ? 10 : 6), foot = list.some(({ f }) => inFrame(f, x, z, .1)) ? Math.min(...set.map((s) => s.y)) : heightAt(x, z) - .01;
    const h = Math.round((top - foot) * 20) / 20;
    if (set.length === 1) { group.add(lightPole(h, x, foot, z, [set[0].aim], set[0].tall ? 3 : 2)); continue; }
    const faces = [];
    for (const { diagonal: a } of set) if (!faces.some((b) => Math.cos(a - b) > .6)) faces.push(a);
    group.add(lightPole(h, x, foot, z, faces, 2, faces.some((a) => faces.some((b) => a !== b && Math.cos(a - b) > -.8)) ? .85 : .3));
  }
  return group;
}

function fenceRun(len, h, x0, z0, ang) {
  const g = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(len, h), meshMat(len, h));
  panel.position.set(len / 2, h / 2, 0); g.add(panel);
  panel.renderOrder = -1; // the wire is drawn first, so the net can veil it
  const n = Math.max(1, Math.round(len / 3));
  const wind = new THREE.Mesh(windbreak(len, n), WIND);
  wind.castShadow = wind.receiveShadow = true; g.add(wind);
  for (let i = 0; i <= n; i++) g.add(cyl(0.035, h, FRAME, (i / n) * len, h / 2, 0));
  for (const y of [.05, 1.85, h]) g.add(box(len, 0.04, 0.04, FRAME, len / 2, y, 0));
  g.position.set(x0, 0, z0);
  g.rotation.y = ang;
  return g;
}

// ---------- what players and coaches leave around a court ----------
const SEAT = finish('ash', 0xb98f63);
const BALL = finish('terry', 0xc8dc3c);
const KIT = [0x26313c, 0xa9432f, 0xe9e6dc, 0x3d6a52].map((color) => finish('canvas', color));
const ballShape = new THREE.SphereGeometry(.036, 8, 6), bagShape = new THREE.CapsuleGeometry(.15, .42, 4, 10);
function put(parent, x, z, a = 0) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = a; parent.add(g); return g; }
const ball = (g, x, y, z) => { const b = new THREE.Mesh(ballShape, BALL); b.position.set(x, y, z); b.castShadow = true; g.add(b); };
function bench(parent, x, z, a) {
  const g = put(parent, x, z, a);
  for (const k of [-1, 0, 1]) g.add(box(1.7, .035, .105, SEAT, 0, .45, k * .125));
  for (const y of [.66, .8]) g.add(box(1.7, .1, .025, SEAT, 0, y, -.225));
  for (const s of [-.68, .68]) g.add(box(.05, .43, .05, FRAME, s, .215, .13), box(.05, .86, .05, FRAME, s, .43, -.2), box(.05, .04, .34, FRAME, s, .42, -.03));
  return g;
}
function bag(parent, x, y, z, a, k) {
  const m = new THREE.Mesh(bagShape, KIT[k]); m.rotation.set(0, a, Math.PI / 2, 'YXZ'); m.position.set(x, y + .14, z); m.castShadow = m.receiveShadow = true; parent.add(m);
}
function bottle(parent, x, y, z, k) { parent.add(cyl(.035, .2, KIT[k], x, y + .1, z), cyl(.018, .04, FRAME, x, y + .22, z)); }
function umpire(parent, x, z, a) {
  const g = put(parent, x, z, a);
  for (const u of [-.3, .3]) {
    const f = box(.045, 1.95, .045, POST_LIGHT, u, .94, .32), b = box(.045, 1.95, .045, POST_LIGHT, u, .94, -.32);
    f.rotation.x = -.16; b.rotation.x = .16; g.add(f, b, box(.04, .04, .62, POST_LIGHT, u * .94, 1.98, 0));
  }
  for (let i = 0; i < 5; i++) g.add(box(.6, .03, .07, POST_LIGHT, 0, .3 + i * .33, .43 - i * .053));
  g.add(box(.56, .04, .46, SEAT, 0, 1.82, 0), box(.56, .4, .035, SEAT, 0, 2.14, -.22), box(.5, .03, .26, SEAT, .46, 2.05, .08));
  for (const u of [-.3, .3]) g.add(box(.04, .04, .4, POST_LIGHT, u, 2.06, 0));
}
function basket(parent, x, z) {
  const g = put(parent, x, z, .4);
  for (const a of [-.16, .16]) for (const b of [-.13, .13]) g.add(cyl(.009, .74, POST_LIGHT, a, .37, b));
  for (const y of [.42, .58, .74]) g.add(box(.33, .01, .01, POST_LIGHT, 0, y, .13), box(.33, .01, .01, POST_LIGHT, 0, y, -.13), box(.01, .01, .27, POST_LIGHT, .16, y, 0), box(.01, .01, .27, POST_LIGHT, -.16, y, 0));
  g.add(box(.32, .01, .26, POST_LIGHT, 0, .4, 0));
  for (let i = 0; i < 36; i++) ball(g, -.12 + (i % 4) * .08, .445 + Math.floor(i / 12) * .064, -.08 + (Math.floor(i / 4) % 3) * .08);
}
function bin(parent, x, z) { parent.add(cyl(.19, .62, FRAME, x, .33, z), cyl(.2, .04, POST_LIGHT, x, .65, z)); }
// `side` is the free side of the net, `k` varies the scene from court to court.
function tennisKit(g, W, L, side, k) {
  const x = side * (6.5 + (W / 2 - 6.5) * .42), face = -side * Math.PI / 2;
  umpire(g, x, 0, face);
  for (const s of [-1, 1]) bench(g, side * (W / 2 - .55), s * 2.3, face);
  bag(g, side * (W / 2 - .55), .47, 2.75, 0, k % 4); bottle(g, side * (W / 2 - .62), .47, 2.1, (k + 1) % 4);
  bag(g, side * (W / 2 - .62), 0, -3.6, .5, (k + 2) % 4);
  bin(g, side * (W / 2 - .45), 3.9);
  if (k % 2) basket(g, side * 1.4, -L / 2 + 4.6);
  for (let i = 0; i < 7; i++) { const a = i * 2.4 + k, r = 1 + i * 1.1; ball(g, side * -1.6 + Math.cos(a) * r * .55, .036, (k % 2 ? 1 : -1) * (L / 2 - 3) + Math.sin(a) * 1.6); }
}

const SURFACES = {
  hard: { outer: '#688470', inner: '#a3544f' },
  clay: { outer: '#bd6c45', inner: null, line: '#f6efe6' },
  synthetic: { outer: '#4a8b5c', inner: null },
};

/** Centre, heading and size of a 4-point OSM court polygon (closed). */
export function courtFrame(pts) {
  const p = pts.slice(0, 4).map(([x, z]) => new THREE.Vector2(x, z));
  const e0 = p[1].clone().sub(p[0]), e1 = p[2].clone().sub(p[1]);
  const long = e0.length() > e1.length() ? e0 : e1;
  return {
    c: p.reduce((a, b) => a.add(b), new THREE.Vector2()).multiplyScalar(0.25),
    ang: Math.atan2(long.x, long.y), // local +z along the long side
    W: Math.min(e0.length(), e1.length()), L: Math.max(e0.length(), e1.length()),
  };
}

/** Is world point (x, z) within `margin` of a court frame? */
export function inFrame(f, x, z, margin = 0) {
  const dx = x - f.c.x, dz = z - f.c.y, co = Math.cos(f.ang), si = Math.sin(f.ang);
  const lx = dx * co - dz * si, lz = dx * si + dz * co;
  return Math.abs(lx) < f.W / 2 + margin && Math.abs(lz) < f.L / 2 + margin;
}

// Courts side by side share one level, a couple of millimetres apart where their surfaces overlap.
let levels = [];
export function shareLevels(frames, heightAt) {
  levels = [];
  const found = frames.map((f) => footing(f, heightAt).y), group = frames.map((_, i) => i);
  const rim = (f) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => { const x = i * f.W / 2, z = j * f.L / 2, co = Math.cos(f.ang), si = Math.sin(f.ang); return [f.c.x + x * co + z * si, f.c.y - x * si + z * co]; }));
  frames.forEach((f, i) => frames.forEach((o, k) => { if (k > i && (rim(f).some(([x, z]) => inFrame(o, x, z, .8)) || rim(o).some(([x, z]) => inFrame(f, x, z, .8)))) { const from = group[k], to = group[i]; group.forEach((q, j) => { if (q === from) group[j] = to; }); } }));
  levels = frames.map((f, i) => ({ x: f.c.x, z: f.c.y, y: Math.max(...found.filter((_, k) => group[k] === group[i])) + (group[i] === i ? 0 : .003) }));
}
export function footing(f, heightAt) {
  const hs = [];
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 0, 1]) {
    const lx = (sx * f.W) / 2, lz = (sz * f.L) / 2, co = Math.cos(f.ang), si = Math.sin(f.ang);
    hs.push(heightAt(f.c.x + lx * co + lz * si, f.c.y - lx * si + lz * co));
  }
  const top = levels.find((l) => Math.hypot(l.x - f.c.x, l.z - f.c.y) < .05)?.y ?? Math.max(...hs) + 0.06;
  return { y: top, depth: top - Math.min(...hs) + 1.2 };
}

let courtCount = 0;
/** Tennis court from a 4-point OSM polygon (closed). */
export function tennisCourt(pts, surface, heightAt, { fenceSkip = () => false, wicket } = {}) {
  const { c, ang, W, L } = courtFrame(pts);
  const { y, depth } = footing({ c, ang, W, L }, heightAt);

  const g = new THREE.Group();
  const S = SURFACES[surface] || SURFACES.hard;
  const tex = surfaceTexture({ W, L, outer: S.outer, inner: S.inner, line: S.line, kind: 'tennis' });
  const top = courtSurface(tex, surface === 'clay' ? 'courtClay' : 'courtHard', W, L);
  top.userData.clay = { amt: 0.72 };
  const slab = new THREE.Mesh(slabGeometry(W, depth, L), [SLAB(), top]);
  slab.position.y = -depth / 2; slab.receiveShadow = true;
  g.add(slab);
  g.add(net(12.8));
  // fences (4 m) on edges not shared with a neighbour court
  const corners = [[-W / 2, -L / 2], [W / 2, -L / 2], [W / 2, L / 2], [-W / 2, L / 2]];
  const world = (lx, lz) => new THREE.Vector2(c.x + lx * Math.cos(ang) + lz * Math.sin(ang), c.y - lx * Math.sin(ang) + lz * Math.cos(ang));
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
    const mid = world((ax + bx) / 2, (az + bz) / 2);
    if (fenceSkip(mid)) continue;
    const len = Math.hypot(bx - ax, bz - az);
    if (i === 3 && Number.isFinite(wicket)) {
      // Split both mesh and windscreen. Keep the netting above the lintel.
      const half = .81, lintel = 2.24;
      g.add(fenceRun(az - wicket - half, 4, ax, az, Math.PI / 2));
      g.add(fenceRun(wicket - half - bz, 4, ax, wicket - half, Math.PI / 2));
      g.add(box(.065, .075, 2 * half, FRAME, ax, lintel, wicket));
      const transom = new THREE.Mesh(new THREE.PlaneGeometry(2 * half, 4 - lintel),
        meshMat(2 * half, 4 - lintel));
      transom.rotation.y = Math.PI / 2;
      transom.position.set(ax, (4 + lintel) / 2, wicket);
      g.add(transom);
    } else g.add(fenceRun(len, 4, ax, az, Math.atan2(-(bz - az), bx - ax)));
  }
  courtKerb(g, W, L, corners.map(([ax, az], i) => { const [bx, bz] = corners[(i + 1) % 4]; return !fenceSkip(world((ax + bx) / 2, (az + bz) / 2)); }));
  courtCount++;
  tennisKit(g, W, L, fenceSkip(world(W / 2, 0)) && !Number.isFinite(wicket) ? -1 : 1, courtCount);
  g.position.set(c.x, y, c.y);
  g.rotation.y = ang;
  g.userData = { center: c, ang, W, L };
  return g;
}

/** Padel cage, 10 x 20 m, glass back walls, glass + mesh sides. */
export function padelCourt({ x, z, ang = 0, color = '#3f7fa0' }, heightAt) {
  const W = 10, L = 20;
  const { y, depth } = footing({ c: new THREE.Vector2(x, z), ang, W: 11, L: 21 }, heightAt);
  const g = new THREE.Group();
  const tex = surfaceTexture({ W: 11, L: 21, outer: color, kind: 'padel' });
  const turf = courtSurface(tex, 'courtPadel', 11, 21);
  turf.userData.clay = { amt: 0.72 };
  const slab = new THREE.Mesh(slabGeometry(11, depth, 21), [SLAB(), turf]);
  slab.position.y = -depth / 2; slab.receiveShadow = true; g.add(slab);
  courtKerb(g, 11, 21);
  g.add(net(W));
  const glass = (w, h, px, pz, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), GLASS); m.position.set(px, h / 2, pz); m.rotation.y = ry; m.userData.glass = true; g.add(m); };
  const mesh = (w, h, y0, px, pz, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), meshMat(w, h)); m.position.set(px, y0 + h / 2, pz); m.rotation.y = ry; g.add(m); };
  for (const s of [-1, 1]) {
    // back wall: 3 m glass + 1 m mesh
    glass(W, 3, 0, s * L / 2, 0);
    mesh(W, 1, 3, 0, s * L / 2, 0);
    // side walls: glass 3 m for 2 m, then 2 m glass for 2 m, then mesh 3 m in the middle
    for (const side of [-1, 1]) {
      glass(2, 3, side * W / 2, s * (L / 2 - 1), Math.PI / 2);
      mesh(2, 1, 3, side * W / 2, s * (L / 2 - 1), Math.PI / 2);
      glass(2, 2, side * W / 2, s * (L / 2 - 3), Math.PI / 2);
    }
  }
  for (const side of [-1, 1]) mesh(12, 3, 0, side * W / 2, 0, Math.PI / 2);
  // steel posts every 2 m
  for (const side of [-1, 1]) for (let k = -5; k <= 5; k++) {
    const pz = k * 2, h = Math.abs(pz) >= 8 ? 4 : 3;
    g.add(box(0.08, h, 0.08, FRAME, side * W / 2, h / 2, pz));
  }
  for (const s of [-1, 1]) for (let k = -2; k <= 2; k++) g.add(box(0.08, 4, 0.08, FRAME, k * 2.5, 2, s * L / 2));
  for (const side of [-1, 1]) g.add(box(0.06, 0.06, L, FRAME, side * W / 2, 3, 0));
  // glass sits in a dark sill and is clipped to the posts; the mesh has its own rails
  for (const s of [-1, 1]) {
    g.add(box(W, .07, .06, FRAME, 0, .035, s * L / 2), box(W, .05, .06, FRAME, 0, 3, s * L / 2), box(W, .05, .06, FRAME, 0, 4, s * L / 2));
    for (let k = -2; k <= 2; k++) for (const v of [.6, 1.6, 2.6]) g.add(box(.17, .05, .03, POST_LIGHT, k * 2.5, v, s * (L / 2 - .02)));
  }
  for (const side of [-1, 1]) { g.add(box(.06, .07, L, FRAME, side * W / 2, .035, 0), box(.04, .04, 12, FRAME, side * W / 2, 1.5, 0)); }
  courtCount++;
  const near = courtCount % 2 ? 1 : -1;
  bag(g, near * 4.55, 0, .75, 1.4, courtCount % 4); bottle(g, near * 4.7, 0, -.4, (courtCount + 1) % 4); bottle(g, near * 4.72, 0, -.55, (courtCount + 3) % 4);
  for (const [u, v] of [[-3.1, 8.6], [2.2, -7.9], [3.6, 5.2], [-1.4, -9.1]]) ball(g, u * near, .036, v);
  g.position.set(x, y, z);
  g.rotation.y = ang;
  return g;
}
