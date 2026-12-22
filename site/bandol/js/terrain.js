import { sturdy } from './net.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ACCESS, walkGrade, CLUB, FLAT_RECT } from './config.js';
import { waterNormal } from './textures.js';
import { pbrSet } from './materials.js';
import { buildPines } from './pines.js';
import { buildNature } from './nature.js';
import { reveal } from './reveal.js';
import { sight, HOUSE_SIGHT, GRAIN } from './sight.js';
import { footing, shareLevels } from './courts.js';
import { WEAR } from './wear.js';
import { tarmacMap, gradeWalks, walkHeight, TARMAC_PAINT } from './tarmac.js';

const SEA = 0.12; // waterline
// IGN photo pixel -> aerial position on a 2000 x 1109 frame, whatever the size of the file.
// Fitted on the six tennis courts, then registered on the 2026 image (residuals under 1 px).
const DRONE_X = [-0.54465, -0.3649, 1825.94672], DRONE_Y = [0.36121, -0.54574, 680.89478];
const DRONE_W = 2000, DRONE_H = 1109;

// Blender's Geometry Nodes offsets are millimetres on a 1 m grid. Apply them
// directly to the survey and to all footings. There is no duplicate ground skin.
function reliefAt(field, x, z) {
  const u = x + 60, v = z + 40;
  if (!field || u < 0 || u >= 120 || v < 0 || v >= 120) return 0;
  const i = Math.floor(u), j = Math.floor(v), k = j * 121 + i;
  const a = field[k] + (field[k + 1] - field[k]) * (u - i);
  const b = field[k + 121] + (field[k + 122] - field[k + 121]) * (u - i);
  return (a + (b - a) * (v - j)) * .001;
}

