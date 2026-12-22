import * as THREE from 'three';
import { light, lightField } from './light.js';
import { addSight } from './sight.js';

// Intro: a wireframe of the whole site draws outward from the club house,
// then the solid form sweeps out behind it with a glowing edge.
export const reveal = {
  uSolid: { value: 0 },        // radius (m) inside which surfaces are solid
  uWire: { value: 0 },         // radius (m) inside which the wireframe is drawn
  uCenter: { value: new THREE.Vector2() },
  uGlow: { value: new THREE.Color(0xe3a27c) },   // soft terracotta: the leading edge, never a hot orange
  uClay: { value: 0 },          // 0 = real materials, 1 = white architectural model ("Maquette")
  uBorder: { value: new THREE.Vector4(-1e4, -1e4, 1e4, 1e4) }, // the site's rectangle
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
const FRAG_DECL = 'varying vec3 vRevealW;\nuniform float uSolid;\nuniform float uWire;\nuniform vec2 uCenter;\nuniform vec3 uGlow;\nuniform float uClay;\nuniform float uReal;\nuniform vec4 uCut;\nuniform vec4 uBorder;\n';

function inject(sh, fragCode, fragEnd, clayCode = '') {
  Object.assign(sh.uniforms, { uSolid: reveal.uSolid, uWire: reveal.uWire, uCenter: reveal.uCenter, uGlow: reveal.uGlow, uClay: reveal.uClay, uReal: reveal.uReal, uCut: reveal.uCut, uBorder: reveal.uBorder });
  if (clayCode) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + clayCode);
  sh.vertexShader = VERT_DECL + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + VERT_BODY);
  sh.fragmentShader = FRAG_DECL + DOTS + sh.fragmentShader
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + fragCode)
    .replace(/}\s*$/, fragEnd + '\n}');
}

const SOLID_FRAG = `float rd = distance(vRevealW.xz, uCenter); if (rd > uSolid) discard;`;
// Under the survey dots a surface that is still to come is blank paper: it hides the dots behind it, so
// buildings and trees read as volumes and no part prints darker for having more layers.
const PAPER_FRAG = `float rd = distance(vRevealW.xz, uCenter);
if (rd > uSolid) {
  if (rd > uWire - 1.) discard;
#ifdef USE_FOG
  gl_FragColor = vec4(fogColor, 1.); return;
#else
  discard;
#endif
}`;
// The site has no cut edge: over its last metres the ground and the sea fade softly into fine scattered dots,
// each with its own place and size, fewer and smaller up to the border. Whatever stands there thins out
// with them. The dots double in size with distance (four sizes), so they stay about as fine on screen,
// and they are round on screen however flat the view.
const FADE = '24.', PITCH = '.35';
const DOTS = `
float specks(vec2 p, float pitch, float aa, mat2 toScreen) {
  vec2 q = p / pitch, cell = floor(q); float cover = 0.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 id = cell + vec2(i, j);
    vec3 h = fract(vec3(id.xyx) * vec3(.1031, .1030, .0973)); h += dot(h, h.yxz + 33.33); h = fract((h.xxy + h.yzz) * h.zyx);
    vec2 at = id + .5 + (h.xy - .5) * .72, m = at * pitch;
    float t = clamp(min(min(m.x - uBorder.x, uBorder.z - m.x), min(m.y - uBorder.y, uBorder.w - m.y)) / ${FADE}, 0., 1.);
    float k = min(1., t * 1.9 - h.z * .9);
    if (k > 0.) cover = max(cover, clamp((mix(.07, .46, k) - max(length(toScreen * (q - at)), .62 * length(q - at))) / aa + .5, 0., 1.));
  }
  return cover;
}
`;
const BORDER = (dots) => `float edgeB = 1.;
{ vec2 toB = min(vRevealW.xz - uBorder.xy, uBorder.zw - vRevealW.xz);
  float inB = min(toB.x, toB.y);
  if (inB < ${FADE} + 2.) {
  ${dots ? `float px = .7 * max(length(dFdx(vRevealW.xz)), length(dFdy(vRevealW.xz)));
    float size = clamp(log2(px * 5. / ${PITCH}), 0., 3.), step0 = min(floor(size), 2.), pitch = ${PITCH} * exp2(step0);
    mat2 J = mat2(dFdx(vRevealW.xz), dFdy(vRevealW.xz)); float area = abs(determinant(J));
    mat2 flat2 = area > 1e-9 ? inverse(J) * sqrt(area) : mat2(1.);
    float next = smoothstep(.65, 1., size - step0), t = clamp(inB / ${FADE}, 0., 1.);
    edgeB = next < 1. ? specks(vRevealW.xz, pitch, max(sqrt(area) / pitch, 1e-3), flat2) : 0.;
    if (next > 0.) edgeB = mix(edgeB, specks(vRevealW.xz, pitch * 2., max(sqrt(area) / pitch * .5, 1e-3), flat2), next);
    edgeB = mix(edgeB, .45 * t, smoothstep(.4, .9, px / (${PITCH} * 8.))); // too far for dots: their average
    edgeB = max(edgeB, smoothstep(.22, 1., t));
    ${dots === 'ground' ? 'if (edgeB < .99) edgeB += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) * .25;\n    if (vRevealW.y < -.05) edgeB = 0.; // the bed goes, the sea above it carries the dots' : ''}
    if (edgeB < .02) discard;`
    : `float t = clamp(inB / ${FADE}, 0., 1.);
    if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= t * 1.5) discard;`}
  } }`;
