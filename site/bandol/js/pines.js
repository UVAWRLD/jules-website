import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLUB } from './config.js';
import { TREES } from './trees.js';
import { addSight } from './sight.js';

// Aleppo pines (Pinus halepensis), modelled on the ones in the site photos (IMG_0989 to 0991).
// A tall grey trunk, bare for its lower half, leans a little and forks into two or three rising
// leaders. Thin limbs carry separate, rounded clouds of fine light-green needles with sky between
// them, never one solid ball. Everything is built in metres, for a tree of radius R and height H.

let s = 11;
const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const span = (a, b) => a + rnd() * (b - a);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp, smoothstep } = THREE.MathUtils;

const R = 4.2, H = 13.2, KINDS = 7;

// ---------- foliage: a 2 x 2 sheet of sprays, drawn needle by needle ----------
// Top row: branchlets seen from the side, growing up from the bottom edge. Bottom row: the end of
// a branch seen face on. Each tuft is a burst of thin needles, dark at the back, bright in front.
const SHEET = 1024, CELL = SHEET / 2;
function needleSheet() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = SHEET;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.lineCap = 'round';
  const tuft = (x, y, dir, fan, len, light) => {
    const n = fan > 3 ? 46 : 34;
    for (let i = 0; i < n; i++) {
      const a = dir + (rnd() + rnd() - 1) * fan, l = len * span(.5, 1.08), k = clamp(light + span(-.17, .17), 0, 1);
      const bend = span(-.16, .16);
      g.strokeStyle = `rgb(${Math.round(30 + 106 * k)},${Math.round(48 + 97 * k)},${Math.round(22 + 41 * k)})`;
      g.lineWidth = span(1.3, 2.1);
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * l * .55, y + Math.sin(a) * l * .55, x + Math.cos(a + bend) * l, y + Math.sin(a + bend) * l);
      g.stroke();
    }
  };
  const twig = (x0, y0, x1, y1, w) => {
    g.strokeStyle = '#5b4c3a'; g.lineWidth = w;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  };
  for (let cell = 0; cell < 4; cell++) {
    g.save();
    g.beginPath(); g.rect((cell % 2) * CELL + 3, Math.floor(cell / 2) * CELL + 3, CELL - 6, CELL - 6); g.clip();
    g.translate((cell % 2) * CELL, Math.floor(cell / 2) * CELL);
    const tufts = [];
    if (cell < 2) {
      twig(256, 512, 256 + span(-20, 20), 250, 6);
      for (let i = 0; i < 38; i++) {
        const t = rnd(), a = -Math.PI / 2 + span(-1.12, 1.12) * (1 - .35 * t);
        const l = span(110, 385) * (1 - .22 * Math.abs(a + Math.PI / 2));
        const x = 256 + Math.cos(a) * l * 1.06, y = 470 + Math.sin(a) * l;
        tufts.push([x, y, a + span(-.3, .3), .82, l / 385]);
        if (i % 3 === 0) twig(256, 460 - 120 * t, x, y, 2.6);
      }
    } else {
      for (let i = 0; i < 42; i++) {
        const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 186 * (1 + .13 * Math.sin(a * 5 + cell));
        tufts.push([256 + Math.cos(a) * d, 256 + Math.sin(a) * d, a, d < 90 ? 3.2 : 1.15, .38 + .5 * rnd()]);
      }
    }
    tufts.sort((a, b) => a[4] - b[4]);
    tufts.forEach(([x, y, a, fan, k], i) => tuft(x, y, a, fan, span(62, 104), .04 + .8 * (i / tufts.length) * (.55 + .45 * k)));
    g.restore();
  }
  // Clear pixels keep the needle green, so the smaller mip levels do not darken at the edges.
  const px = g.getImageData(0, 0, SHEET, SHEET).data;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] < 24) { px[i] = 70; px[i + 1] = 90; px[i + 2] = 38; }
  const t = new THREE.DataTexture(new Uint8Array(px.buffer), SHEET, SHEET, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// ---------- wood ----------
function limb(points, radii, radial, seg) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const len = curve.getLength(), frames = curve.computeFrenetFrames(seg, false);
  const pos = [], nor = [], uv = [], col = [], idx = [], n = V();
  const wraps = Math.max(1, Math.round(radii[0] * 6.283 / .8));
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, p = curve.getPointAt(t), f = t * (radii.length - 1), j = Math.min(radii.length - 2, Math.floor(f));
    const r = radii[j] + (radii[j + 1] - radii[j]) * (f - j);
    for (let k = 0; k <= radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      n.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      const knot = 1 + (k % radial ? .055 * Math.sin(a * 3 + p.y * 1.9) : 0) * (radial > 6 ? 1 : 0);
      pos.push(p.x + n.x * r * knot, p.y + n.y * r * knot, p.z + n.z * r * knot);
      nor.push(n.x, n.y, n.z);
      uv.push((k / radial) * wraps, t * len / .8);
      // higher limbs are smoother and paler, and shaded by the crown
      const c = clamp(1.04 - .3 * smoothstep(p.y, H * .55, H), .5, 1.1);
      col.push(c, c * .985, c * .97);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < seg; i++) for (let k = 0; k < radial; k++) {
    const a = i * row + k, b = a + row;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return { g, curve };
}

// ---------- needles ----------
const _u = V(), _v = V(), _n = V(), _q = V(), _w = V();
// One spray: a quad from p along `up`, facing `n`, gently cupped along its middle.
function spray(out, p, up, n, size, cell, cloud, tree, ao) {
  _v.copy(up).normalize();
  _u.crossVectors(_v, n).normalize();
  _n.crossVectors(_u, _v).normalize();
  const face = cell > 1, base = out.pos.length / 3, warm = span(-.07, .1);
  const cu = (cell % 2) * .5, cv = Math.floor(cell / 2) * .5;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) {
    const a = (i - 1) * .5, b = face ? j - .5 : j;
    _q.copy(p).addScaledVector(_u, a * size).addScaledVector(_v, b * size).addScaledVector(_n, i === 1 ? size * .13 : 0);
    out.pos.push(_q.x, _q.y, _q.z);
    // Light wraps round each cloud first, and round the whole tree a little.
    _w.copy(_q).sub(cloud).normalize().multiplyScalar(.78).addScaledVector(_u.clone().copy(_q).sub(tree).normalize(), .3);
    _w.y += .16; _w.normalize();
    _u.crossVectors(_v, n).normalize();
    out.nor.push(_w.x, _w.y, _w.z);
    out.uv.push(cu + i * .25, cv + (1 - j) * .5);
    const k = ao * (.46 + .6 * smoothstep(_w.y, -.6, .85));
    out.col.push(k * (1 + warm), k, k * (1 - warm));
  }
  for (const i of [0, 1]) out.idx.push(base + i, base + i + 1, base + i + 3, base + i + 1, base + i + 4, base + i + 3);
}

