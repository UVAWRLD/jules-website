import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ACCESS, walkGrade, CLUB, FLAT_RECT } from './config.js';
import { waterNormal } from './textures.js';
import { pbrSet } from './materials.js';
import { buildPines } from './pines.js';

const BASE = -16; // bottom of the diorama slab
const SEA = 0.12; // waterline
// IGN photo pixel -> drone survey pixel, fitted on the six tennis courts (residuals under 1 px)
const DRONE_X = [-0.54465, -0.3649, 1825.66672], DRONE_Y = [0.36121, -0.54574, 680.24478];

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

export async function buildTerrain(scene, { ortho, terrain, buildings, avoid, survey = false, relief = {} }) {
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
  const heightAt = (x, zz) => {
    const u = x - CLUB.x, v = zz - CLUB.z;
    const h = bilerp(x, zz) + reliefAt(relief.banks, u, v);
    // Cut the baked bank down to grade under both paths. Allow for the
    // 1.3 m grid spacing so no terrain triangles poke through the paving.
    const crossing = Math.max(14 - u, u - 21.6, Math.abs(v - ACCESS.z) - ACCESS.half);
    const walk = Math.max(18.82 - u, u - 20.5, -9 - v, v - 25.4);
    const link = Math.max(10 - u, u - 13, 15 - v, v - 25.4);
    const avenue = Math.max(10 - u, u - 60, Math.abs(v - 27.2) - 1.8);
    const d = Math.min(crossing, walk, link, avenue);
    const grade = avenue < 2.45 ? walkGrade(u) - .075 : -.047;
    return THREE.MathUtils.lerp(clubY + grade, h, THREE.MathUtils.smoothstep(d, 1.22, 2.45));
  };

  // The shoreline comes from the photos, not the altimetry: its 6 m grid cuts the coast in blobs.
  // Retried like the materials' textures: a dropped request on a phone network left the loader at 92%.
  let drone;
  for (let k = 0; ; k++) {
    try { drone = await new THREE.TextureLoader().loadAsync('assets/drone.jpg'); break; } catch (e) { if (k >= 2) throw e; await new Promise((r) => setTimeout(r, 400 * (k + 1))); }
  }
  drone.colorSpace = THREE.SRGBColorSpace;
  drone.anisotropy = ortho.anisotropy;
  const shore = photoSea(ortho.image, drone.image, 384);
  const seaAt = (x, zz) => {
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
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uFocus = { value: new THREE.Vector2(CLUB.x + 5, CLUB.z + 10) };
    sh.uniforms.uGrade = mat.userData.grade;
    sh.uniforms.uDrone = { value: drone };
    sh.uniforms.uTreeShade = { value: contacts };
    sh.uniforms.uSoil = { value: relief.soil || ortho };
    sh.uniforms.uSoilGrain = { value: pbrSet('gravel').map };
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
        uniform sampler2D uDrone, uSoil, uSoilGrain, uTreeShade;
        uniform float uDroneMix;
        uniform vec3 uDX, uDY;
        float tHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float tNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(tHash(i), tHash(i + vec2(1, 0)), f.x), mix(tHash(i + vec2(0, 1)), tHash(i + vec2(1, 1)), f.x), f.y);
        }`)
      .replace('#include <map_fragment>', `
        // Drone survey over the club, laid on top of IGN with a soft edge.
        vec2 po = vec2(vMapUv.x, 1.0 - vMapUv.y) * vec2(textureSize(map, 0));
        vec2 pd = vec2(dot(uDX, vec3(po, 1.0)), dot(uDY, vec3(po, 1.0)));
        vec2 dsz = vec2(textureSize(uDrone, 0));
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
          tex = clamp(mix(s0, s, uGrade), 0.0, 1.0); tex *= tex;
        }
        if (dm > 0.0) tex = mix(tex, texture2D(uDrone, vec2(pd.x / dsz.x, 1.0 - pd.y / dsz.y)).rgb, dm);

        // Blend the registered Blender soil back into the photograph along
        // the road, the pine belt and the east edge of the perimeter hedge.
        vec2 q = vW.xz - uFocus + vec2(5.0, 10.0);
        float rx = min(0.0, q.x - 13.0);
        float road = -20.3 - .006 * rx * rx;
        float jitter = (tNoise(q * .45) - .5) * 1.5;
        float w = smoothstep(-54.0, -30.0, q.x + jitter) * (1.0 - smoothstep(17.0, 19.0, q.x + jitter));
        w *= smoothstep(road - 1.0, road + 5.0, q.y + jitter) * (1.0 - smoothstep(30.0, 46.0, q.y + jitter));
        vec2 suv = vec2(q.x + 60.0, 80.0 - q.y) / 120.0;
        vec3 soil = texture2D(uSoil, suv).rgb;
        float foot = length(fwidth(vW.xz));
        float near_w = (1.0 - smoothstep(.05, .29, foot)) * uGrade;
        vec3 grit = texture2D(uSoilGrain, q * .43).rgb;
        float grain = clamp(dot(grit, vec3(.75, 1.1, .62)) + .32, .48, 1.45);
        float dry = tNoise(q * 1.53 + 9.1);
        soil *= (1.0 + .37 * (dry - .5)) * mix(1.0, grain, .74 * near_w);
        tex = mix(tex * (1.0 + .23 * near_w * (dry - .5)), soil, w * uGrade * ${relief.soil ? '1.0' : '0.0'});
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
        tex = mix(tex, asphalt * .89, path * uGrade);
        diffuseColor.rgb *= tex;
        float fd = distance(vW.xz, uFocus);
        float focus = 1.0 - smoothstep(60.0, 180.0, fd);
        float lum = dot(diffuseColor.rgb, vec3(0.299,0.587,0.114));
        vec3 muted = mix(vec3(lum), diffuseColor.rgb, 0.3) * vec3(1.02, 0.98, 0.93) * 0.72;
        diffuseColor.rgb = mix(muted, diffuseColor.rgb * 1.05, focus);
        vec2 g = abs(fract(vW.xz / 10.0 - 0.5) - 0.5) / fwidth(vW.xz / 10.0);
        float line = 1.0 - min(min(g.x, g.y), 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.95, 0.85), line * 0.07 * (1.0 - focus * 0.6));
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float route = max(path, ribbon * tarmac);
        vec2 margin = min(suv, 1. - suv);
        float ambient = texture2D(uTreeShade, suv).r;
        diffuseColor.rgb *= mix(1., ambient, (1. - maquette) * smoothstep(.0, .055, min(margin.x, margin.y)));
        roughnessFactor -= .16 * route;`);
  };
  mat.customProgramCacheKey = () => 'terrain-focus-drone';
  mat.userData.droneMix = { value: 1 }; // 0 hides the drone survey
  mat.userData.grade = { value: 1 }; // 0 shows the photo as delivered
  mat.userData.clay = { color: [.62, .603, .558], amt: .96 };
  mat.addEventListener('dispose', () => relief.soil?.dispose());
  const ground = new THREE.Mesh(geo, mat);
  ground.receiveShadow = true;
  ground.name = 'terrain';
  ground.renderOrder = 20; // let the building and courts occlude the survey first
  scene.add(ground);

  // --- Slab sides (cut-earth look) ----------------------------------------
  const edges = [(t) => [t, 0], (t) => [G - 1, t], (t) => [G - 1 - t, G - 1], (t) => [0, G - 1 - t]];
  const pos = [], col = [];
  const top = new THREE.Color(0x4f3d2e), bot = new THREE.Color(0x0f0d0b);
  for (const e of edges) for (let t = 0; t < G - 1; t++) {
    const [i0, j0] = e(t), [i1, j1] = e(t + 1);
    const x0 = minX + (i0 / (G - 1)) * W, z0 = minZ + (j0 / (G - 1)) * D;
    const x1 = minX + (i1 / (G - 1)) * W, z1 = minZ + (j1 / (G - 1)) * D;
    const y0 = Math.max(z[j0 * G + i0], 0.15), y1 = Math.max(z[j1 * G + i1], 0.15);
    for (const [x, y, zz, c] of [[x0, y0, z0, top], [x0, BASE, z0, bot], [x1, y1, z1, top], [x1, y1, z1, top], [x0, BASE, z0, bot], [x1, BASE, z1, bot]]) {
      pos.push(x, y, zz); col.push(c.r, c.g, c.b);
    }
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  sg.computeVertexNormals();
  const sides = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  sides.material.userData.clay = { color: [0.82, 0.81, 0.78], amt: 1 };
  scene.add(sides);
  const bottom = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0b0a09 }));
  bottom.position.set(minX + W / 2, BASE, minZ + D / 2);
  scene.add(bottom);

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
        vec2 dsz = vec2(textureSize(uDrone, 0)), de = min(pd, dsz - pd);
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
        float fresnel = (.021 + .979 * grazing) * (1. - maquette);
        outgoingLight = mix(outgoingLight, sky, fresnel);
        diffuseColor.a = mix(diffuseColor.a, shoreFade, fresnel);
        #include <opaque_fragment>`);
  };
  wm.customProgramCacheKey = () => 'sea4';
  water.position.set(minX + W / 2, SEA, minZ + D / 2);
  water.receiveShadow = true;
  scene.add(water);

  // --- Neighbours: quiet volumetric massing from IGN BD TOPO ------------------
  const neighbours = buildNeighbours(buildings, { minX, minZ, maxX, maxZ, heightAt });
  scene.add(neighbours);

  // --- Pines ------------------------------------------------------------------
  const pines = await buildPines(ortho.image, { minX, minZ, W, D, heightAt, avoid });
  scene.add(pines);
  const contacts = treeShade(pines);
  mat.addEventListener('dispose', () => contacts.dispose());

  let dotsGeo;
  if (survey) {
    const dp = [];
    for (let zz = minZ + 1; zz < maxZ - 1; zz += 0.8) for (let x = minX + 1; x < maxX - 1; x += 0.8) {
      if (Math.hypot(x - CLUB.x, zz - CLUB.z) > 230) continue;
      dp.push(x + (Math.random() - 0.5) * 0.35, Math.max(heightAt(x, zz), 0.15) + 0.08, zz + (Math.random() - 0.5) * 0.35);
    }
    dotsGeo = new THREE.BufferGeometry();
    dotsGeo.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3));
  }

  return { heightAt, clubY, water, ground, dotsGeo, groundGeo: geo, neighbours, pines, shore, extent: { minX, minZ, maxX, maxZ } };
}