// The sea turns opaque as it nears the dots, so the bed can stop under it without a line.
const SETTLE = { ground: '\ngl_FragColor.a *= edgeB;', sea: `
{ vec2 toB = min(vRevealW.xz - uBorder.xy, uBorder.zw - vRevealW.xz);
  gl_FragColor.a = mix(1., gl_FragColor.a, smoothstep(${FADE} + 2., ${FADE} + 28., min(toB.x, toB.y))) * edgeB; }` };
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
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${(material.userData.clay?.paper || [.945, .942, .934]).map((v) => v.toFixed(3))}), maquette);` : 'float maquette = 0.0;')
    + (material.userData.fresh ? FRESH : '');
  // The opening glow only runs on the opening flight. Once built,
  // only the Existant/Projet section line can affect the finished image.
  const end = survey ? SOLID_END : SECTION;
  const dots = material.userData.dots || '';
  const lit = !!(material.isMeshStandardMaterial && !material.userData.glass && material.userData.dots !== 'sea' && light.field.value);
  const blank = survey && !material.transparent && material.fog !== false && !material.isPointsMaterial;
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    inject(sh, (blank ? PAPER_FRAG : survey ? SOLID_FRAG : '') + BORDER(dots), end + (dots ? SETTLE[dots] : ''), clay);
    if (material.isMeshStandardMaterial && paper) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', `
        metalnessFactor *= 1.0 - maquette;
        roughnessFactor = mix(roughnessFactor, .86, maquette);
        normal = normalize(mix(normal, nonPerturbedNormal, maquette * .76));
        #include <lights_physical_fragment>`);
    }
    if (lit) lightField(sh);
    if (material.userData.sight) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n{ float k = seen(vRevealW, 32., 46.); if (k < 1. && grain() > k) discard; }');
      addSight(sh);
    }
  };
  material.customProgramCacheKey = () => 'reveal7|' + !!material.userData.sight + survey + '|' + blank + '|' + prevKey + '|' + dots + '|' + lit + '|' + clay;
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
  const m = new THREE.PointsMaterial({ color: 0x2a231d, size, sizeAttenuation: true, transparent: true, opacity: 1, depthWrite: false });
  m.onBeforeCompile = (sh) => { inject(sh,
    `float rd = distance(vRevealW.xz, uCenter); if (rd > uWire || length(gl_PointCoord - .5) > .5) discard;`,
    `{ float rd2 = distance(vRevealW.xz, uCenter);
       float head = smoothstep(uWire - 18.0, uWire, rd2);
       float behind = smoothstep(uSolid - 8.0, uSolid + 3.0, rd2);
       gl_FragColor.rgb = mix(gl_FragColor.rgb, uGlow, head * 0.7);
       gl_FragColor.a *= behind * min(1., vTone + .3 * head); }`);
    // Like an engraving: faces turned from the sun print darker, faces turned from us not at all.
    sh.vertexShader = 'varying float vTone;\n' + sh.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
      bool sided = dot(normal, normal) > .1;
      vTone = sided ? 1. - .3 * max(0., dot(normal, normalize(vec3(.45, .82, .36)))) : .9;
      gl_PointSize = max(gl_PointSize, 2.7);
      gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1. - min(.5, .45 / length(mvPosition.xyz))), 1.); // just in front of its surface
      if (sided && dot(normal, cameraPosition - vRevealW) < 0.) gl_Position = vec4(2., 2., 2., 1.);`);
    sh.fragmentShader = 'varying float vTone;\n' + sh.fragmentShader; };
  m.customProgramCacheKey = () => 'reveal-dots7';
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
