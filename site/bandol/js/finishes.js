// Real surfaces for the building, its furniture and the courts. Each family is a scanned CC0 set
// (Poly Haven, ambientCG; see assets/mat/README.md): colour, normal, and AO + roughness.
// The scan only brings the relief, the wear and the grain: it is divided by its own average, so
// every finish keeps exactly the colour chosen here, and one set serves many colours.
import { sturdy } from './net.js';
import { WEAR, WORN, GROUND } from './wear.js';
import * as THREE from 'three';

const NAMES = ['oak', 'deck', 'plaster', 'render', 'terracotta', 'terry', 'concrete', 'fabric', 'carpet', 'rubber'];
const fields = {};
const blank = (srgb) => {
  const t = new THREE.Texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
for (const n of NAMES) fields[n] = { diff: blank(true), nor: blank(false), orm: blank(false) };

// The textures exist from the start, so any module can make a finish at once; the pictures land here.
export async function loadFinishes(anisotropy) {
  const loader = new THREE.ImageLoader();
  await Promise.all(NAMES.flatMap((name) => ['diff', 'nor', 'orm'].map(async (part) => {
    const url = `assets/mat/${name}/${part}.jpg`, t = fields[name][part];
    t.image = await sturdy(url, (u) => loader.loadAsync(u));
    t.anisotropy = Math.min(8, anisotropy);
    t.needsUpdate = true;
  })));
}

// set, size of one tile in metres, then how much of it shows: colour, relief, roughness (average, swing)
//   uv     take the texture coordinates of the mesh (metres), else project along the nearest world axis
//   grain  the pattern has a direction: it follows the longest side of each piece (see grainUV)
//   even   drop the scan's own large patches, keep only its fine lines
//   cloud  slow variation over metres, so a wall or a floor never repeats
export const KINDS = {
  plaster: { set: 'plaster', size: [1.7, 1.7], tone: 1.6, relief: 1.5, rough: [.84, .8], cloud: .05 },
  render: { set: 'render', size: [1.6, .4], tone: 1.1, relief: 1.3, rough: [.9, .8], cloud: .1 },
  concrete: { set: 'concrete', size: [2.2, 1.1], tone: 1.3, relief: .55, rough: [.72, .9], cloud: .1 },
  stoneware: { set: 'concrete', size: [1.5, .75], tone: 1.1, relief: .22, rough: [.42, .8], cloud: .06 },
  tile: { set: 'concrete', size: [1.9, .95], tone: 1, relief: .16, rough: [.4, .9], cloud: .04, uv: true, floor: true, joints: .6 },
  floor: { set: 'concrete', size: [2.2, 1.1], tone: 1.1, relief: .2, rough: [.44, .9], cloud: .05, uv: true, floor: true, joints: .9 },
  terra: { set: 'terracotta', size: [2.08, 2.08], tone: .62, relief: .9, rough: [.74, .8], cloud: .08, uv: true, floor: true },
  deck: { set: 'deck', size: [2, 2], tone: .85, relief: 1.6, rough: [.68, .8], cloud: .05, uv: true, floor: true, boards: .145 },
  vinyl: { set: 'rubber', size: [.62, .62], tone: .3, relief: .5, rough: [.5, .7], cloud: .07, uv: true, floor: true },
  rug: { set: 'carpet', size: [1.3, 1.3], tone: 1.5, relief: 1.1, rough: [.96, .3], cloud: .05, uv: true, floor: true, rug: true, nap: .25 },
  canvas: { set: 'fabric', size: [.34, .34], tone: .8, relief: 1.1, rough: [.9, .4], cloud: .05, nap: .28 },
  terry: { set: 'terry', size: [.3, .3], tone: 1.2, relief: 1.4, rough: [.95, .4], cloud: .03, nap: .35 },
  // Satin powder coat, not brushed: a brushed scan turned the thin slats streaky and pale.
  metal: { set: 'rubber', size: [.43, .43], tone: .12, relief: .1, rough: [.46, .3], cloud: .045 },
  coat: { set: 'rubber', size: [.3, .3], tone: .22, relief: .42, rough: [.5, .5], cloud: .02 },
  rubber: { set: 'rubber', size: [.5, .5], tone: .7, relief: 1.1, rough: [.82, .5], cloud: .03 },
  ash: { set: 'oak', size: [1.6, 1.6], tone: 1.15, relief: 1.7, rough: [.56, .7], cloud: .02, uv: true, grain: true },
};

const f = (x) => x.toFixed(4);

// Large tiles: hairline joints with an eased edge, each tile a touch lighter or darker.
const TILE = (size) => `
  vec2 cell = rM / ${f(size)}, foot = max(fwidth(cell), vec2(.0001));
  vec2 away = .5 - abs(fract(cell) - .5);
  vec2 hw = vec2(${f(.0034 / size)});
  vec2 gap2 = (1. - smoothstep(hw - .55 * foot, hw + .55 * foot, away)) * min(vec2(1.), 2. * hw / foot);
  float gap = max(gap2.x, gap2.y);
  vec2 id = floor(cell);`;
// Composite boards: full width planks with 5 mm gaps and staggered ends. Every plank is cut from
// another board of the scan, whose own wide grooves are skipped.
const BOARD = (w) => `
  float row = floor(rM.y / ${f(w)});
  vec2 cell = vec2(rM.x / 3.6 + row * .381966, rM.y / ${f(w)}), foot = max(fwidth(vec2(rM.x / 3.6, rM.y / ${f(w)})), vec2(.0001));
  vec2 away = .5 - abs(fract(cell) - .5), hw = vec2(.00058, ${f(.0026 / w)});
  vec2 gap2 = (1. - smoothstep(hw - .55 * foot, hw + .55 * foot, away)) * min(vec2(1.), 2. * hw / foot);
  float gap = max(gap2.x, gap2.y);
  vec2 id = floor(cell);
  float pick = floor(rHash(id + 3.7) * 33.);
  rUv = vec2(rM.x / 2. + rHash(id) * 7., (30. + 31.03 * pick + (fract(cell.y) - .5) * 23.) / 1024.);
  rDx.y = dFdx(rM.y) * ${f(23 / 1024 / w)}; rDy.y = dFdy(rM.y) * ${f(23 / 1024 / w)};`;

const shaders = {};
function shader(kind) {
  if (shaders[kind]) return shaders[kind];
  const k = KINDS[kind], laid = k.joints || k.boards, inv = `vec2(${f(1 / k.size[0])}, ${f(1 / k.size[1])})`;
  const setup = k.uv
    ? `vec2 rM = vMapUv; vec2 rUv = rM * ${inv}, rDx = dFdx(rM) * ${inv}, rDy = dFdy(rM) * ${inv};`
    : `vec3 rA = abs(normalize(vRealN)), rPx = dFdx(vRealW), rPy = dFdy(vRealW); vec3 rT, rB; vec2 rM, rDx, rDy;
      if (rA.y >= max(rA.x, rA.z)) { rM = vRealW.xz; rDx = rPx.xz; rDy = rPy.xz; rT = vec3(1., 0., 0.); rB = vec3(0., 0., 1.); }
      else if (rA.x > rA.z) { rM = vRealW.zy; rDx = rPx.zy; rDy = rPy.zy; rT = vec3(0., 0., 1.); rB = vec3(0., 1., 0.); }
      else { rM = vRealW.xy; rDx = rPx.xy; rDy = rPy.xy; rT = vec3(1., 0., 0.); rB = vec3(0., 1., 0.); }
      vec2 rUv = rM * ${inv}; rDx *= ${inv}; rDy *= ${inv};`;
  const compile = (sh) => {
    sh.uniforms.uGround = GROUND;
    sh.vertexShader = 'varying vec3 vRealW;\nvarying vec3 vRealN;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 pw = vec4(transformed, 1.0); vec3 pn = objectNormal;
        #ifdef USE_INSTANCING
          pw = instanceMatrix * pw; pn = mat3(instanceMatrix) * pn;
        #endif
        vRealW = (modelMatrix * pw).xyz; vRealN = mat3(modelMatrix) * pn; }`);
    sh.fragmentShader = `varying vec3 vRealW;\nvarying vec3 vRealN;\nuniform float uGround;
      ${WEAR}
      float rHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float rSoft(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3. - 2. * u);
        return mix(mix(rHash(i), rHash(i + vec2(1., 0.)), u.x), mix(rHash(i + vec2(0., 1.)), rHash(i + vec2(1.)), u.x), u.y); }
    ` + sh.fragmentShader.replace('#include <map_fragment>', `
      ${setup}
      ${k.joints ? TILE(k.joints) : k.boards ? BOARD(k.boards) : ''}
      ${k.joints ? 'rUv += vec2(rHash(id), rHash(id + 5.3)) * 7.;' : ''}
      vec3 rTex = textureGrad(map, rUv, rDx, rDy).rgb / max(textureLod(map, ${k.even ? 'rUv, 4.5' : 'vec2(.5), 12.'}).rgb, vec3(.004));
      rTex = mix(vec3(dot(rTex, vec3(.333))), rTex, ${k.set === 'fabric' || k.set === 'oak' ? '.7' : '.12'});
      vec3 rOrm = textureGrad(roughnessMap, rUv, rDx, rDy).rgb, rMean = textureLod(roughnessMap, ${k.even ? 'rUv, 4.5' : 'vec2(.5), 12.'}).rgb;
      float rCloud = rSoft(rM * .9 + 3.1) * .6 + rSoft(rM * 2.3 + 11.7) * .4 - .5;
      diffuseColor.rgb *= clamp(1. + (rTex - 1.) * ${f(k.tone)}, .25, 1.9) * (1. + rCloud * ${f(2 * k.cloud)}) * mix(1., rOrm.r / rMean.r, .7);
      ${laid ? `diffuseColor.rgb *= (.95 + .1 * rHash(id + 1.9)) * (1. - ${k.boards ? '.8' : '.72'} * gap);` : ''}
      ${k.rug ? `{ vec2 border = vec2(1.95, 1.15) - abs(rM - vec2(3.45, 11.3)); float hem = min(border.x, border.y);
        diffuseColor.rgb *= .78 + .22 * smoothstep(.029, .038, abs(hem - .08)); }` : ''}
      float rWear = 0.;
      ${WORN[kind] ? `{ vec3 W = vRealW, N = normalize(vRealN), c = vec3(1.); float up = smoothstep(.6, .95, N.y), side = 1. - smoothstep(.35, .7, abs(N.y));
        ${WORN[kind]}
        diffuseColor.rgb *= mix(vec3(1.), max(c, vec3(.2)), .55); }` : ''}
    `).replace('#include <roughnessmap_fragment>', `
      float roughnessFactor = clamp(roughness + (rOrm.g - rMean.g) * ${f(k.rough[1])} + rCloud * .08 + rWear ${laid ? '+ .3 * gap' : ''}, .1, 1.);
    `).replace('#include <normal_fragment_maps>', `
      { vec3 mapN = textureGrad(normalMap, rUv, rDx, rDy).xyz * 2. - 1.;
        mapN.xy *= ${f(k.relief)}${laid ? ' * (1. - gap)' : ''};
        ${k.uv ? 'normal = normalize(tbn * mapN);'
    : `vec3 vT = (viewMatrix * vec4(rT, 0.)).xyz, vB = (viewMatrix * vec4(rB, 0.)).xyz;
        vT -= normal * dot(vT, normal); vB -= normal * dot(vB, normal);
        normal = normalize(vT * mapN.x + vB * mapN.y + normal * mapN.z);`}
        ${k.nap ? `diffuseColor.rgb *= 1. + ${f(k.nap)} * pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.);` : ''} }
    `);
  };
  return shaders[kind] = { compile, key: () => 'real2|' + kind };
}

export function finish(kind, color, metalness = 0, extra = {}) {
  const k = KINDS[kind], { diff, nor, orm } = fields[k.set], s = shader(kind);
  const m = new THREE.MeshStandardMaterial({ color, map: diff, normalMap: nor, roughnessMap: orm, roughness: k.rough[0], metalness, ...extra });
  // tint: merge.js may bake several colours of one kind into a single mesh
  m.userData = { real: true, tint: true, floor: !!k.floor, ...(k.grain && { grain: true }), ...(k.uv && { metric: true }), ...extra.userData };
  m.onBeforeCompile = s.compile;
  m.customProgramCacheKey = s.key;
  return m;
}

// Timber: the grain runs along the longest side of the piece, and every piece is cut from another
// part of the veneer. Needs flat faces (a box, rounded or not).
export function grainUV(geo, w, h, d, seed) {
  const { position: p, normal: n, uv } = geo.attributes, size = [w, h, d], at = [];
  const su = Math.abs(Math.sin(seed * 12.9898) * 437.5453) % 1 * 3, sv = Math.abs(Math.sin(seed * 78.233) * 437.5453) % 1 * 3;
  const face = (i) => { const a = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))]; return a.indexOf(Math.max(...a)); };
  const step = geo.index ? 1 : 3;
  for (let i = 0; i < p.count; i += step) {
    const votes = [0, 0, 0];
    for (let j = 0; j < step; j++) votes[face(i + j)]++;
    const axis = votes.indexOf(Math.max(...votes)), [a, b] = [0, 1, 2].filter((x) => x !== axis);
    const [along, across] = size[a] >= size[b] ? [a, b] : [b, a];
    for (let j = 0; j < step; j++) {
      at[0] = p.getX(i + j); at[1] = p.getY(i + j); at[2] = p.getZ(i + j);
      uv.setXY(i + j, at[along] + su, at[across] + sv + axis * .37);
    }
  }
  geo.userData.metric = true;
  return geo;
}

// Cylinders, tubes and turned shapes come with 0..1 coordinates: put them in metres, length first.
export function metric(geo) {
  if (geo.userData.metric || !geo.attributes.uv) return geo;
  geo.userData.metric = true;
  const { position: p, normal: n, uv } = geo.attributes, q = geo.parameters || {};
  const set = (fn) => { for (let i = 0; i < p.count; i++) uv.setXY(i, ...fn(i)); };
  const cap = (i) => [p.getX(i), p.getZ(i)];
  if (geo.type === 'CylinderGeometry') {
    const around = 2 * Math.PI * Math.max(q.radiusTop, q.radiusBottom);
    set((i) => Math.abs(n.getY(i)) > .9 ? cap(i) : [uv.getY(i) * q.height, uv.getX(i) * around]);
  } else if (geo.type === 'LatheGeometry') {
    let r = 0; const run = [0];
    q.points.forEach((a, i) => { r = Math.max(r, a.x); if (i) run.push(run[i - 1] + a.distanceTo(q.points[i - 1])); });
    set((i) => Math.abs(n.getY(i)) > .8 ? cap(i) : [run[i % q.points.length], uv.getX(i) * 2 * Math.PI * r]);
  } else if (geo.type === 'TubeGeometry') {
    const len = q.path.getLength();
    set((i) => [uv.getX(i) * len, uv.getY(i) * 2 * Math.PI * q.radius]);
  } else {
    set((i) => { const x = Math.abs(n.getX(i)) > .7, y = Math.abs(n.getY(i)) > .7; return [x ? p.getZ(i) : p.getX(i), y ? p.getZ(i) : p.getY(i)]; });
  }
  return geo;
}