// Walls up to the eave, then a roof lofted to an inset ridge outline: reads as hipped or flat
// at architectural-model scale, in one soft warm grey so the club house stays the subject.
const WALL = new THREE.Color(0xb3ab9f), ROOF = new THREE.Color(0xcac2b5), ROOF_FLAT = new THREE.Color(0xc2baad);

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
    const y0 = ground - 0.6, yE = ground + eave, yR = ground + ridge;

    const pos = [], col = [];
    const push = (c, ...v) => { for (const q of v) { pos.push(q[0], q[1], q[2]); col.push(c.r, c.g, c.b); } };
    const n = pts.length;
    // walls (outward faces, CCW footprint in x/z with y up)
    for (let k = 0; k < n; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[(k + 1) % n];
      push(WALL, [ax, y0, az], [bx, y0, bz], [bx, yE, bz], [ax, y0, az], [bx, yE, bz], [ax, yE, az]);
    }
    if (pitched) {
      const s = 0.42; // inset of the ridge outline toward the centroid
      const inner = pts.map(([x, zz]) => [cx + (x - cx) * s, cz + (zz - cz) * s]);
      for (let k = 0; k < n; k++) {
        const a = pts[k], b2 = pts[(k + 1) % n], ia = inner[k], ib = inner[(k + 1) % n];
        push(ROOF, [a[0], yE, a[1]], [b2[0], yE, b2[1]], [ib[0], yR, ib[1]], [a[0], yE, a[1]], [ib[0], yR, ib[1]], [ia[0], yR, ia[1]]);
      }
      capPolygon(inner, yR, ROOF, push);
    } else {
      capPolygon(pts, yE, ROOF_FLAT, push);
      // parapet lip for flat roofs
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    // winding: our wall quads are built CCW-from-outside only if the footprint is CW in screen space; fix by checking one normal
    g.computeVertexNormals();
    geos.push(g);
  }
  const merged = mergeGeometries(geos);
  const mesh = new THREE.Mesh(merged, neighbourMaterial());
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = 'neighbours';
  const lines = new THREE.LineSegments(new THREE.EdgesGeometry(merged, 28), new THREE.LineBasicMaterial({ color: 0x6f675c, transparent: true, opacity: 0.22 }));
  lines.material.userData.clay = { color: [0.55, 0.53, 0.5], amt: 1 };
  const grp = new THREE.Group();
  grp.add(mesh, lines);
  grp.name = 'neighbours';
  return grp;
}

