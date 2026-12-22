// The light of the Cycles renders, in the live 3D. tools/bandol-cycles.py works out, at every half metre
// round the club house, what reaches a surface from six sides: sky, and sun bounced off walls and ground.
// The sun itself stays live, with its shadows. The photographs' tone curve comes with it (curve.gz).
import * as THREE from 'three';
import { get, gunzip } from './net.js';

const VERSION = 'l2';
const PHOTO = 3.2; // the renders show the painted sky at this strength: everything else is brought down to it
const RANGE = 4 / PHOTO;
// As FIELDS in the tool: club-local corner, size (m), points.
const FIELDS = {
  site: { corner: [-14, -1.5, -16], size: [40, 10.5, 52], points: [80, 21, 104] },
  rdc: { corner: [-10, -.4, -13], size: [24, 4, 28], points: [60, 10, 70] },
  etage: { corner: [-10, 2.8, -13], size: [24, 4, 28], points: [60, 10, 70] },
};
export const SUN = 8 / PHOTO, SUN_COLOR = new THREE.Color().setRGB(1, .83, .62), EXPOSURE = 2 ** .3 * PHOTO;
// Out in the open: east, west, up, down, south, north.
const OPEN = [[.353, .477, .647], [.306, .342, .38], [.26, .442, .769], [.356, .324, .281], [.405, .49, .597], [.339, .437, .581]].map((c) => new THREE.Vector3(...c).divideScalar(PHOTO));

export const light = {
  field: { value: null }, corner: { value: new THREE.Vector3() }, size: { value: new THREE.Vector3(1, 1, 1) },
  points: { value: new THREE.Vector3(1, 1, 1) }, open: { value: OPEN }, origin: { value: new THREE.Vector3() },
};
const ready = {};
let wanted = 'site';
function show(name) {
  wanted = name;
  const key = ready[name] ? name : 'site', f = FIELDS[key];
  if (!ready[key]) return;
  light.field.value = ready[key];
  light.corner.value.set(...f.corner); light.size.value.set(...f.size); light.points.value.set(...f.points);
}
export const showLight = show;

