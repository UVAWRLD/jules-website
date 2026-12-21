import * as THREE from 'three';

// Intro: a wireframe of the whole site draws outward from the club house,
// then the solid form sweeps out behind it with a glowing edge.
export const reveal = {
  uSolid: { value: 0 },        // radius (m) inside which surfaces are solid
  uWire: { value: 0 },         // radius (m) inside which the wireframe is drawn
  uCenter: { value: new THREE.Vector2() },
  uGlow: { value: new THREE.Color(0xe3a27c) },   // soft terracotta: the leading edge, never a hot orange
  uClay: { value: 0 },          // 0 = real materials, 1 = white architectural model ("Maquette")
  uReal: { value: -100 },       // radius (m) inside which clay has already turned real (intro sweep)
  uCut: { value: new THREE.Vector4(0, 0, 0, 0) }, // Existant -> Projet: x of the cut, z of its centre, strength x direction (0 = hidden), reach (m)
};

const VERT_DECL = 'varying vec3 vRevealW;\n';
const VERT_BODY = `
  { vec4 rw = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      rw = instanceMatrix * rw;
    #endif
    vRevealW = (modelMatrix * rw).xyz; }
`;
const FRAG_DECL = 'varying vec3 vRevealW;\nuniform float uSolid;\nuniform float uWire;\nuniform vec2 uCenter;\nuniform vec3 uGlow;\nuniform float uClay;\nuniform float uReal;\nuniform vec4 uCut;\n';

// Sky visibility baked from opaque project geometry. Probe coordinates
// cover [-10,14] × [0,9] × [-13,27] in club-local metres.
export const probes = {
  lower: { value: null }, upper: { value: null },
  sky: { value: null }, origin: { value: new THREE.Vector3() }, strength: { value: 1 } };
// Cycles diffuse irradiance on the two surveyed levels. Keep the local sun
// and reflection terms for moving foliage, glancing light and small details.
// Sample only the top face of the finished floor, never the stair risers.
function floorLight(sh) {
  sh.uniforms.uLower = probes.lower;
  sh.uniforms.uUpper = probes.upper;
  sh.fragmentShader = 'uniform sampler2D uLower, uUpper;\n' + sh.fragmentShader
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      {
        vec3 loc = vRevealW - uOrigin;
        bool upper = loc.y > 3.;
        vec2 metres = vec2(loc.x + 8., 10. - loc.z);
        vec2 extent = upper ? vec2(16.) : vec2(20.,32.);
        vec2 edge = min(metres, extent - metres);
        vec2 at = metres / extent;
        vec3 irradiance = upper ? texture2D(uUpper, at, .65).rgb : texture2D(uLower, at, .18).rgb;
        float top = inverseTransformDirection(nonPerturbedNormal, viewMatrix).y;
        float coverage = step(.985, top) * step(abs(loc.y - (upper ? 3.36 : .26)), .027)
                       * smoothstep(.0, .18, min(edge.x, edge.y));
        // Compensate for the half-power bake. Lift the darkest rooms
        // without flattening the difference between open doors and walls.
        vec3 daylight = 1.89 * irradiance + vec3(.135, .124, .114);
        vec3 bounce = material.diffuseColor * daylight;
        float blend = coverage * .76 * (1.0 - maquette);
        reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, bounce, blend);
        reflectedLight.directDiffuse *= 1.0 - blend;
        reflectedLight.directSpecular *= mix(1., smoothstep(.02,.42,irradiance.g), blend);
      }`);
}

function lightField(sh) {
  Object.assign(sh.uniforms, { uProbe: probes.sky, uOrigin: probes.origin, uOcclusion: probes.strength });
  sh.fragmentShader = `uniform highp sampler3D uProbe;
    uniform vec3 uOrigin;
    uniform float uOcclusion;
  ` + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    {
      vec3 nW = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
      vec3 p = vRevealW - uOrigin + .205 * nW;
      vec3 uvw = (p + vec3(10., 0., 13.)) / vec3(24., 9., 40.);
      vec3 edge = min(uvw, 1.0 - uvw) * vec3(24., 9., 40.);
      float fade = smoothstep(0., 1.3, min(edge.x, edge.z)) * smoothstep(0., 1., 9. - p.y);
      float blocked = (1.0 - texture(uProbe, uvw).r) * fade * uOcclusion * (1.0 - maquette);
      // Warm, diffuse bounce and a little less sky in sheltered reflections.
      reflectedLight.indirectDiffuse *= 1.0 - blocked * vec3(.66, .72, .78);
      reflectedLight.indirectSpecular *= 1.0 - .66 * blocked;
    }`);
}

