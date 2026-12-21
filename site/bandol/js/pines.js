import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLUB, CLEAR_RECTS } from './config.js';

// Mediterranean umbrella pines (pin parasol). A slender bark-textured trunk forks near the top
// into thin limbs that carry a broad, flat crown. The crown is a dark core lens wrapped in
// alpha-tested cards of real pine-needle tufts (built from Poly Haven's pine twig scan), lit
// with crown-centred normals so it shades like a soft volume rather than a set of flat planes.

let s = 11;
const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const CORE = new THREE.Color(0x15240f), CORE_TOP = new THREE.Color(0x1d3015);

// ---------- needle tuft texture (canvas, from two scanned twig sprites) ----------
function loadImg(src, tries = 3) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => (tries > 1 ? setTimeout(() => loadImg(src, tries - 1).then(res, rej), 400) : rej(new Error('image ' + src)));
    i.src = src;
  });
}
// Fallback twig if the scan cannot be fetched: a stem with fanned needle strokes.
function drawnTwig() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.strokeStyle = '#4f6b2e'; g.lineWidth = 1.6;
  for (let y = 250; y > 10; y -= 5) {
    const w = 40 * Math.sin((y / 256) * Math.PI);
    g.beginPath(); g.moveTo(64, y); g.lineTo(64 - w, y - 18); g.moveTo(64, y); g.lineTo(64 + w, y - 18); g.stroke();
  }
  return c;
}
async function tuftTexture() {
  const [a, b] = await Promise.all([loadImg('assets/pine/twig1.png'), loadImg('assets/pine/twig2.png')])
    .catch((e) => { console.warn('pine twigs', e); const t = drawnTwig(); return [t, t]; });
  const S = 512, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.translate(S / 2, S / 2);
  // a dense rosette: long twigs radiating from the centre, shorter ones layered on top
  for (let pass = 0; pass < 3; pass++) {
    const n = [26, 22, 16][pass], L = [1, 0.67, 0.38][pass];
    for (let i = 0; i < n; i++) {
      const img = rnd() < 0.55 ? a : b;
      const ang = (i / n) * Math.PI * 2 + rnd() * 0.5 + pass;
      const len = (S / 2) * L * (0.75 + rnd() * 0.25);
      const w = len * (img.width / img.height) * (0.64 + rnd() * 0.32);
      g.save();
      g.rotate(ang);
      g.drawImage(img, -w / 2, -len, w, len);
      g.restore();
    }
  }
  // push the scan's dry tones toward Mediterranean pine green; darker at the base of the tuft
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(57,109,62,0.35)';
  g.fillRect(-S / 2, -S / 2, S, S);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, S / 2);
  rg.addColorStop(0, 'rgba(10,22,8,0.32)');
  rg.addColorStop(0.55, 'rgba(10,22,8,0.12)');
  rg.addColorStop(1, 'rgba(156,179,118,0.14)');
  g.fillStyle = rg;
  g.fillRect(-S / 2, -S / 2, S, S);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------- geometry ----------
function taperedTube(points, r0, r1, radial = 7, vScale = 8) {
  const curve = new THREE.CatmullRomCurve3(points);
  const seg = 10, len = curve.getLength();
  const frames = curve.computeFrenetFrames(seg, false);
  const pos = [], nor = [], uv = [], col = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, p = curve.getPointAt(t), r = THREE.MathUtils.lerp(r0, r1, t);
    for (let k = 0; k <= radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).add(frames.binormals[i].clone().multiplyScalar(Math.sin(a)));
      pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
      nor.push(n.x, n.y, n.z);
      uv.push(k / radial, t * len * vScale);
      col.push(1, 1, 1);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < seg; i++) for (let k = 0; k < radial; k++) {
    const a = i * row + k, b = a + 1, c = a + row, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g.toNonIndexed();
}

