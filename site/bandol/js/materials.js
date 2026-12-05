import * as THREE from 'three';

// Bandol texture pack: seamless colour maps made for this site (ChatGPT image, see PROMPTS-textures.md),
// with normal and ORM (R = ambient occlusion, G = roughness) maps baked from them: assets/tex/<id>/{diff,nor,orm}.jpg
//
// Per set:
//   metres   real-world size of one tile, or [across, along] (geometry UVs are in metres, see geo.worldUV)
//   detail   add a finer second pass of the normal map (grain-like surfaces only)
//   boards   where the board joints sit in the tile (v, 0..1 from the bottom): every board gets its own
//            shift along its length and its own shade, so butt joints stagger and no two boards match
//   scatter  break the repeat: blend two offset copies of the tile through a slow noise. [qu, qv] snaps
//            the offsets to the pattern (1/14 = one roof column) so joints stay put; 0 = free (grain)
//   weather  strength of dirt, rain streaks and splash at the foot of walls (default 1)
//   grey     how much the wood silvers in the sun (teak)
const SETS = {
  stone:      { id: 'stone', metres: 2.0 },
  concrete:   { id: 'concrete', metres: 2.4, scatter: [0.25, 0.25] },
  crepi:      { id: 'crepi', metres: 2.0, detail: true, scatter: [0, 0], weather: 1.3 },
  render:     { id: 'render', metres: 1.5, detail: true, scatter: [0, 0], weather: 1.2 },
  alu:        { id: 'alu', metres: 1.0, weather: 0.35 },
  teak:       { id: 'teak', metres: 2.0, grey: 0.45, weather: 1.2,
                boards: [0.0757, 0.1489, 0.2222, 0.2964, 0.3726, 0.4478, 0.5269, 0.603, 0.6821, 0.7612, 0.8394, 0.9185, 0.9995] },
  oak:        { id: 'oak', metres: 2.4, weather: 0.4, boards: Array.from({ length: 11 }, (_, k) => k / 11) },
  roof:       { id: 'roof', metres: [14 * 0.235, 2.4], scatter: [1 / 14, 1 / 6], weather: 1.4 }, // one column = one canal-tile pitch
  tiles:      { id: 'terracotta', metres: 2.0, scatter: [0.1, 0.1] },
  paving:     { id: 'paving', metres: 2.5, weather: 1.3 },
  asphalt:    { id: 'asphalt', metres: 1.6, detail: true, scatter: [0, 0], weather: 1.5 },
  slab:       { id: 'slab', metres: 2.0, detail: true, scatter: [0, 0] },
  courtHard:  { id: 'court-hard', metres: 2.0 },
  courtClay:  { id: 'court-clay', metres: 2.0 },
  courtPadel: { id: 'court-padel', metres: 1.0 },
};

// World height of the ground round the club house: walls get splash and damp just above it.
export const GROUND = { value: 0 };

const loader = new THREE.TextureLoader();
const cache = {};
// Phones and tablets: Safari kills a page that holds too much memory, so the texture pack is
// halved there (1024 -> 512 px), which takes it from about 250 MB to about 60 MB on the GPU.
export const LOW_MEM = innerWidth <= 720 || matchMedia('(pointer: coarse)').matches;
// ...and they fetch smaller copies of the files outright (texture pack 512 px, model textures 256 px,
// orthophoto 1024 px), so the full-size images are never decoded in the first place.
if (LOW_MEM) THREE.DefaultLoadingManager.setURLModifier((u) => u
  .replace(/assets\/tex\//, 'assets/tex-m/')
  .replace(/assets\/ortho\.jpg$/, 'assets/ortho-m.jpg')
  .replace(/(assets\/models\/.+?)(?<!\.m)\.jpg$/, '$1.m.jpg'));
const shrunk = new WeakSet();
export function shrink(t, max = 512) {
  const im = t.image;
  if (!im || shrunk.has(t) || im.width <= max) return t;
  shrunk.add(t);
  const k = max / Math.max(im.width, im.height);
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(im.width * k), height: Math.round(im.height * k) });
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  t.image = c;
  t.needsUpdate = true;
  return t;
}