// Bake soft contact at the actual instances before frustum compaction.
// One byte per sample for the local soil, shared by every pine and both looks.
function treeShade(group) {
  const n = 512, shade = new Uint8Array(n * n).fill(255);
  const t = new THREE.Matrix4(), s = n / 120;
  for (let i = 0; i < group.children.length; i += 3) {
    const trunks = group.children[i];
    for (let k = 0; k < trunks.count; k++) {
      trunks.getMatrixAt(k, t);
      const cx = (t.elements[12] - CLUB.x + 60) * s, cy = (80 - t.elements[14] + CLUB.z) * s;
      for (let y = Math.max(0, Math.floor(cy - 26)); y <= Math.min(n - 1, cy + 26); y++) {
        for (let x = Math.max(0, Math.floor(cx - 26)); x <= Math.min(n - 1, cx + 26); x++) {
          const d = ((x + .5 - cx) ** 2 + (y + .5 - cy) ** 2) / (s * s);
          shade[x + y * n] *= 1 - .63 * Math.exp(-3.7 * d) - .26 * Math.exp(-.15 * d);
        }
      }
    }
  }
  const tex = new THREE.DataTexture(shade, n, n, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export async function buildTerrain(scene, { ortho, terrain, buildings, avoid, courts = [], survey = false, relief = {} }) {
  const G = terrain.grid;
  const [minX, minZ] = terrain.min, [maxX, maxZ] = terrain.max;
  const W = maxX - minX, D = maxZ - minZ;
  const z = Float32Array.from(terrain.z);

  // Flatten the club platform so the model sits cleanly.
  const toI = (x) => ((x - minX) / W) * (G - 1);
  const toJ = (zz) => ((zz - minZ) / D) * (G - 1);
  const raw = (i, j) => z[Math.min(G - 1, Math.max(0, j)) * G + Math.min(G - 1, Math.max(0, i))];
  const bilerp = (x, zz) => {
    const fi = toI(x), fj = toJ(zz);
    const i = Math.floor(fi), j = Math.floor(fj), ti = fi - i, tj = fj - j;
    return (raw(i, j) * (1 - ti) + raw(i + 1, j) * ti) * (1 - tj) + (raw(i, j + 1) * (1 - ti) + raw(i + 1, j + 1) * ti) * tj;
  };
  const clubY = bilerp(CLUB.x, CLUB.z);
  const [fx0, fz0, fx1, fz1] = FLAT_RECT;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = minX + (i / (G - 1)) * W - CLUB.x, zz = minZ + (j / (G - 1)) * D - CLUB.z;
    const dx = Math.max(fx0 - x, 0, x - fx1), dz = Math.max(fz0 - zz, 0, zz - fz1);
    const k = THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 0, 10);
    z[j * G + i] = clubY * (1 - k) + z[j * G + i] * k;
  }
  { // altimetry bumps out at sea (seagrass, swell in the survey) are pushed under the waterline:
    // only land connected to the club stands above it
    const keep = new Uint8Array(G * G), stack = [];
    const c0 = Math.round(toJ(CLUB.z)) * G + Math.round(toI(CLUB.x));
    keep[c0] = 1; stack.push(c0);
    while (stack.length) {
      const k = stack.pop(), i = k % G, j = (k - i) / G;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= G || b >= G) continue;
        const k2 = b * G + a;
        if (!keep[k2] && z[k2] > 0.3) { keep[k2] = 1; stack.push(k2); }
      }
    }
    for (let k = 0; k < G * G; k++) if (!keep[k] && z[k] > -1.6) z[k] = Math.min(z[k], 0.3) - 1.9;
  }
  // The cabanon stands on its own level pad, at the height of its centre.
  const pad = { u: 35.42, v: 40.9 };
  pad.y = bilerp(CLUB.x + pad.u, CLUB.z + pad.v) + reliefAt(relief.banks, pad.u, pad.v);
  // Each court sits on a platform graded into the slope: level with its kerb for a metre and
  // a half, then easing down (or up) to the natural ground. The nearest court has the last word.
  let platforms = [];
  const graded = (x, zz, h) => {
    let sum = 0, level = 0, most = 0;
    for (const { f, y, r } of platforms) {
      const dx = x - f.c.x, dz = zz - f.c.y;
      if (dx * dx + dz * dz > r * r) continue;
      const co = Math.cos(f.ang), si = Math.sin(f.ang);
      const d = Math.hypot(Math.max(0, Math.abs(dx * co - dz * si) - f.W / 2), Math.max(0, Math.abs(dx * si + dz * co) - f.L / 2));
      const w = 1 - THREE.MathUtils.smoothstep(d, 1.5, 6.5), s = w / (1.0005 - w);
      sum += s; level += s * y; most = Math.max(most, w);
    }
    return most ? THREE.MathUtils.lerp(h, level / sum, most) : h;
  };
  const natural = (x, zz) => {
    const u = x - CLUB.x, v = zz - CLUB.z;
    let h = graded(x, zz, bilerp(x, zz) + reliefAt(relief.banks, u, v));
    h = THREE.MathUtils.lerp(pad.y, h, THREE.MathUtils.smoothstep(Math.max(Math.abs(u - pad.u) - 4.8, Math.abs(v - pad.v) - 3.7), 1.22, 3.4));
    // Cut the baked bank down to grade under both paths. Allow for the
    // 1.3 m grid spacing so no terrain triangles poke through the paving.
    const crossing = Math.max(14 - u, u - 21.6, Math.abs(v - ACCESS.z) - ACCESS.half);
    const walk = Math.max(18.82 - u, u - 20.5, -9 - v, v - 25.4);
    const link = Math.max(10 - u, u - 13, 15 - v, v - 25.4);
    const avenue = Math.max(10 - u, u - 60, Math.abs(v - 27.2) - 1.8);
    // The ways between the courts are bare ground, level enough to walk.
    const boules = Math.max(2.8 - u, u - 16.45, 30 - v, v - 34.6);
    const d = Math.min(crossing, walk, link, avenue, boules);
    const grade = d === boules ? -.047 : avenue < 2.45 ? walkGrade(u) - .03 : -.012;
    return THREE.MathUtils.lerp(clubY + grade, h, THREE.MathUtils.smoothstep(d, 1.22, 2.45));
  };

  let walks = false;
  const heightAt = (x, zz) => {
    const h = natural(x, zz);
    if (!walks) return h;
    let d = 9; // the courts keep their own level right up to the kerb
    for (const { f, r } of platforms) {
      const dx = x - f.c.x, dz = zz - f.c.y;
      if (dx * dx + dz * dz > r * r) continue;
      const co = Math.cos(f.ang), si = Math.sin(f.ang);
      d = Math.min(d, Math.hypot(Math.max(0, Math.abs(dx * co - dz * si) - f.W / 2), Math.max(0, Math.abs(dx * si + dz * co) - f.L / 2)));
    }
    return THREE.MathUtils.lerp(h, walkHeight(x, zz, h), THREE.MathUtils.smoothstep(d, .5, 1.7));
  };

  shareLevels(courts, heightAt);
  platforms = courts.map((f) => ({ f, y: footing(f, heightAt).y - .06, r: Math.hypot(f.W, f.L) / 2 + 6.5 }));
  gradeWalks(heightAt);
  walks = true;

  // The shoreline comes from the photos, not the altimetry: its 6 m grid cuts the coast in blobs.
  const drone = await sturdy('assets/aerial.jpg', (u) => new THREE.TextureLoader().loadAsync(u));
  drone.colorSpace = THREE.SRGBColorSpace;
  drone.anisotropy = ortho.anisotropy;
  // The pine floor: grit, pebbles and fallen needles (tools/bandol-nature.py), 2.4 m a tile.
  const [floorMap, floorNormal] = ['diff', 'nor'].map((k) => {
    const t = new THREE.TextureLoader().load(`assets/pine/pinede_${k}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = ortho.anisotropy;
    if (k === 'diff') t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  const shore = photoSea(ortho.image, drone.image, 384);
  const seaAt = (x, zz) => {
    if (bilerp(x, zz) > 4) return -1; // a dark road up on the hill is not water
    const i = Math.min(shore.N - 1, Math.max(0, Math.floor(((x - minX) / W) * shore.N)));
    const j = Math.min(shore.N - 1, Math.max(0, Math.floor(((zz - minZ) / D) * shore.N)));
    return shore.sea[j * shore.N + i] ? shore.dist[j * shore.N + i] * (W / shore.N) : -1;
  };

  // --- Terrain surface: orthophoto, vivid at the club, muted further out ----
  // A finer mesh than the altimetry, so the ground can step down exactly where the photos show water.
  const S = 300;
  const geo = new THREE.PlaneGeometry(W, D, S, S);
  geo.rotateX(-Math.PI / 2);
  geo.translate(minX + W / 2, 0, minZ + D / 2);
  const p = geo.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), zz = p.getZ(k), d = seaAt(x, zz);
    const h = heightAt(x, zz);
    p.setY(k, d >= 0 ? Math.min(h, SEA - 0.12 - Math.min(1.6, d * 0.15)) : Math.max(h, SEA + 0.06));
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({ map: ortho, roughness: 0.95, metalness: 0 });
  const tarmac = tarmacMap();
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uFocus = { value: new THREE.Vector2(CLUB.x + 5, CLUB.z + 10) };
    sh.uniforms.uGrade = mat.userData.grade;
    sh.uniforms.uDrone = { value: drone };
    sh.uniforms.uTreeShade = { value: contacts };
    sh.uniforms.uSoil = { value: relief.soil || ortho };
    sh.uniforms.uSoilGrain = { value: pbrSet('gravel').map };
    sh.uniforms.uFloor = { value: floorMap };
    sh.uniforms.uFloorN = { value: floorNormal };
    sh.uniforms.uTarmac = { value: tarmac };
    sh.uniforms.uAsphalt = { value: pbrSet('asphalt').map };
    sh.uniforms.uAsphaltN = { value: pbrSet('asphalt').normalMap };
    sh.uniforms.uDroneMix = mat.userData.droneMix;
    sh.uniforms.uDX = { value: new THREE.Vector3(...DRONE_X) };
    sh.uniforms.uDY = { value: new THREE.Vector3(...DRONE_Y) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW;
        uniform vec2 uFocus;
        uniform float uGrade;
        uniform sampler2D uDrone, uSoil, uSoilGrain, uTreeShade, uFloor, uFloorN, uTarmac, uAsphalt, uAsphaltN;
        vec3 floorBump = vec3(0.);
        uniform float uDroneMix;
        uniform vec3 uDX, uDY;
        ${WEAR}
        float tHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float tNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(tHash(i), tHash(i + vec2(1, 0)), f.x), mix(tHash(i + vec2(0, 1)), tHash(i + vec2(1, 1)), f.x), f.y);
        }`)
      .replace('#include <map_fragment>', `
        // Drone survey over the club, laid on top of IGN with a soft edge.
        vec2 po = vec2(vMapUv.x, 1.0 - vMapUv.y) * vec2(textureSize(map, 0));
        vec2 pd = vec2(dot(uDX, vec3(po, 1.0)), dot(uDY, vec3(po, 1.0)));
        const vec2 dsz = vec2(2000., 1109.);
        vec2 edge = min(pd, dsz - pd);
        float dm = smoothstep(0.0, 60.0, min(edge.x, edge.y)) * uDroneMix;
        // A full drone pixel hides all nine IGN taps. Only pay for the
        // sharpened orthophoto in the transition band or outside the flight.
        vec3 tex = vec3(0.);
        if (dm < 1.) {
          // The IGN photo, graded the way a good map app shows it: haze lifted, edges sharpened,
          // a little more contrast and colour. Done here rather than in the file, so the source stays as surveyed.
          vec2 tx = 1.0 / vec2(textureSize(map, 0));
          vec3 s0 = sqrt(texture2D(map, vMapUv).rgb);
          vec3 nb = (sqrt(texture2D(map, vMapUv + vec2(tx.x, 0.0)).rgb) + sqrt(texture2D(map, vMapUv - vec2(tx.x, 0.0)).rgb)
                     + sqrt(texture2D(map, vMapUv + vec2(0.0, tx.y)).rgb) + sqrt(texture2D(map, vMapUv - vec2(0.0, tx.y)).rgb)) * 0.25;
          vec3 wide = (sqrt(texture2D(map, vMapUv + tx * vec2( 3.0,  3.0)).rgb) + sqrt(texture2D(map, vMapUv + tx * vec2(-3.0,  3.0)).rgb)
                     + sqrt(texture2D(map, vMapUv + tx * vec2( 3.0, -3.0)).rgb) + sqrt(texture2D(map, vMapUv + tx * vec2(-3.0, -3.0)).rgb)) * 0.25;
          vec3 s = s0 + (s0 - nb) * 0.55 + (s0 - wide) * 0.22;
          s = clamp((s - 0.035) / 0.95, 0.0, 1.0);
          s = mix(s, s * s * (3.0 - 2.0 * s), 0.3);
          float sl = dot(s, vec3(0.299, 0.587, 0.114));
          s = mix(vec3(sl), s, 1.16);
          s *= vec3(0.97, 1.0, 0.995); // a touch less red, matched to the drone reference
          float veg = smoothstep(0.0, 0.06, s.g - max(s.r, s.b) * 0.97) * (1.0 - smoothstep(0.35, 0.6, sl));
          s = mix(s, s * vec3(0.92, 1.02, 0.94), veg * 0.5);
          // Beyond the aerial, carry its contrast and warmer land on over the IGN photo.
          s = clamp((s - .455) * 1.16 + vec3(.462, .466, .395), 0.0, 1.0);
          tex = clamp(mix(s0, s, uGrade), 0.0, 1.0); tex *= tex;
        }
        if (dm > 0.0) tex = mix(tex, texture2D(uDrone, vec2(pd.x / dsz.x, 1.0 - pd.y / dsz.y)).rgb, dm);

        // Under the pines the aerial shows crowns. They stand in 3D now, so the
        // ground below them reads as shaded litter. Open ground keeps its colour.
        vec3 root = sqrt(max(tex, vec3(0.)));
        float crown = smoothstep(.02, .09, root.g - max(root.r, root.b * 1.12));
        crown *= uGrade;
        vec2 q = vW.xz - uFocus + vec2(5.0, 10.0);
        float foot = length(fwidth(vW.xz));
        float near_w = (1.0 - smoothstep(.05, .29, foot)) * uGrade;
        float dry = tNoise(q * 1.53 + 9.1);
        vec3 litter = vec3(.148, .118, .076) * (.72 + .56 * tNoise(q * .37 + 3.7));
        tex = mix(tex, litter + tex * .34 * (1. - near_w), crown * mix(.74, 1., near_w));
        // The photograph's own tree shadows, lifted where the 3D casts its own.
        float dim = 1. - smoothstep(.02, .085, dot(tex, vec3(.3, .59, .11)));
        tex = mix(tex, tex * 1.6 + vec3(.03, .026, .02), dim * .6 * uGrade);

        // Blend the registered Blender soil back into the photograph along
        // the road, the pine belt and the east edge of the perimeter hedge.
        float rx = min(0.0, q.x - 13.0);
        float road = -20.3 - .006 * rx * rx;
        float jitter = (tNoise(q * .45) - .5) * 1.5;
        float w = smoothstep(-54.0, -30.0, q.x + jitter) * (1.0 - smoothstep(17.0, 19.0, q.x + jitter));
        w *= smoothstep(road - 1.0, road + 5.0, q.y + jitter) * (1.0 - smoothstep(30.0, 46.0, q.y + jitter));
        vec2 suv = vec2(q.x + 60.0, 80.0 - q.y) / 120.0;
        vec3 soil = texture2D(uSoil, suv).rgb;
        vec3 grit = texture2D(uSoilGrain, q * .43).rgb;
        float grain = clamp(dot(grit, vec3(.75, 1.1, .62)) + .32, .48, 1.45);
        soil *= (1.0 + .37 * (dry - .5)) * mix(1.0, grain, .3 * near_w);
        // Up close, stones and grit carry the detail the photograph runs out of.
        // The soil's own relief stays; its hue follows the open ground of the aerial.
        float sl0 = dot(soil, vec3(.3, .59, .11));
        vec3 sandy = mix(soil, vec3(.43, .335, .245) * (sl0 / .11 * .5 + .42), .62);
        // Between the courts, a walker sees packed sand, not the photograph's soft shadows.
        float grounds = near_w * (1. - smoothstep(66., 84., q.x)) * smoothstep(-60., -46., q.x)
          * smoothstep(road + 5., road + 8., q.y) * (1. - smoothstep(58., 74., q.y));
        float lit = dot(tex, vec3(.3, .59, .11));
        float shade = (1. - smoothstep(.09, .27, lit)) * (1. - crown);
        vec3 packed = vec3(.405, .318, .232) * (.8 + .34 * tNoise(q * .21 + 5.3)) * (.9 + .2 * dry);
        tex = mix(tex, packed, grounds * max(shade * .94, .46 * (1. - crown)));
        tex *= (1.0 + .23 * near_w * (dry - .5)) * mix(1.0, grain, .22 * near_w);
        tex = mix(tex, sandy, w * uGrade * ${relief.soil ? '1.0' : '0.0'} * mix(.55, 1., max(near_w, crown)));
        // Signed distances in metres, measured from the 10 m survey grid.
        // Paint the crossing, path and kerbs onto this one surface.
        float aa = max(foot * .6, .012);
        float street = (q.y - road) * inversesqrt(1.0 + .000144 * rx * rx);
        float zone = smoothstep(-49., -30., q.x) * (1. - smoothstep(24., 40., q.x));
        float ribbon = (1. - smoothstep(5.8, 7., abs(street))) * zone;
        float tarmac = 1. - smoothstep(4.15-aa, 4.15+aa, abs(street));
        float entry = max(abs(q.x - 11.58) - 2.31, abs(q.y + 12.6) - 4.66);
        float path = 1. - smoothstep(-aa, aa, entry);
        float gutter = 1. - smoothstep(.085, .085+aa, abs(abs(street)-4.17));
        float crosswalk = min(abs(q.x-10.5), abs(q.x+11.7));
        float stripe = (1. - smoothstep(1.34, 1.34+aa, crosswalk)) *
          (1. - smoothstep(.21, .21+aa, abs(fract(street+.5)-.5))) *
          (1. - smoothstep(3.4, 3.4+aa, abs(street)));
        vec3 asphalt = vec3(.166, .16, .151) * (1.0 + .22*(dry-.5));
        vec3 paving = mix(vec3(.42, .383, .317), asphalt, tarmac);
        paving = mix(paving, vec3(.59, .565, .516), max(stripe,gutter));
        tex = mix(tex, paving * mix(1., grain, .38), ribbon * uGrade);
        path *= smoothstep(3.95, 3.95 + aa, street); // the entrance stops at the kerb, clear of the crossing
        tex = mix(tex, asphalt * .89, path * uGrade);
        ${TARMAC_PAINT}
        // Needles, pebbles and grit, in colour and in relief. Two turned copies trade places slowly.
        float bareGround = near_w * (1. - max(lane, max(ribbon, path)));
        if (bareGround > .002) {
          mat2 turn = mat2(.788, .616, -.616, .788);
          vec2 fa = q / 2.4, fb = turn * q / 2.4 + .37;
          float swap = smoothstep(.36, .64, tNoise(q * .23 + 8.4));
          vec2 ax = dFdx(fa), ay = dFdy(fa), bx = dFdx(fb), by = dFdy(fb);
          vec3 litterTone = mix(textureGrad(uFloor, fa, ax, ay).rgb, textureGrad(uFloor, fb, bx, by).rgb, swap) / vec3(.345, .262, .181);
          tex *= mix(vec3(1.), litterTone, bareGround * .92);
          vec2 na = textureGrad(uFloorN, fa, ax, ay).xy * 2. - 1., nb2 = (textureGrad(uFloorN, fb, bx, by).xy * 2. - 1.) * turn;
          vec2 tilt = mix(na, nb2, swap) * bareGround * 1.35;
          floorBump = vec3(tilt.x, 0., tilt.y);
        }
        if (lane * near_w > .002) {
          vec2 rough = texture2D(uAsphaltN, vW.xz / 1.6).xy * 2. - 1.;
          floorBump += vec3(rough.x, 0., -rough.y) * lane * near_w * 1.1;
        }
        diffuseColor.rgb *= tex;
        float fd = distance(vW.xz, uFocus);
        float focus = 1.0 - smoothstep(80.0, 210.0, fd);
        float lum = dot(diffuseColor.rgb, vec3(0.299,0.587,0.114));
        vec3 muted = mix(vec3(lum), diffuseColor.rgb, 0.74) * 0.9;
        diffuseColor.rgb = mix(muted, diffuseColor.rgb * 1.05, focus);
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float route = max(lane, max(path, ribbon * tarmac));
        vec2 margin = min(suv, 1. - suv);
        float ambient = texture2D(uTreeShade, suv).r;
        diffuseColor.rgb *= mix(1., ambient, (1. - maquette) * smoothstep(.0, .055, min(margin.x, margin.y)));
        roughnessFactor -= .16 * route;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normal + (viewMatrix * vec4(floorBump * (1. - maquette), 0.)).xyz);`);
  };
  mat.customProgramCacheKey = () => 'terrain-tarmac2';
  mat.userData.droneMix = { value: 1 }; // 0 hides the drone survey
  mat.userData.grade = { value: 1 }; // 0 shows the photo as delivered
  mat.userData.clay = { color: [.62, .603, .558], amt: .96 };
  mat.addEventListener('dispose', () => relief.soil?.dispose());
  const ground = new THREE.Mesh(geo, mat);
  ground.receiveShadow = true;
  ground.name = 'terrain';
  mat.userData.dots = 'ground'; mat.alphaToCoverage = true; // the edge dots keep smooth outlines
  ground.renderOrder = 20; // let the building and courts occlude the survey first
  scene.add(ground);

  // Sea depth is estimated from the photographed shoreline, shelving
  // about one metre per 4.5 m offshore. Keep the actual seabed patterns.
  const N = shore.N, cell = W / N, dist = shore.dist;
  const land = shore.sea.map((v) => 1 - v);
  const half = new Uint16Array(N * N);
  for (let k = 0; k < N * N; k++) {
    const ground = land[k] ? 2 : -Math.min(30, dist[k] * cell / 4.5);
    half[k] = THREE.DataUtils.toHalfFloat(ground);
  }
  const depthTex = new THREE.DataTexture(half, N, N, THREE.RedFormat, THREE.HalfFloatType);
  depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter;
  depthTex.needsUpdate = true;
  const wn = waterNormal();
  const uTime = { value: 0 };
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D, 220, 220).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0xffffff, transparent: true, opacity: 1, roughness: 0.17, metalness: 0.0,
      normalMap: wn, normalScale: new THREE.Vector2(.125, .125), depthWrite: false, envMapIntensity: 0.22,
    })
  );
  const wm = water.material;
  wm.userData.uTime = uTime;
  wm.userData.dots = 'sea';
  // These shader-only textures do not occur in standard material slots.
  wm.addEventListener('dispose', () => { depthTex.dispose(); drone.dispose(); });
  wm.userData.clay = { color: [0.66, 0.76, 0.84], amt: 0.85 };
  const uBox = { value: new THREE.Vector4(minX, minZ, W, D) };
  wm.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime, uBox, uDepth: { value: depthTex }, uSea: { value: SEA }, uOrtho: { value: ortho }, uDrone: { value: drone },
      uDX: { value: new THREE.Vector3(...DRONE_X) }, uDY: { value: new THREE.Vector3(...DRONE_Y) } });
    const decl = `uniform float uTime; uniform vec4 uBox; uniform sampler2D uDepth; uniform float uSea;
      varying vec2 vSea;
      float seaDepth(vec2 p) { vec2 uv = (p - uBox.xy) / uBox.zw; return max(0.0, uSea - texture2D(uDepth, uv).r); }
      // sum of directional swells; returns height, writes the slope
      float swell(vec2 p, float t, out vec2 grad) {
        vec2 d1 = normalize(vec2(0.55, 0.83)), d2 = normalize(vec2(-0.3, 0.95)), d3 = normalize(vec2(0.9, 0.42)), d4 = normalize(vec2(-0.8, 0.6));
        float k1 = 0.21, k2 = 0.33, k3 = 0.57, k4 = 0.93;
        float a1 = .072, a2 = .048, a3 = .024, a4 = .014;
        float f1 = dot(p, d1) * k1 + t * 1.44, f2 = dot(p, d2) * k2 + t * 1.80, f3 = dot(p, d3) * k3 + t * 2.36, f4 = dot(p, d4) * k4 + t * 3.02;
        grad = d1 * (a1 * k1 * cos(f1)) + d2 * (a2 * k2 * cos(f2)) + d3 * (a3 * k3 * cos(f3)) + d4 * (a4 * k4 * cos(f4));
        return a1 * sin(f1) + a2 * sin(f2) + a3 * sin(f3) + a4 * sin(f4);
      }
    `;
    sh.vertexShader = decl + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `
        vec2 seaP = (modelMatrix * vec4(position, 1.0)).xz;
        float seaD = seaDepth(seaP);
        // The wide view resolves the cove, not individual swell fronts.
        float farView = smoothstep(75., 275., distance(cameraPosition.xz, seaP) + abs(cameraPosition.y));
        float seaAmp = smoothstep(.15, 6., seaD) * mix(1., .18, farView);
        vec2 seaG;
        vec2 bend = 1.55 * sin(seaP.yx * vec2(.073, .057) + uTime * .13);
        float seaH = swell(seaP + bend, uTime, seaG) * seaAmp;
        seaG += seaG.yx * 1.55 * vec2(.057, .073) * cos(seaP.xy * vec2(.057, .073) + uTime * .13);
        vec3 objectNormal = normalize(vec3(-seaG.x * seaAmp, 1.0, -seaG.y * seaAmp));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
        #endif`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position); transformed.y += seaH; vSea = seaP;`);
    sh.fragmentShader = `uniform float uTime; uniform sampler2D uDepth; uniform vec4 uBox; uniform float uSea; uniform sampler2D uOrtho, uDrone; uniform vec3 uDX, uDY;\n    varying vec2 vSea;\n` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 sUv = (vSea - uBox.xy) / uBox.zw;
        float gH = texture2D(uDepth, sUv).r;
        if (gH > 1.2) discard; // land on the photos
        float shoreFade = 1.0 - smoothstep(-0.2, 1.2, gH);
        float fDepth = max(0.0, uSea - gH);
        // Gravity ripples travel at different speeds across the cove.
        // Rotate each sampled gradient back into the world XZ frame.
        mat2 wind = mat2(.28, .96, -.96, .28);
        mat2 crossWind = mat2(-.6, .8, -.8, -.6);
        vec2 p = vSea * wind;
        vec2 q = vSea * crossWind;
        vec2 a = texture2D(normalMap, (p + vec2(1.37, .16) * uTime) / 18.).rg * 2. - 1.;
        vec2 b = texture2D(normalMap, (q + .09*a + vec2(.83, -.12) * uTime) / 7.3).rg * 2. - 1.;
        vec2 c = texture2D(normalMap, (p + .057*b + vec2(.48, .08) * uTime) / 2.85).rg * 2. - 1.;
        vec2 slopes = (wind * (a + .66*c) + crossWind * (.54*b)) * normalScale
                    * mix(.38, 1., smoothstep(.0, 3., fDepth));
        // A refracted sample of the aerial survey anchors the rocky patches
        // in place under the waves. Suppress highlights baked into the image.
        vec2 bed = sUv + slopes * min(fDepth, 3.) * .56 / uBox.zw;
        vec2 po = bed * vec2(textureSize(uOrtho, 0));
        vec3 pc = texture(uOrtho, vec2(bed.x, 1. - bed.y), .6).rgb;
        vec2 pd = vec2(dot(uDX, vec3(po, 1.0)), dot(uDY, vec3(po, 1.0)));
        const vec2 dsz = vec2(2000., 1109.); vec2 de = min(pd, dsz - pd);
        float dmx = smoothstep(0.0, 60.0, min(de.x, de.y));
        if (dmx > 0.0) pc = mix(pc, texture(uDrone, vec2(pd.x / dsz.x, 1.0 - pd.y / dsz.y), .45).rgb, dmx);
        float rock = smoothstep(.012, .13, dot(pc, vec3(.23,.62,.15)));
        vec3 bottom = mix(vec3(.038,.145,.109), vec3(.52,.53,.31), rock);
        // Red light attenuates first. The longer the path through water,
        // the less of the bottom and the more blue scattering is visible.
        float pathLength = fDepth * (1. + .06 * (a.x + b.y));
        vec3 through = exp(-vec3(.93,.47,.32) * pathLength);
        vec3 body = mix(vec3(.012,.285,.345), vec3(.008,.076,.205), 1.-exp(-pathLength*.19));
        // Retain the broad, darker seagrass beds visible off the point.
        vec3 offshore = texture(uOrtho, vec2(sUv.x, 1. - sUv.y), 3.5).rgb;
        body *= mix(.85, 1.19, smoothstep(.003, .065, offshore.g));
        float focus = smoothstep(.15,.72, a.y - b.x + .36*c.y);
        bottom *= .95 + .42 * focus;
        diffuseColor.rgb = mix(body, bottom, through);
        // The aerial already shows the water as it is: deep teal, pale rock near
        // the coast, seagrass off the point. Let it set the colour of the sea.
        vec3 seen = mix(vec3(.0042, .0245, .034), texture(uDrone, vec2(pd.x / dsz.x, 1.0 - pd.y / dsz.y), 1.2).rgb, dmx);
        seen = min(seen, vec3(.3)) * vec3(1.75, 1.95, 1.95) * (.94 + .3 * focus * exp(-.2 * fDepth));
        diffuseColor.rgb = mix(diffuseColor.rgb * .62, seen, .76);
        diffuseColor.a = shoreFade * mix(.33, .99, smoothstep(.0, 2.2, fDepth));`)
      .replace('#include <normal_fragment_maps>', `
        vec3 ripple = mat3(viewMatrix) * vec3(slopes.x, 0., slopes.y);
        normal = normalize(normal + ripple * (1. - maquette));
        // Broaden unresolved highlights instead of flickering at a distance.
        roughnessFactor += .11 * smoothstep(.04, .38, length(fwidth(vSea)));`)
      .replace('#include <opaque_fragment>', `
        vec3 eye = normalize(vViewPosition);
        vec3 reflected = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
        float grazing = pow(1. - clamp(dot(eye, normal), 0., 1.), 5.);
        vec3 sky = mix(vec3(.72,.89,1.13), vec3(.105,.36,.86), 1. - exp(-4. * max(0., reflected.y)));
        float fresnel = (.021 + .5 * grazing) * (1. - maquette); // a rippled sea mirrors about half of what a flat one does
        outgoingLight = mix(outgoingLight, sky, fresnel);
        diffuseColor.a = mix(diffuseColor.a, shoreFade, fresnel);
        #include <opaque_fragment>`);
  };
  wm.customProgramCacheKey = () => 'sea6';
  water.position.set(minX + W / 2, SEA, minZ + D / 2);
  water.receiveShadow = true;
  scene.add(water);

  // --- The edge of the model: no block, the ground and the sea end in fine dots (reveal.js) ---
  reveal.uBorder.value.set(minX, minZ, maxX, maxZ);

  // --- Neighbours: quiet volumetric massing from IGN BD TOPO ------------------
  const neighbours = buildNeighbours(buildings, { minX, minZ, maxX, maxZ, heightAt });
  scene.add(neighbours);

  // --- Pines ------------------------------------------------------------------
  const { pines, shade } = await buildPines({ minX, minZ, W, D, heightAt, avoid });
  scene.add(pines, shade);
  const nature = buildNature({ plain: neighbourMaterial(), ortho, drone, minX, minZ, W, D, heightAt, seaAt, avoid, buildings, DX: DRONE_X, DY: DRONE_Y, DW: DRONE_W });
  scene.add(nature);
  const contacts = treeShade(pines);
  mat.addEventListener('dispose', () => contacts.dispose());

  return { heightAt, clubY, water, ground, groundGeo: geo, neighbours, pines, shade, nature, shore, extent: { minX, minZ, maxX, maxZ } };
}