// The shaded inside of a cloud: keeps it from reading as a hollow shell.
function heart(c, a, b) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  g.deleteAttribute('uv');
  const p = g.attributes.position, col = [];
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k), n = 1 + .2 * Math.sin(x * 4.7 + c.x * 9) * Math.cos(z * 5.1 + c.z * 7 + y * 3);
    p.setXYZ(k, c.x + x * a * n, c.y + y * b * n, c.z + z * a * n);
    const l = .72 + .5 * Math.max(0, y);
    col.push(.034 * l, .047 * l, .019 * l);
  }
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function pine() {
  const wood = [], hearts = [], out = { pos: [], nor: [], uv: [], col: [], idx: [] };
  const lean = rnd() * 6.283, tilt = span(.3, 1.35), fork = H * span(.4, .55), r0 = span(.18, .245);
  const at = (t, sway) => V(Math.cos(lean) * tilt * t * t + Math.cos(lean + 1.7) * sway, fork * t, Math.sin(lean) * tilt * t * t + Math.sin(lean + 1.7) * sway);
  const crotch = at(1, 0);
  const trunk = limb([V(0, -.5, 0), at(.02, 0), at(.35, span(.05, .2)), at(.7, span(-.17, .1)), crotch],
    [r0 * 1.5, r0 * 1.08, r0, r0 * .93, r0 * .86, r0 * .8], 10, 12);
  wood.push(trunk.g);

  // The leaders.
  const leaders = [], n = rnd() < .45 ? 3 : 2, turn = rnd() * 6.283;
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * 6.283 + span(-.35, .35), reach = R * (i ? span(.28, .46) : span(.06, .2)), top = H * (i ? span(.72, .84) : span(.84, .9));
    const tip = V(crotch.x * .75 + Math.cos(a) * reach, top, crotch.z * .75 + Math.sin(a) * reach);
    const mid = crotch.clone().lerp(tip, .42); mid.x += Math.cos(a) * reach * .16; mid.z += Math.sin(a) * reach * .16;
    const from = trunk.curve.getPointAt(.965);
    const l = limb([from, mid, tip], [r0 * (i ? .52 : .68), r0 * .42, r0 * .17], 7, 8);
    wood.push(l.g); leaders.push(l.curve);
  }

  // The clouds: a few low and wide, most at mid height, a loose cap on top.
  const clouds = [], count = 12 + Math.floor(rnd() * 4), cx = crotch.x * .75, cz = crotch.z * .75;
  let a = rnd() * 6.283;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    a += 2.4 + span(-.3, .3);
    const reach = R * (t < .3 ? span(.56, .8) : t < .72 ? span(.4, .74) : span(0, .38));
    const y = H * (t < .3 ? span(.56, .67) : t < .72 ? span(.68, .82) : span(.85, .94));
    const w = R * (t < .3 ? span(.23, .31) : t < .72 ? span(.27, .37) : span(.27, .35));
    const c = V(cx + Math.cos(a) * reach, y, cz + Math.sin(a) * reach);
    clouds.push({ c, w, h: w * span(.4, .56), arm: true });
    for (let k = rnd() < .6 ? 2 : 1; k > 0; k--) {
      const b = a + span(-1.5, 1.5), f = span(.42, .62);
      clouds.push({ c: V(c.x + Math.cos(b) * w * .86, c.y + w * span(-.24, .3), c.z + Math.sin(b) * w * .86), w: w * f, h: w * f * span(.5, .72) });
    }
  }
  const tree = V(cx, H * .64, cz), d = V(), up = V(), face = V(), p = V();
  for (const { c, w, h, arm } of clouds) {
    const stretch = span(.78, 1.24), turnC = rnd() * 3.14, slope = V(span(-.3, .3), 0, span(-.3, .3));
    // Its limb leaves the nearest leader well below the cloud and curves up into it.
    if (arm) {
    let best = null, bd = 1e9;
    for (const l of leaders) for (let k = .04; k < .95; k += .07) {
      const q = l.getPointAt(k), drop = c.y - q.y, flat = Math.hypot(c.x - q.x, c.z - q.z);
      const cost = Math.abs(drop - flat * .55 - .35) + flat * .55;
      if (drop > 0 && cost < bd) { bd = cost; best = q; }
    }
    best ??= crotch;
    const end = c.clone(); end.y -= h * .3;
    const mid = best.clone().lerp(end, .55); mid.y -= .22 * Math.hypot(end.x - best.x, end.z - best.z) * span(.5, 1.1);
    const thick = clamp(best.distanceTo(end) * .021, .03, .075);
    wood.push(limb([best, mid, end], [thick, thick * .7, thick * .3], 5, 6).g);
    for (let k = 0; k < 3; k++) { // and divides inside it
      const b = rnd() * 6.283;
      const tip = V(c.x + Math.cos(b) * w * .7, c.y + h * span(-.1, .45), c.z + Math.sin(b) * w * .7);
      const from = mid.clone().lerp(end, span(.3, .8));
      wood.push(limb([from, from.clone().lerp(tip, .5).add(V(0, -.07, 0)), tip], [thick * .5, thick * .33, .008], 3, 3).g);
    }
    }
    hearts.push(heart(V(c.x, c.y + h * .12, c.z), w * .44, h * .34));
    const deep = .8 + .2 * smoothstep(Math.hypot(c.x - cx, c.z - cz) / R + (c.y / H - .6), .2, .8);
    const N = Math.round(10 + 23 * w);
    for (let i = 0; i < N; i++) {
      const y = 1 - 1.74 * (i + .5) / N, q = Math.sqrt(1 - y * y), b = i * 2.39996 + c.x * 5;
      d.set(Math.cos(b) * q, y, Math.sin(b) * q);
      const lump = (1 + .2 * Math.sin(b * 3 + c.z * 4) * q) * (Math.cos(2 * (b - turnC)) > 0 ? stretch : 1 / stretch);
      const sag = (d.x * slope.x + d.z * slope.z) * w * .84;
      const ao = deep * (.8 + .24 * (y * .5 + .5)) * span(.9, 1.12);
      if (i % 5 < 2) { // face on: fills the surface
        p.set(c.x + d.x * w * .84 * lump, c.y + d.y * h * .88 + sag, c.z + d.z * w * .84 * lump);
        face.copy(d).add(V(span(-.4, .4), span(-.1, .5), span(-.4, .4))).normalize();
        up.set(rnd() - .5, rnd() - .5, rnd() - .5).cross(face).normalize();
        spray(out, p, up, face, span(.8, 1.1) * (.6 + .4 * w), 2 + Math.floor(rnd() * 2), c, tree, ao);
      } else { // side on: grows outward and makes the feathery edge
        p.set(c.x + d.x * w * .42 * lump, c.y + d.y * h * .32 + sag * .5, c.z + d.z * w * .42 * lump);
        up.copy(d); up.y = up.y * .62 + .3; up.normalize();
        face.set(rnd() - .5, rnd() - .5, rnd() - .5).cross(up).normalize();
        spray(out, p, up, face, span(.95, 1.4) * (.45 + .45 * w), Math.floor(rnd() * 2), c, tree, ao);
      }
    }
  }
  const leaves = new THREE.BufferGeometry();
  for (const [k, size] of [['pos', 3], ['nor', 3], ['uv', 2], ['col', 3]]) {
    leaves.setAttribute({ pos: 'position', nor: 'normal', uv: 'uv', col: 'color' }[k], new THREE.Float32BufferAttribute(out[k], size));
  }
  leaves.setIndex(out.idx);
  return { wood: mergeGeometries(wood), core: mergeGeometries(hearts), leaves };
}