async function load(url, color, metres, aniso) {
  let t;
  for (let k = 0; ; k++) {
    try { t = await loader.loadAsync(url); break; } catch (e) { if (k >= 2) throw e; await new Promise((r) => setTimeout(r, 400)); }
  }
  const [mu, mv] = Array.isArray(metres) ? metres : [metres, metres];
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / mu, 1 / mv);
  t.anisotropy = aniso;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return LOW_MEM ? shrink(t) : t;
}

export async function loadPBR(renderer) {
  const aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  await Promise.all(Object.entries(SETS).map(async ([key, { id, metres }]) => {
    const base = `assets/tex/${id}/`;
    const [map, normalMap, orm] = await Promise.all([
      load(base + 'diff.jpg', true, metres, aniso),
      load(base + 'nor.jpg', false, metres, aniso),
      load(base + 'orm.jpg', false, metres, aniso),
    ]);
    cache[key] = { map, normalMap, orm, metres };
  }));
  return cache;
}

// The raw maps of a set, for materials that build their own (the court surfaces).
export const pbrSet = (key) => cache[key];

const f = (x) => (Math.round(x * 1e4) / 1e4).toFixed(4);

const NOISE = `
  float pH1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  float pH2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float pNoise(vec2 p) {
    vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
    return mix(mix(pH2(i), pH2(i + vec2(1.0, 0.0)), u.x), mix(pH2(i + vec2(0.0, 1.0)), pH2(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float pFbm(vec2 p) { return 0.5 * pNoise(p) + 0.3 * pNoise(p * 2.03 + 17.1) + 0.2 * pNoise(p * 4.11 + 3.7); }
`;

// Fragment helpers for one set: pbrSetup() once per pixel, then pbrTex() replaces texture2D for every map.
function fragHeader(s) {
  const nb = s.boards?.length || 0;
  return `
  varying vec3 vPbrW;
  varying vec3 vPbrN;
  uniform float uGround;
  ${NOISE}
  float pBoardId = 0.0;
  vec2 pOffA = vec2(0.0), pOffB = vec2(0.0);
  float pW = 0.0;
  ${nb ? `const float PBR_B[${nb}] = float[${nb}](${s.boards.map(f).join(', ')});` : ''}
  void pbrSetup(vec2 uv) {
    ${nb ? `float fv = fract(uv.y), b = 0.0;
    for (int i = 0; i < ${nb}; i++) b += step(PBR_B[i], fv);
    pBoardId = floor(uv.y) * ${nb}.0 + mod(b, ${nb}.0);` : ''}
    ${s.scatter ? `float k = pNoise(uv * 0.55 + 3.1) * 7.0, i = floor(k);
    pW = smoothstep(0.3, 0.7, fract(k));
    pOffA = vec2(pH1(i * 3.17 + 1.3), pH1(i * 5.71 + 2.9));
    pOffB = vec2(pH1(i * 3.17 + 4.47), pH1(i * 5.71 + 8.61));
    ${s.scatter[0] ? `pOffA.x = floor(pOffA.x / ${f(s.scatter[0])}) * ${f(s.scatter[0])}; pOffB.x = floor(pOffB.x / ${f(s.scatter[0])}) * ${f(s.scatter[0])};` : ''}
    ${s.scatter[1] ? `pOffA.y = floor(pOffA.y / ${f(s.scatter[1])}) * ${f(s.scatter[1])}; pOffB.y = floor(pOffB.y / ${f(s.scatter[1])}) * ${f(s.scatter[1])};` : ''}` : ''}
  }
  vec4 pbrTex(sampler2D t, vec2 uv) {
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    ${nb ? 'uv.x += pH1(pBoardId * 1.37 + 0.5) * 7.0;' : ''}
    ${s.scatter ? 'return mix(textureGrad(t, uv + pOffA, dx, dy), textureGrad(t, uv + pOffB, dx, dy), pW);' : 'return textureGrad(t, uv, dx, dy);'}
  }
  // dirt, rain streaks and splash, from the world position: the same wall never repeats
  float pGrime = 0.0;
  void pbrWeather(inout vec3 c, float amt, float grey) {
    vec3 N = normalize(vPbrN), W = vPbrW;
    float vert = 1.0 - smoothstep(0.35, 0.7, abs(N.y));
    float up = smoothstep(0.6, 0.95, N.y);
    vec2 wp = abs(N.x) > abs(N.z) ? W.zy : W.xy;
    vec2 pp = mix(W.xz, wp, vert);
    float blot = pFbm(pp * 0.42 + 11.0);
    c *= 1.0 + (blot - 0.5) * 0.26 * amt;
    float streak = smoothstep(0.55, 0.92, pNoise(vec2((W.x + W.z) * 3.3, W.y * 0.28))) * pNoise(vec2((W.x - W.z) * 0.9, W.y * 0.6));
    float foot = (1.0 - smoothstep(0.0, 0.35 + 0.35 * pNoise(wp * 1.9), W.y - uGround)) * vert;
    float scuff = up * smoothstep(0.5, 0.85, pFbm(W.xz * 0.8 + 5.3));
    pGrime = clamp((streak * 0.55 * vert + foot * 0.7 + scuff * 0.55) * amt, 0.0, 1.0);
    c = mix(c, c * vec3(0.74, 0.7, 0.64), pGrime * 0.4);
    if (grey > 0.0) {
      float g = grey * smoothstep(0.25, 0.75, pFbm(W.xz * 0.35 + pp * 0.2 + 2.0));
      c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * vec3(0.98, 0.98, 1.02) * 1.06, g);
    }
  }
`;
}