// Walls up to the eave, then a roof lofted to an inset ridge outline: reads as hipped or flat
// at architectural-model scale. Plain opaque volumes in one neutral off-white, no colour, windows
// or roof photo (Jules), so the club house stays the subject.

function buildNeighbours(list, { minX, minZ, maxX, maxZ, heightAt }) {
  const inside = (x, zz) => x > minX + 2 && x < maxX - 2 && zz > minZ + 2 && zz < maxZ - 2;
  const geos = [];
  for (const b of list) {
    let pts = b.pts.slice(0, -1);
    if (pts.length < 3 || !pts.every(([x, zz]) => inside(x, zz))) continue;
    const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length, cz = pts.reduce((a, q) => a + q[1], 0) / pts.length;
    if (Math.hypot(cx - CLUB.x, cz - CLUB.z) < 14) continue; // the club house is modelled in detail
    let area = 0;
    for (let k = 0; k < pts.length; k++) { const [a, c] = pts[k], [d, e] = pts[(k + 1) % pts.length]; area += a * e - d * c; }
    if (area < 0) pts = pts.reverse();
    area = Math.abs(area / 2);
    if (area < 6) continue;

    const ground = Math.min(...pts.map(([x, zz]) => heightAt(x, zz)));
    const zmin = b.zmin ?? ground;
    let eave = b.roofMin != null ? b.roofMin - zmin : (b.h || 6);
    let ridge = b.roofMax != null ? b.roofMax - zmin : eave;
    eave = THREE.MathUtils.clamp(eave, 2.4, 30);
    ridge = THREE.MathUtils.clamp(Math.max(ridge, eave), eave, eave + 6);
    if (b.roofMin == null && b.roofMax != null) eave = Math.max(2.4, ridge - Math.min(2.6, Math.sqrt(area) * 0.25));
    const pitched = ridge - eave > 0.6;
    const yE = ground + eave, yR = ground + ridge;

    // Every outline is taken round its corners, and the eave and ridge are eased in small steps,
    // so light turns over the edges instead of breaking on them.
    const span = Math.sqrt(area), soft = Math.min(.75, span * .09);
    const rings = [[yE - soft, 0]];
    for (let k = 1; k <= 4; k++) { const a = k / 4 * Math.PI / 2; rings.push([yE - soft + soft * Math.sin(a), soft * (1 - Math.cos(a))]); }
    const base = roundOutline(pts, soft * 1.5), n = base.length;
    const xyz = [], idx = [];
    const ring = (y, f) => { for (const [x, zz] of base) xyz.push(cx + (x - cx) * f, y, cz + (zz - cz) * f); };
    const inset = (d) => 1 - d / (span * .5);
    // The foot of the wall flares out into the ground, following it round the house.
    const foot = [[.6, -.2], [.3, .06], [.1, .24], [0, .6]];
    for (const [out, up] of foot) for (let k = 0; k < n; k++) {
      const [x, zz] = base[k], a = base[(k + n - 1) % n], b2 = base[(k + 1) % n];
      const tx = b2[0] - a[0], tz = b2[1] - a[1], l = Math.hypot(tx, tz) || 1;
      xyz.push(x + tz / l * out, Math.min(heightAt(x, zz) + up, yE - soft - .1), zz - tx / l * out);
    }
    for (const [y, d] of rings) ring(y, inset(d));
    let count = foot.length + rings.length;
    if (pitched) {
      const f0 = inset(soft), rise = yR - yE;
      for (const [t, h] of [[.25, .27], [.5, .54], [.75, .79], [.88, .905], [.96, .97], [1.06, 1]]) { ring(yE + rise * h, f0 + (.42 - f0) * t); count++; }
    }
    for (let r = 0; r < count - 1; r++) for (let k = 0; k < n; k++) {
      const a = r * n + k, b2 = r * n + (k + 1) % n; idx.push(a, b2 + n, b2, a, a + n, b2 + n);
    }
    const last = (count - 1) * n;
    for (const [a, b2, c] of THREE.ShapeUtils.triangulateShape(base.map(([x, zz]) => new THREE.Vector2(x, zz)), [])) {
      const [p, q, r] = [base[a], base[b2], base[c]];
      const up = (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]) > 0; // every cap face looks at the sky
      idx.push(last + a, last + (up ? b2 : c), last + (up ? c : b2));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const reach = Math.max(...pts.map(([x, zz]) => Math.hypot(x - cx, zz - cz))), house = new Float32Array(xyz.length / 3 * 4);
    for (let k = 0; k < house.length; k += 4) house.set([cx, cz, reach, yR], k);
    g.setAttribute('house', new THREE.BufferAttribute(house, 4));
    geos.push(g);
  }
  const merged = mergeGeometries(geos);
  const mesh = new THREE.Mesh(merged, neighbourMaterial(true));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = 'neighbours';
  const grp = new THREE.Group();
  grp.add(mesh);
  grp.name = 'neighbours';
  return grp;
}