function inject(sh, fragCode, fragEnd, clayCode = '') {
  Object.assign(sh.uniforms, { uSolid: reveal.uSolid, uWire: reveal.uWire, uCenter: reveal.uCenter, uGlow: reveal.uGlow, uClay: reveal.uClay, uReal: reveal.uReal, uCut: reveal.uCut });
  if (clayCode) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + clayCode);
  sh.vertexShader = VERT_DECL + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + VERT_BODY);
  sh.fragmentShader = FRAG_DECL + sh.fragmentShader
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + fragCode)
    .replace(/}\s*$/, fragEnd + '\n}');
}

const SOLID_FRAG = `float rd = distance(vRevealW.xz, uCenter); if (rd > uSolid) discard;`;
const GLOW = `{ float rd2 = distance(vRevealW.xz, uCenter); float e = smoothstep(uSolid - 5.0, uSolid, rd2) * step(uSolid, 9000.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uGlow, e * 0.35);
}`;
const SECTION = `{
  // the Existant/Projet cut, drawn like a section on a plan: one hairline pen stroke where the
  // plane meets every surface, and a fine dashed construction line a little ahead of it
  if (uCut.z != 0.0) {
    float sx = (vRevealW.x - uCut.x) * sign(uCut.z), fw = max(fwidth(vRevealW.x), 1e-4);
    float reach = (1.0 - smoothstep(uCut.w - 6.0, uCut.w, abs(vRevealW.z - uCut.y))) * abs(uCut.z);
    float dash = step(0.45, fract((vRevealW.y + vRevealW.z) * 2.5));
    float lead = (1.0 - smoothstep(0.3 * fw, 1.0 * fw, abs(sx - 0.9))) * dash * reach;
    float ink = (1.0 - smoothstep(0.35 * fw, 1.1 * fw, abs(sx))) * reach;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.13, 0.12, 0.11), max(ink, lead * 0.4));
  } }`;
const SOLID_END = GLOW + SECTION;
// Behind the line, the new club house comes in as white model first; its own colours follow a few metres behind.
const FRESH = `if (uCut.z != 0.0) {
  float sxf = (vRevealW.x - uCut.x) * sign(uCut.z);
  float reachf = (1.0 - smoothstep(uCut.w - 6.0, uCut.w, abs(vRevealW.z - uCut.y))) * abs(uCut.z);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.93, 0.9), (1.0 - smoothstep(0.0, 5.0, -sxf)) * step(sxf, 0.0) * reachf * 0.9);
}`;

export function patchSolid(material, survey = true) {
  if (material.userData.revealed) return;
  material.userData.revealed = true;
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.() ?? '';
  const paper = !material.userData.building && material.userData.clay?.amt !== 0;
  const clay = (paper ? `float maquette = uClay${survey ? ' * smoothstep(uReal - 30.0, uReal, distance(vRevealW.xz, uCenter))' : ''};
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .92, .89), maquette);` : 'float maquette = 0.0;')
    + (material.userData.fresh ? FRESH : '');
  // The opening glow only runs on the opening flight. Once built,
  // only the Existant/Projet section line can affect the finished image.
  const end = survey ? SOLID_END : SECTION;
  const lit = !!(material.isMeshStandardMaterial && material.userData.probes && probes.sky.value);
  const floor = !!(lit && material.userData.floor && probes.lower.value);
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    inject(sh, survey ? SOLID_FRAG : '', end, clay);
    if (material.isMeshStandardMaterial && paper) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', `
        metalnessFactor *= 1.0 - maquette;
        roughnessFactor = mix(roughnessFactor, .86, maquette);
        normal = normalize(mix(normal, nonPerturbedNormal, maquette * .76));
        #include <lights_physical_fragment>`);
    }
    if (lit) lightField(sh);
    if (floor) floorLight(sh);
  };
  material.customProgramCacheKey = () => 'reveal3|' + survey + '|' + prevKey + '|' + lit + '|' + floor + '|' + clay;
  material.needsUpdate = true;
}