// Dither trees away when the camera is inside them, when they hide the club house from close by, and at the far end of the haze (relies on reveal.js's world-position varying).
const FADE = `#include <clipping_planes_fragment>
  { float cd = distance(vRevealW, cameraPosition);
    float k = smoothstep(1.6, 4.2, cd) * seen(vRevealW, 26., 38.);
    #ifdef USE_FOG // far trees dissolve into the haze, or they stand pale against the blue sky
      k *= 1. - smoothstep(.6, .95, (vFogDepth - fogNear) / (fogFar - fogNear));
    #endif
    if (k < 1.0 && grain() > k) discard; }`;
// Haze over distant crowns takes the blue-grey of the sky behind them; the Maquette keeps its paper tone.
const HAZE = `#ifdef USE_FOG
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * mix(vec3(.58, .68, .74), vec3(1.), maquette), smoothstep(fogNear, fogFar, vFogDepth));
  #endif`;
function fading(mat, key, extra) {
  mat.onBeforeCompile = (sh) => {
    addSight(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', FADE).replace('#include <fog_fragment>', HAZE);
    extra?.(sh);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

export async function buildPines({ minX, minZ, W, D, heightAt, avoid = () => false }) {
  // Crowns stand where the aerial shows them, each at its own width.
  const spots = TREES.filter(([x, z]) => !avoid(x, z) && x > minX + 4 && z > minZ + 4 && x < minX + W - 4 && z < minZ + D - 4
    && heightAt(x, z) > .6);

  // Retained pines on the plan. Their trunks sit just beyond the finished deck and paving.
  for (const [x, z] of [[.31, 16.47], [.63, 21.44], [-.48, 25.93], [4.73, 28.86], [-24, 12], [-9.8, 16.2], [-18, 21.4]]) {
    spots.push([CLUB.x + x, CLUB.z + z, 4.7]);
  }

  const tl = new THREE.TextureLoader();
  const bark = tl.load('assets/pine/bark_diff.jpg?v=2'), barkN = tl.load('assets/pine/bark_nor.jpg?v=2');
  bark.colorSpace = THREE.SRGBColorSpace;
  [bark, barkN].forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; });
  const needles = needleSheet();

  const woodMat = fading(new THREE.MeshStandardMaterial({
    map: bark, normalMap: barkN, normalScale: new THREE.Vector2(1.1, 1.1), color: new THREE.Color(1.5, 1.49, 1.48), roughness: .96, vertexColors: true,
  }), 'aleppo-wood', (sh) => {
    // The same wide sample twice over, at another scale, so no two trunks repeat.
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb *= clamp(.45 + 2.9 * dot(texture2D(map, vMapUv * vec2(1., .23) + .37).rgb, vec3(.333)), .6, 1.35);`);
  });
  woodMat.userData.clay = { color: [.49, .447, .375], amt: .94, paper: [.66, .65, .635] };
  const coreMat = fading(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 'pine-core');
  coreMat.userData.clay = { color: [.418, .456, .379], amt: .95, paper: [.4, .4, .395] };
  // Needles thin out in the smaller mip levels: give the coverage back with distance.
  const FULL = `#include <map_fragment>
    { vec2 mx = dFdx(vMapUv) * ${SHEET}., my = dFdy(vMapUv) * ${SHEET}.;
      diffuseColor.a *= 1. + .24 * max(0., .5 * log2(max(dot(mx, mx), dot(my, my))) - .8); }`;
  const leafMat = fading(new THREE.MeshStandardMaterial({
    map: needles, vertexColors: true, color: new THREE.Color(1.3, 1.24, 1.12), roughness: .92, alphaTest: .33,
    side: THREE.DoubleSide, alphaToCoverage: true,
  }), 'aleppo-leaf', (sh) => {
    // keep the cloud-centred normals on both faces (no back-face flip) so sprays shade as a volume
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', FULL.replace('#include <map_fragment>', 'diffuseColor *= texture2D( map, vMapUv, -.9 );')).replace('#include <normal_fragment_begin>',
      'float faceDirection = gl_FrontFacing ? 1.0 : -1.0;\nvec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;');
  });
  leafMat.userData.clay = { color: [.58, .621, .512], amt: .94, paper: [.62, .622, .612] };
  const leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: needles, alphaTest: .4, side: THREE.DoubleSide });

  const variants = Array.from({ length: KINDS }, pine);
  const buckets = variants.map(() => []);
  spots.forEach((p) => buckets[Math.floor(rnd() * KINDS)].push(p));
  const grp = new THREE.Group();
  grp.name = 'pines';
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = V(), pv = V();
  variants.forEach((v, vi) => {
    const list = buckets[vi];
    if (!list.length) return;
    const meshes = [new THREE.InstancedMesh(v.wood, woodMat, list.length), new THREE.InstancedMesh(v.core, coreMat, list.length),
      new THREE.InstancedMesh(v.leaves, leafMat, list.length)];
    meshes[2].customDepthMaterial = leafDepth;
    list.forEach(([x, z, r], k) => {
      const w = (r / R) * span(.98, 1.12), h = w * .45 + span(.5, .64);
      e.set(0, rnd() * Math.PI * 2, 0); q.setFromEuler(e);
      m.compose(pv.set(x, heightAt(x, z) - .05, z), q, sc.set(w, h, w));
      meshes.forEach((im) => im.setMatrixAt(k, m));
    });
    meshes.forEach((im) => { im.castShadow = true; im.receiveShadow = true; grp.add(im); });
  });
  // One more pine for the eye-level views: out of frame, there only for the broken shade it throws.
  const [wood, , leaves] = grp.children, turn = new THREE.Matrix4();
  wood.getMatrixAt(0, turn);
  const shade = new THREE.Group();
  for (const [g, mat, depth] of [[wood.geometry, woodMat], [leaves.geometry, leafMat, leafDepth]]) {
    const t = new THREE.Mesh(g, mat);
    if (depth) t.customDepthMaterial = depth;
    t.castShadow = true; t.frustumCulled = false; t.matrixAutoUpdate = false;
    t.matrix.copy(turn).setPosition(0, 0, 0);
    shade.add(t);
  }
  shade.visible = false;
  return { pines: grp, shade };
}