function lens(cx, cy, cz, R, th, sq = 1) {
  const g = new THREE.IcosahedronGeometry(1, 3);
  g.deleteAttribute('uv');
  const p = g.attributes.position, ph = rnd() * 10;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
    const n = 1 + 0.12 * Math.sin(x * 5 + ph) * Math.sin(z * 4.4 + ph);
    p.setXYZ(k, cx + x * R * n, cy + (y < 0 ? y * 0.35 : y) * th, cz + z * R * n * sq);
  }
  g.computeVertexNormals();
  const col = [];
  for (let k = 0; k < p.count; k++) {
    const c = CORE.clone().lerp(CORE_TOP, Math.max(0, g.attributes.normal.getY(k)));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// One needle card: a quad centred at p, facing n, with crown-centred normals and baked occlusion.
const _u = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Vector3();
function card(out, p, n, size, centre, ao) {
  _u.set(0, 1, 0);
  if (Math.abs(n.y) > 0.9) _u.set(1, 0, 0);
  _u.cross(n).normalize();
  _v.copy(n).cross(_u).normalize();
  _u.applyAxisAngle(n, rnd() * Math.PI * 2);
  _v.copy(n).cross(_u).normalize();
  const hue = Math.sin(p.z * 153 + p.x * 74);
  const h = size / 2, base = out.pos.length / 3;
  const corners = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]];
  for (const [a, b, uu, vv] of corners) {
    _q.copy(p).addScaledVector(_u, a * h).addScaledVector(_v, b * h);
    out.pos.push(_q.x, _q.y, _q.z);
    _w.copy(_q).sub(centre).normalize().lerp(n, 0.35).add(new THREE.Vector3(0, 0.25, 0)).normalize();
    out.nor.push(_w.x, _w.y, _w.z);
    out.uv.push(uu, vv);
    const rim = ao * (.91 + b * .21);
    out.col.push(rim * (.93 + hue * .11), rim, rim * (1.08 - hue * .15));
  }
  // Fold each spray over a raised centre. Straight, horizontal cards
  // otherwise read as shelves from the height of the pergola.
  _q.copy(p).addScaledVector(n, .38 * h);
  out.pos.push(_q.x, _q.y, _q.z);
  out.uv.push(.5, .5);
  _w.copy(p).sub(centre).normalize().lerp(n, .19).normalize();
  out.nor.push(_w.x, _w.y, _w.z);
  out.col.push(.85 * ao, ao, .98 * ao);
  for (let i = 0; i < 4; i++) out.idx.push(base + i, base + (i + 1) % 4, base + 4);
}