export function patchScene(root, survey = true) {
  // Batches retain the building tag. Split shader state only for finishes
  // shared with the site (e.g. the balcony and ramp share the same deck).
  const site = new Set(), variants = new Map();
  root.traverse(o => {
    if (o.material && !o.userData.building) {
      for (const m of [o.material].flat()) site.add(m);
    }
  });
  function buildingVariant(m) {
    if (!variants.has(m)) {
      const variant = site.has(m) ? m.clone() : m;
      variant.clippingPlanes = m.clippingPlanes;
      variant.onBeforeCompile = m.onBeforeCompile;
      variant.customProgramCacheKey = m.customProgramCacheKey;
      variant.userData = { ...m.userData, building: true };
      variants.set(m, variant);
    }
    return variants.get(m);
  }
  root.traverse(o => {
    if (o.material && o.userData.building) {
      o.material = Array.isArray(o.material) ? o.material.map(buildingVariant) : buildingVariant(o.material);
    }
  });
  root.traverse((o) => {
    if (!o.material || o.userData.wire) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
      if (m.isShaderMaterial) return;
      patchSolid(m, survey);
    });
  });
  return variants;
}

export const wireMaterial = (() => {
  const m = new THREE.LineBasicMaterial({ color: 0x3b342c, transparent: true, opacity: 0.6, depthWrite: false });
  m.onBeforeCompile = (sh) => inject(sh,
    `float rd = distance(vRevealW.xz, uCenter); if (rd > uWire) discard;`,
    `{ float rd2 = distance(vRevealW.xz, uCenter);
       float head = smoothstep(uWire - 10.0, uWire, rd2);                 // bright leading edge
       float behind = smoothstep(uSolid - 14.0, uSolid + 2.0, rd2);       // fades once solid
       gl_FragColor.rgb = mix(gl_FragColor.rgb, uGlow * 1.4, head);
       gl_FragColor.a *= behind * (0.55 + head); }`);
  m.customProgramCacheKey = () => 'reveal-wire';
  return m;
})();

// Edge-line twins for every mesh under root (children of the meshes, so they inherit transforms).
export function addWire(root, threshold = 25) {
  const made = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.wire || o.material?.transparent) return;
    const l = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, threshold), wireMaterial);
    l.userData.wire = true;
    l.raycast = () => {};
    made.push([o, l]);
  });
  made.forEach(([o, l]) => o.add(l));
  return made.map(([, l]) => l);
}

// Point-cloud survey for the intro: tiny round ink dots that draw outward, then give way to the form.
export function revealDots(geo, size = 0.2) {
  const m = new THREE.PointsMaterial({ color: 0x4a4038, size, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false });
  m.onBeforeCompile = (sh) => inject(sh,
    `float rd = distance(vRevealW.xz, uCenter); if (rd > uWire) discard;`,
    `{ float rd2 = distance(vRevealW.xz, uCenter);
       float head = smoothstep(uWire - 18.0, uWire, rd2);
       float behind = smoothstep(uSolid - 8.0, uSolid + 3.0, rd2);
       gl_FragColor.rgb = mix(gl_FragColor.rgb, uGlow, head * 0.7);
       gl_FragColor.a *= behind * (0.75 + 0.25 * head); }`);
  m.customProgramCacheKey = () => 'reveal-dots2';
  const p = new THREE.Points(geo, m);
  p.userData.wire = true;
  p.frustumCulled = false;
  return p;
}

export function terrainWire(geo) {
  const l = new THREE.LineSegments(new THREE.WireframeGeometry(geo), wireMaterial);
  l.userData.wire = true;
  return l;
}