function capPolygon(pts, y, color, push) {
  const contour = pts.map(([x, zz]) => new THREE.Vector2(x, zz));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const [a, b, c] of tris) push(color, [pts[a][0], y, pts[a][1]], [pts[c][0], y, pts[c][1]], [pts[b][0], y, pts[b][1]]);
}

// Neighbour houses keep their flat vertex colours, with the pack's render on the walls and the
// canal tiles on pitched roofs as brightness detail, projected in world metres (no UVs needed).
function neighbourMaterial() {
  // fully matte, with less sky reflected; walls keep a faint render grain, roofs are plain
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, flatShading: true });
  const wall = pbrSet('crepi');
  if (!wall) return mat;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.wallTex = { value: wall.map };
    sh.vertexShader = 'varying vec3 vNbW;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  vNbW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform sampler2D wallTex;\nvarying vec3 vNbW;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 an = abs(normalize(cross(dFdx(vNbW), dFdy(vNbW))));
        const vec3 Y = vec3(0.299, 0.587, 0.114);
        vec2 uw = (an.x > an.z ? vNbW.zy : vNbW.xy) / ${wall.metres.toFixed(1)};
        float w = dot(texture2D(wallTex, uw).rgb, Y) / max(dot(textureLod(wallTex, vec2(0.5), 12.0).rgb, Y), 0.01);
        float up = smoothstep(0.35, 0.6, an.y); // any roof, pitched or flat
        diffuseColor.rgb *= mix(clamp(w, 0.65, 1.35), 1.0, up) * 0.92; }`) // roofs stay plain
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directSpecular *= 0.25; reflectedLight.indirectSpecular *= 0.3;`);
  };
  mat.customProgramCacheKey = () => 'neighbours-plain-roofs';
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
  const wet = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const px = ((i + 0.5) / N) * O.w, py = ((j + 0.5) / N) * O.h;
    const dx = DRONE_X[0] * px + DRONE_X[1] * py + DRONE_X[2], dy = DRONE_Y[0] * px + DRONE_Y[1] * py + DRONE_Y[2];
    const [r, g, b] = dx > 10 && dy > 10 && dx < Dr.w - 10 && dy < Dr.h - 10 ? avg(Dr, dx, dy, 1.5) : avg(O, px, py, 2);
    wet[j * N + i] = b - r > 14 && b > g * 0.8 && r + g + b < 430 ? 1 : 0;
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
  const sea = flood(wet, border, 1);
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