async function bytes(name, count) {
  let b = await get(`assets/light/${name}.gz?v=${VERSION}`, 'arrayBuffer');
  if (b.byteLength !== count) b = await gunzip(b);
  if (b.byteLength !== count) throw new Error('size of ' + name);
  const rgb = new Uint8Array(b), out = new Uint8Array(count / 3 * 4);
  for (let i = 0, j = 0; i < count; i += 3, j += 4) { out[j] = rgb[i]; out[j + 1] = rgb[i + 1]; out[j + 2] = rgb[i + 2]; out[j + 3] = 255; }
  return out;
}
function volume(data, w, h, d) {
  const t = new THREE.Data3DTexture(data, w, h, d);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
async function load(name) {
  const [x, y, z] = FIELDS[name].points;
  ready[name] = volume(await bytes(name, x * y * z * 18), x, y, z * 6);
}
export const curve = { value: null };
export async function loadLight() {
  await Promise.all([load('site'), bytes('curve', 40 ** 3 * 3).then((d) => { curve.value = volume(d, 40, 40, 40); })]);
  show('site');
}
/** The rooms' own light, with the roofs lifted off: fetched once the page is up. */
export const loadRooms = () => Promise.all(['rdc', 'etage'].map(load)).then(() => show(wanted)).catch((e) => console.warn('light', e));
export const lightTextures = () => [...Object.values(ready), curve.value];

/** Replaces sky and bounce light in a standard material. Expects vRevealW and maquette (reveal.js). */
export function lightField(sh) {
  Object.assign(sh.uniforms, { uField: light.field, uFieldCorner: light.corner, uFieldSize: light.size, uFieldPoints: light.points, uFieldOpen: light.open, uFieldOrigin: light.origin });
  sh.fragmentShader = `uniform highp sampler3D uField;
    uniform vec3 uFieldCorner, uFieldSize, uFieldPoints, uFieldOrigin, uFieldOpen[6];
    vec3 fieldSide(vec3 at, float side) { vec3 c = texture(uField, vec3(at.xy, (side + at.z) / 6.)).rgb; return c * c; }
  ` + sh.fragmentShader.replace('#include <lights_fragment_maps>', `
    vec3 fieldHere, fieldFree;
    {
      vec3 gW = inverseTransformDirection(nonPerturbedNormal, viewMatrix), nW = inverseTransformDirection(normalize(mix(nonPerturbedNormal, normal, .5)), viewMatrix); // light from all round softens the relief
      vec3 cell = uFieldSize / uFieldPoints, w = nW * nW, s = vec3(lessThan(nW, vec3(0.)));
      vec3 at = (vRevealW - uFieldOrigin + .62 * cell * gW - uFieldCorner) / uFieldSize;
      vec3 rim = min(at, 1. - at) * uFieldSize;
      float inside = smoothstep(0., 2., min(rim.x, rim.z)) * smoothstep(0., 1.5, rim.y + step(at.y, .5) * 2.);
      fieldFree = w.x * uFieldOpen[int(s.x)] + w.y * uFieldOpen[2 + int(s.y)] + w.z * uFieldOpen[4 + int(s.z)];
      fieldHere = fieldFree;
      if (inside > 0.) {
        at = clamp(at, .5 / uFieldPoints, 1. - .5 / uFieldPoints);
        fieldHere = mix(fieldFree, ${RANGE.toFixed(4)} * (w.x * fieldSide(at, s.x) + w.y * fieldSide(at, 2. + s.y) + w.z * fieldSide(at, 4. + s.z)), inside);
      }
      // The white model's sun is twice as strong, and so is the light round the club house in it.
      fieldHere *= 1. + 1.2 * uClay; fieldFree *= 1. + 1.2 * uClay;
    }
    // Matt surfaces mirror nothing sharp: the field serves for their sheen too, and the sky map is left alone.
    bool mirrors = material.roughness < .72 || maquette > 0.;
    if (maquette > 0.) iblIrradiance += getIBLIrradiance(geometryNormal);
    radiance += mirrors ? getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) : fieldHere;`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse = mix(material.diffuseColor * fieldHere, reflectedLight.indirectDiffuse, maquette);
      // A sheltered surface reflects less sky.
      if (mirrors) reflectedLight.indirectSpecular *= mix(clamp(dot(fieldHere, vec3(.2126, .7152, .0722)) / dot(fieldFree, vec3(.2126, .7152, .0722)), 0., 1.), 1., maquette);`);
}

// The curve alone fades bright colours to pastel (Jules): colour, contrast and warmth are put back after it.
export const grade = { value: new THREE.Vector3(1.3, .35, .004) };

/** The photographs' tone curve in the output pass; the white model keeps its own. */
export function photoTone(output, clay) {
  Object.assign(output.uniforms, { uCurve: curve, uPaper: clay, uPhoto: { value: EXPOSURE }, uGrade: grade });
  const m = output.material;
  // A cube of colours needs GLSL 3; the pass is written in GLSL 1.
  m.glslVersion = THREE.GLSL3;
  m.vertexShader = '#define attribute in\n#define varying out\n' + m.vertexShader;
  m.needsUpdate = true;
  m.fragmentShader = m.fragmentShader
    .replace('precision highp float;', `precision highp float;
      #define varying in
      #define texture2D texture
      layout(location = 0) out highp vec4 pc_fragColor;
      #define gl_FragColor pc_fragColor`)
    .replace('uniform sampler2D tDiffuse', `precision highp sampler3D;
      uniform sampler3D uCurve; uniform float uPaper, uPhoto; uniform vec3 uGrade;
      vec3 photoCurve(vec3 c) {
        vec3 x = clamp((log2(max(c * uPhoto, 1e-7) / .18) + 10.) / 16.5, 0., 1.);
        c = texture(uCurve, (x * 39. + .5) / 40.).rgb; // drawn for the screen: undo its gamma, the pass adds it back
        float l = dot(c, vec3(.2126, .7152, .0722));
        c = mix(c, c * c * (3. - 2. * c), uGrade.y * smoothstep(.12, .55, l)); // contrast in the light only: shade stays open
        l = dot(c, vec3(.2126, .7152, .0722));
        c = mix(vec3(l), c, uGrade.x);
        c = clamp(c * (1. + uGrade.z * vec3(1., .1, -1.6) * smoothstep(.15, .8, l)), 0., 1.); // the warmth sits in the light, shadows stay cool
        return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c));
      }
      uniform sampler2D tDiffuse`)
    .replace(/gl_FragColor\.rgb = ACESFilmicToneMapping\( gl_FragColor\.rgb \);/, 'gl_FragColor.rgb = mix(photoCurve(gl_FragColor.rgb), ACESFilmicToneMapping(gl_FragColor.rgb), uPaper);');
}