// Proportions from the reference photo (unit height): a slender, slightly curved bare trunk
// to ~0.6, a fan of thin limbs rising into a wide, flat-bottomed, softly domed crown.
function pineVariant() {
  const bend = new THREE.Vector3((rnd() - 0.5) * 0.14, 0, (rnd() - 0.5) * 0.14);
  const fork = 0.44 + rnd() * 0.16;
  const pts = [0, 0.2, 0.4, fork].map((t, i) => new THREE.Vector3(
    bend.x * Math.sin(t * 2.6) + (i ? (rnd() - 0.5) * 0.012 : 0), t,
    bend.z * Math.sin(t * 2.6) + (i ? (rnd() - 0.5) * 0.012 : 0)));
  const wood = [taperedTube(pts, 0.02, 0.012, 9)];
  const top = pts[pts.length - 1];
  const R = 0.29 + rnd() * 0.08;          // crown radius
  const yb = fork + 0.19 + rnd() * 0.058;  // crown underside
  const th = 0.148 + rnd() * 0.067;         // crown thickness at the centre
  const cx = top.x + (rnd() - 0.5) * 0.04, cz = top.z + (rnd() - 0.5) * 0.04;
  const limbs = 6 + Math.floor(rnd() * 4);
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + rnd() * 0.6;
    const k = i < 2 ? 0.75 + rnd() * 0.15 : 1;
    const start = pts[2].clone().lerp(top, k);
    const reach = R * (0.5 + rnd() * 0.35);
    const end = new THREE.Vector3(cx + Math.cos(a) * reach, yb + 0.03, cz + Math.sin(a) * reach);
    const mid = start.clone().lerp(end, 0.45).add(new THREE.Vector3(0, 0.06, 0));
    wood.push(taperedTube([start, mid, end], 0.009, 0.003, 5, 16));
  }

  // dark core so the crown reads as dense, with sky only at the ragged rim
  const core = lens(cx, yb + th * 0.3, cz, R * 0.62, th * 0.6, 0.92 + rnd() * 0.1);

  // needle cards: clumps over a lens (flat underside, gentle dome), drooping a little at the rim
  const out = { pos: [], nor: [], uv: [], col: [], idx: [] };
  const centre = new THREE.Vector3(cx, yb + th * 0.2, cz);
  const viPhase = bend.x * 80;
  const n = 70 + Math.floor(rnd() * 20);
  const p = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 0.42) * R * 1.02;
    const u = d / R, dome = Math.sqrt(Math.max(0, 1 - u * u));
    const r = 0.055 + rnd() * 0.04;
    const tuft = .063 * Math.sin(a * 4 + viPhase) * u + .024 * Math.cos(a * 7 - viPhase);
    const yTop = yb + tuft + dome * th * (0.75 + rnd() * 0.35) - (u > 0.85 ? rnd() * 0.04 : 0);
    // a top card, plus a tilted card or two hanging below it to fill the side silhouette
    const layers = u > 0.6 ? 3 : 2;
    for (let L = 0; L < layers; L++) {
      const y = yTop - L * th * (0.28 + rnd() * 0.12);
      const az = a + L * .119, reach = d * (1 + .09 * Math.sin(i + 3 * L));
      p.set(cx + Math.cos(az) * reach, y, cz + Math.sin(az) * reach);
      const tilt = L === 0 ? .33 + rnd() * .88 : .71 + rnd() * .98;
      const yaw = a + (rnd() - 0.5) * 0.8;
      nn.set(Math.sin(tilt) * Math.cos(yaw), Math.cos(tilt), Math.sin(tilt) * Math.sin(yaw)).normalize();
      const height01 = THREE.MathUtils.clamp((y - yb) / th, 0, 1);
      const ao = (0.58 + 0.42 * height01) * (0.82 + 0.18 * u) * (0.9 + rnd() * 0.2);
      card(out, p, nn, r * (2.12 + rnd() * 1.18) * (L ? .91 : 1), centre, Math.min(1.1, ao));
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  leaves.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  leaves.setIndex(out.idx);
  return { wood: mergeGeometries(wood), core, leaves };
}

// Dither trees away when the camera is inside them (relies on reveal.js's world-position varying).
const FADE = `#include <clipping_planes_fragment>
  { float cd = distance(vRevealW, cameraPosition);
    float k = smoothstep(2.8, 6.6, cd);
    if (k < 1.0 && fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) > k) discard; }`;
function fading(mat, key, extra) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', FADE);
    extra?.(sh);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