const VERT_DECL = 'varying vec3 vPbrW;\nvarying vec3 vPbrN;\n';
const VERT_BODY = `
  { vec4 pw = vec4(transformed, 1.0); vec3 pn = objectNormal;
    #ifdef USE_INSTANCING
      pw = instanceMatrix * pw; pn = mat3(instanceMatrix) * pn;
    #endif
    vPbrW = (modelMatrix * pw).xyz; vPbrN = normalize(mat3(modelMatrix) * pn); }
`;

// texture2D(map|normalMap|roughnessMap|aoMap, uv) -> pbrTex(...), in the chunks that sample them
const CHUNKS = ['map_fragment', 'normal_fragment_maps', 'roughnessmap_fragment', 'aomap_fragment'];
const swap = (src) => src.replace(/texture2D\(\s*(map|normalMap|roughnessMap|aoMap)\s*,\s*(v\w+Uv)\s*\)/g, 'pbrTex( $1, $2 )');

// A fresh material per call so each variant can carry its own clipping plane.
// opts.sat (0..1) keeps that much of the texture's saturation: lets one wood read as beige teak.
export function pbr(key, { sat = 1, ...opts } = {}) {
  const s = cache[key], set = SETS[key];
  const weather = set.weather ?? 1, grey = set.grey ?? 0;
  const m = new THREE.MeshStandardMaterial({
    map: s.map, normalMap: s.normalMap, roughnessMap: s.orm, aoMap: s.orm, aoMapIntensity: 1,
    normalScale: new THREE.Vector2(1, 1), roughness: 1, metalness: 0, ...opts,
  });
  const satCode = sat < 1 ? `diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), diffuseColor.rgb, ${sat.toFixed(2)});` : '';
  const boardCode = set.boards ? `{ float h = pH1(pBoardId * 7.31 + 3.0), h2 = pH1(pBoardId * 2.13 + 9.0);
      diffuseColor.rgb *= (0.86 + 0.24 * h) * mix(vec3(1.0), vec3(1.04, 0.97, 0.9), h2 * 0.8); }` : '';
  const detailN = set.detail
    ? 'vec3 detN = texture2D(normalMap, vNormalMapUv * 3.7 + vec2(0.31, 0.17)).xyz * 2.0 - 1.0; mapN.xy += detN.xy * 0.45; mapN.xy *= normalScale;'
    : 'mapN.xy *= normalScale;';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGround = GROUND;
    sh.vertexShader = VERT_DECL + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + VERT_BODY);
    let fs = sh.fragmentShader;
    for (const c of CHUNKS) fs = fs.replace(`#include <${c}>`, swap(THREE.ShaderChunk[c]));
    fs = fs
      .replace('void main() {', fragHeader(set) + '\nvoid main() {\n  pbrSetup(vMapUv);')
      .replace('diffuseColor *= sampledDiffuseColor;', `diffuseColor *= sampledDiffuseColor;
        // slow large-scale variation of the colour, so a wall never shows the same tile twice
        { vec3 avg = textureLod(map, vec2(0.5), 12.0).rgb;
          vec3 low = texture2D(map, vMapUv * 0.137 + vec2(0.37, 0.11)).rgb;
          vec3 low2 = texture2D(map, vMapUv.yx * 0.061 + vec2(0.71, 0.29)).rgb;
          float v = dot(low + low2 - 2.0 * avg, vec3(0.333));
          diffuseColor.rgb *= clamp(1.0 + 0.55 * v, 0.84, 1.16); }
        ${boardCode}
        ${satCode}
        pbrWeather(diffuseColor.rgb, ${f(weather)}, ${f(grey)});`)
      .replace('mapN.xy *= normalScale;', detailN)
      .replace('roughnessFactor *= texelRoughness.g;', 'roughnessFactor *= texelRoughness.g;\n  roughnessFactor = clamp(roughnessFactor + pGrime * 0.12 + (pNoise(vPbrW.xz * 0.9 + vPbrW.y) - 0.5) * 0.12, 0.04, 1.0);');
    sh.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => `pbr2|${key}|${sat}`;
  return m;
}