// A footprint with its corners rounded: each corner becomes a short curve, long walls get points
// near their ends so the shading stays flat in between.
function roundOutline(pts, r) {
  const out = [], n = pts.length;
  for (let k = 0; k < n; k++) {
    const p = pts[k], a = pts[(k + n - 1) % n], b = pts[(k + 1) % n];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1, lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const da = Math.min(r, la * .3), db = Math.min(r, lb * .3);
    const A = [p[0] + (a[0] - p[0]) / la * da, p[1] + (a[1] - p[1]) / la * da], B = [p[0] + (b[0] - p[0]) / lb * db, p[1] + (b[1] - p[1]) / lb * db];
    for (let i = 0; i <= 4; i++) { const t = i / 4, u = 1 - t; out.push([u * u * A[0] + 2 * u * t * p[0] + t * t * B[0], u * u * A[1] + 2 * u * t * p[1] + t * t * B[1]]); }
  }
  return out;
}

// Fully matte, with less sky reflected, so only light and shade give the volumes their shape.
function neighbourMaterial(clears = false) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directSpecular *= 0.25; reflectedLight.indirectSpecular *= 0.3;`);
    if (!clears) return;
    sh.uniforms.uSight = sight;
    sh.vertexShader = HOUSE_SIGHT + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvClear = clearHouse();');
    sh.fragmentShader = GRAIN + 'varying float vClear;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vClear > 0. && grain() >= 1. - vClear) discard;');
  };
  mat.customProgramCacheKey = () => 'neighbours-plain' + clears;
  return mat;
}

// Sea or land, read off the photos on an N x N grid: the drone survey where it reaches, IGN around it.
// Water is the blue-dominant colour; only water joined to the open sea counts (pools do not), and
// specks of glint inside the sea are absorbed. Returns the mask and each sea cell's distance to land.
function photoSea(oImg, dImg, N) {
  const read = (img) => {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    return { d: g.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
  };
  const O = read(oImg), Dr = read(dImg);
  const avg = (I, cx, cy, r) => {
    let R = 0, G = 0, B = 0, n = 0;
    for (let y = Math.round(cy - r); y <= Math.round(cy + r); y++) for (let x = Math.round(cx - r); x <= Math.round(cx + r); x++) {
      if (x < 0 || y < 0 || x >= I.w || y >= I.h) continue;
      const k = (y * I.w + x) * 4; R += I.d[k]; G += I.d[k + 1]; B += I.d[k + 2]; n++;
    }
    return [R / n, G / n, B / n];
  };
  const wet = new Uint8Array(N * N), deep = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const px = ((i + 0.5) / N) * O.w, py = ((j + 0.5) / N) * O.h;
    const dx = DRONE_X[0] * px + DRONE_X[1] * py + DRONE_X[2], dy = DRONE_Y[0] * px + DRONE_Y[1] * py + DRONE_Y[2];
    const k = Dr.w / DRONE_W, air = dx > 10 && dy > 10 && dx < DRONE_W - 10 && dy < DRONE_H - 10;
    const [r, g, b] = air ? avg(Dr, dx * k, dy * k, 1.5 * k) : avg(O, px, py, 2);
    // the green shallows of the aerial are water too
    wet[j * N + i] = b - r > (air ? 8 : 14) && b > g * (air ? .7 : .8) && r + g + b < 430 ? 1 : 0;
    if (r + g + b < 230) deep[j * N + i] = 1;
  }
  const flood = (src, seeds, val) => { // cells equal to val reachable from the seeds
    const out = new Uint8Array(N * N), st = [];
    for (const k of seeds) if (src[k] === val && !out[k]) { out[k] = 1; st.push(k); }
    while (st.length) {
      const k = st.pop(), i = k % N, j = (k - i) / N;
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        if (a < 0 || b < 0 || a >= N || b >= N) continue;
        const k2 = b * N + a;
        if (src[k2] === val && !out[k2]) { out[k2] = 1; st.push(k2); }
      }
    }
    return out;
  };
  const border = [];
  for (let t = 0; t < N; t++) border.push(t, (N - 1) * N + t, t * N, t * N + N - 1);
  const sea = flood(wet, border.filter((k) => deep[k]), 1);
  { // land specks under 20 m² inside the sea are glints or foam
    const seen = new Uint8Array(N * N);
    for (let k = 0; k < N * N; k++) {
      if (sea[k] || seen[k]) continue;
      const blob = [k], st = [k]; seen[k] = 1;
      while (st.length && blob.length < 400) {
        const q = st.pop(), i = q % N, j = (q - i) / N;
        for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
          if (a < 0 || b < 0 || a >= N || b >= N) continue;
          const q2 = b * N + a;
          if (!sea[q2] && !seen[q2]) { seen[q2] = 1; st.push(q2); blob.push(q2); }
        }
      }
      if (blob.length < 20) for (const q of blob) sea[q] = 1;
    }
  }
  { // one majority pass smooths the pixel steps
    const s2 = sea.slice();
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      let n = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) n += sea[(j + b) * N + i + a];
      s2[j * N + i] = n >= 5 ? 1 : 0;
    }
    sea.set(s2);
  }
  const dist = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) dist[k] = sea[k] ? 1e9 : 0;
  const relax = (k, k2, c) => { if (dist[k2] + c < dist[k]) dist[k] = dist[k2] + c; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i;
    if (i > 0) relax(k, k - 1, 1); if (j > 0) relax(k, k - N, 1);
    if (i > 0 && j > 0) relax(k, k - N - 1, 1.414); if (i < N - 1 && j > 0) relax(k, k - N + 1, 1.414);
  }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) {
    const k = j * N + i;
    if (i < N - 1) relax(k, k + 1, 1); if (j < N - 1) relax(k, k + N, 1);
    if (i < N - 1 && j < N - 1) relax(k, k + N + 1, 1.414); if (i > 0 && j < N - 1) relax(k, k + N - 1, 1.414);
  }
  for (let k = 0; k < N * N; k++) if (dist[k] > 1e8) dist[k] = N; // a frame with no land at all
  return { N, sea, dist };
}