export async function buildPines(img, { minX, minZ, W, D, heightAt, avoid = () => false }) {
  // Sample the orthophoto: canopy is dark and textured; sea, roofs, courts and roads are not.
  const S = img.width;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, S, S).data;
  const spots = [];
  const step = 5.4;
  const cx = CLUB.x + 5, cz = CLUB.z + 10;
  for (let zz = minZ + 4; zz < minZ + D - 4; zz += step) for (let x = minX + 4; x < minX + W - 4; x += step) {
    const jx = x + (rnd() - 0.5) * step, jz = zz + (rnd() - 0.5) * step;
    if (Math.hypot(jx - cx, jz - cz) > 175) continue;
    const lx = jx - CLUB.x, lz = jz - CLUB.z;
    if (CLEAR_RECTS.some(([a, b, c, d]) => lx > a && lx < c && lz > b && lz < d)) continue;
    if (avoid(jx, jz)) continue;
    const i = Math.round(((jx - minX) / W) * (S - 1)), j = Math.round(((jz - minZ) / D) * (S - 1));
    let r = 0, g = 0, b = 0, l2 = 0, n = 0;
    for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) {
      const k = (Math.min(S - 1, Math.max(0, j + v)) * S + Math.min(S - 1, Math.max(0, i + u))) * 4;
      const L = 0.3 * data[k] + 0.59 * data[k + 1] + 0.11 * data[k + 2];
      r += data[k]; g += data[k + 1]; b += data[k + 2]; l2 += L * L; n++;
    }
    r /= n; g /= n; b /= n;
    const L = 0.3 * r + 0.59 * g + 0.11 * b, sd = Math.sqrt(Math.max(0, l2 / n - L * L));
    if (!(b < g * 1.22 && b < r * 1.3 && L > 24 && L < 88 && sd > 11)) continue;
    if (rnd() < 0.5 || heightAt(jx, jz) < 0.6) continue;
    spots.push([jx, jz]);
  }

  // Retained pines on the plan, shared by both variants. Their trunks sit just
  // beyond the finished deck and paving, inside the orthophoto exclusion zone.
  for (const [x, z] of [[.31, 16.47], [.63, 21.44], [-.48, 25.93], [4.73, 28.86],
    [-18.2, 6.6], [-20.3, -10.8], [-24, 12], [-16, -12.8], [-9.8, 16.2], [-18, 21.4]]) {
    spots.push([CLUB.x + x, CLUB.z + z]);
  }

  const tl = new THREE.TextureLoader();
  const bark = tl.load('assets/pine/bark_diff.jpg'), barkN = tl.load('assets/pine/bark_nor.jpg');
  bark.colorSpace = THREE.SRGBColorSpace;
  [bark, barkN].forEach((t) => { t.repeat.set(1.5, 2.6); t.wrapS = t.wrapT = THREE.RepeatWrapping; });
  const tuft = await tuftTexture();

  const woodMat = fading(new THREE.MeshStandardMaterial({ map: bark, normalMap: barkN, color: new THREE.Color(1.61, 1.44, 1.28), roughness: 0.95, vertexColors: true }), 'pine-wood');
  woodMat.userData.clay = { color: [.49, .447, .375], amt: .94 };
  const coreMat = fading(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 'pine-core');
  coreMat.userData.clay = { color: [.418, .456, .379], amt: .95 };
  const leafMat = fading(new THREE.MeshStandardMaterial({
    map: tuft, vertexColors: true, color: new THREE.Color(1.09, 1.28, 1.08), roughness: 0.97, alphaTest: 0.36,
    side: THREE.DoubleSide, alphaToCoverage: true,
  }), 'pine-leaf', (sh) => {
    // keep the crown-centred normals on both faces (no back-face flip) so cards shade as a volume
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
      'float faceDirection = gl_FrontFacing ? 1.0 : -1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
  });
  leafMat.userData.clay = { color: [.58, .621, .512], amt: .94 };
  const leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tuft, alphaTest: 0.36, side: THREE.DoubleSide });

  const variants = Array.from({ length: 6 }, pineVariant);
  const buckets = variants.map(() => []);
  spots.forEach((p) => buckets[Math.floor(rnd() * variants.length)].push(p));
  const grp = new THREE.Group();
  grp.name = 'pines';
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), pv = new THREE.Vector3();
  variants.forEach((v, vi) => {
    const list = buckets[vi];
    if (!list.length) return;
    const meshes = [new THREE.InstancedMesh(v.wood, woodMat, list.length), new THREE.InstancedMesh(v.core, coreMat, list.length),
      new THREE.InstancedMesh(v.leaves, leafMat, list.length)];
    meshes[2].customDepthMaterial = leafDepth;
    list.forEach(([x, z], k) => {
      const h = 11 + rnd() * 6;
      e.set(0, rnd() * Math.PI * 2, 0); q.setFromEuler(e);
      m.compose(pv.set(x, heightAt(x, z) - 0.3, z), q, sc.set(h * (0.95 + rnd() * 0.25), h, h * (0.95 + rnd() * 0.25)));
      meshes.forEach((im) => im.setMatrixAt(k, m));
    });
    meshes.forEach((im) => { im.castShadow = true; im.receiveShadow = true; grp.add(im); });
  });
  return grp;
}
