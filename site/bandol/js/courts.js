import * as THREE from 'three';
import { pbr, pbrSet } from './materials.js';
import { worldUV } from './geo.js';

// Tennis and padel courts in 3D: surfaces with real markings, nets, fences, glass cages, lights.

const FRAME = new THREE.MeshStandardMaterial({ color: 0x1f2b24, roughness: 0.55, metalness: 0.6 });
const POST_LIGHT = new THREE.MeshStandardMaterial({ color: 0xd9dcd8, roughness: 0.5, metalness: 0.5 });
const LAMP = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4, metalness: 0.5, emissive: 0xfff2dc, emissiveIntensity: 0.0 });
const GLASS = new THREE.MeshStandardMaterial({ color: 0xc9dfe0, transparent: true, opacity: 0.16, roughness: 0.04, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2 });
let slabMat = null; // broom-finished concrete footing, made once the texture pack has loaded
const SLAB = () => (slabMat ||= pbrSet('slab') ? pbr('slab', { color: 0xc9c2b8 }) : new THREE.MeshStandardMaterial({ color: 0x9a948a, roughness: 1 }));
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
    sh.fragmentShader = 'uniform sampler2D detailMap;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float d = dot(texture2D(detailMap, vNormalMapUv).rgb, vec3(0.299, 0.587, 0.114));
        float avg = dot(textureLod(detailMap, vec2(0.5), 12.0).rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb *= clamp(d / max(avg, 0.01), 0.7, 1.3); }`);
  };
  mat.customProgramCacheKey = () => 'court-surface';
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
const WIND = new THREE.MeshStandardMaterial({ color: 0x23412f, roughness: 0.95, side: THREE.DoubleSide });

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
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(r, h, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 8), mat);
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
  const tape = new THREE.MeshStandardMaterial({ color: 0xeeeadd, roughness: .81 });
  const band = new THREE.Mesh(drape(new THREE.BoxGeometry(width, .066, .016, 24), true), tape);
  band.receiveShadow = band.castShadow = true;
  g.add(band);
  if (tennis) g.add(box(.05, centre, .024, tape, 0, centre/2, 0));
  g.add(cyl(0.04, h + 0.1, FRAME, -width / 2 - 0.05, (h + 0.1) / 2, 0), cyl(0.04, h + 0.1, FRAME, width / 2 + 0.05, (h + 0.1) / 2, 0));
  return g;
}

function lightPole(h, x, z, faceAngle) {
  const g = new THREE.Group();
  g.add(cyl(0.09, h, POST_LIGHT, 0, h / 2, 0));
  const head = box(.89, .23, .45, FRAME, 0, h, .2);
  head.rotation.x = -0.35;
  head.add(box(.812, .014, .377, LAMP, 0, -.119, 0));
  g.add(head);
  g.position.set(x, 0, z);
  g.rotation.y = faceAngle;
  return g;
}

function fenceRun(len, h, x0, z0, ang) {
  const g = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(len, h), meshMat(len, h));
  panel.position.set(len / 2, h / 2, 0); g.add(panel);
  const wind = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.8), WIND);
  wind.position.set(len / 2, 0.9, 0.02); wind.receiveShadow = true; g.add(wind);
  const n = Math.max(1, Math.round(len / 3));
  for (let i = 0; i <= n; i++) g.add(cyl(0.035, h, FRAME, (i / n) * len, h / 2, 0));
  g.add(box(len, 0.04, 0.04, FRAME, len / 2, h, 0));
  g.position.set(x0, 0, z0);
  g.rotation.y = ang;
  return g;
}

const SURFACES = {
  hard: { outer: '#4f7c63', inner: '#b25a4b' },
  clay: { outer: '#c0623d', inner: null, line: '#f6efe6' },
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

export function footing(f, heightAt) {
  const hs = [];
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 0, 1]) {
    const lx = (sx * f.W) / 2, lz = (sz * f.L) / 2, co = Math.cos(f.ang), si = Math.sin(f.ang);
    hs.push(heightAt(f.c.x + lx * co + lz * si, f.c.y - lx * si + lz * co));
  }
  const top = Math.max(...hs) + 0.06;
  return { y: top, depth: top - Math.min(...hs) + 1.2 };
}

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
  // floodlights at the four corners
  corners.forEach(([x, z]) => g.add(lightPole(10, x * 1.04, z * 1.02, Math.atan2(-x, -z))));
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
  // lights on 6 m masts at the corners
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(lightPole(6, sx * (W / 2 + 0.3), sz * (L / 2 - 4), Math.atan2(-sx, 0)));
  g.position.set(x, y, z);
  g.rotation.y = ang;
  return g;
}