// Canal tiles (instanced half-cylinders along the slope, see geo.channels): each tile takes one
// column of the roof map wrapped round it and courses that run up from the eave, so the 3D tiles
// carry the same terracotta, lichen and lap lines as the tiled slab between them.
export function tileMaterial() {
  const s = cache.roof;
  const m = new THREE.MeshStandardMaterial({
    map: s.map, normalMap: s.normalMap, roughnessMap: s.orm, aoMap: s.orm, roughness: 1, metalness: 0, side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGround = GROUND;
    sh.vertexShader = VERT_DECL + sh.vertexShader
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        #ifdef USE_INSTANCING
        { float tid = float(gl_InstanceID);
          float col = floor(fract(sin(tid * 12.9898) * 43758.5453) * 14.0);
          float len = length(instanceMatrix[1].xyz);
          vec2 tuv = vec2((col + 0.18 + 0.64 * uv.x) / 14.0, uv.y * len / 2.4 + (fract(sin(tid * 7.13) * 43758.5453) - 0.5) * 0.03);
          vMapUv = tuv; vNormalMapUv = tuv; vRoughnessMapUv = tuv; vAoMapUv = tuv; }
        #endif`)
      .replace('#include <project_vertex>', '#include <project_vertex>' + VERT_BODY);
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', fragHeader({}) + '\nvoid main() {')
      .replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment + '\n pbrWeather(diffuseColor.rgb, 1.4, 0.0);')
      .replace('#include <roughnessmap_fragment>', THREE.ShaderChunk.roughnessmap_fragment + '\n  roughnessFactor = clamp(roughnessFactor + pGrime * 0.12, 0.04, 1.0);');
  };
  m.customProgramCacheKey = () => 'pbr2|canal-tile';
  m.userData.canalTile = true; // the photo render rebuilds these UVs per tile (photo.js)
  return m;
}

export const detailTexture = (key) => cache[key].map;
