// Cycles produces one seamless linear height field per family. Keep scale,
// tint, grazing sheen and the construction joints editable in metres here.
import * as THREE from 'three';

const fields = {};
export async function loadFinishes(anisotropy) {
  const loader = new THREE.TextureLoader();
  await Promise.all(['composite', 'linen', 'mineral'].map(async name => {
    const map = await loader.loadAsync('assets/relief/' + name + '.jpg');
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = Math.min(8, anisotropy);
    fields[name] = map;
  }));
}

// period in metres, bump height in metres, linear albedo variation, roughness
const finishes = {
  deck: ['composite', 1.24, .0015, .44, .57],
  tile: ['mineral', 1.19, .0014, .32, .54],
  vinyl: ['composite', 2.2, .00094, .21, .47],
  canvas: ['linen', .166, .00075, .47, .83],
  rug: ['linen', .315, .0013, .58, .94],
  plaster: ['mineral', .59, .0012, .21, .82],
  metal: ['composite', .43, .00017, .14, .37],
  ash: ['composite', .97, .00089, .5, .6],
};

// Signed distance from the nearest joint. Filter in screen space even on
// oblique views. Full-length staggered planks avoid a short repeating grid.
const joints = board => `
  vec2 coords = vMapUv * ${board ? 'vec2(1.24 / 3.6, 1.24 / .15)' : 'vec2(1.19 / .6)'};
  vec2 footprint = max(fwidth(coords), vec2(.0001));
  ${board ? 'coords.x += floor(coords.y) * .381966;' : ''}
  vec2 distanceToJoint = .5 - abs(fract(coords) - .5);
  vec2 halfJoint = ${board ? 'vec2(.00058, .016)' : 'vec2(.004)'};
  vec2 gap = 1.0 - smoothstep(halfJoint - .55 * footprint, halfJoint + .55 * footprint, distanceToJoint);
  gap *= min(vec2(1.), 2. * halfJoint / footprint);
  float joint = max(gap.x, gap.y);
  vec2 shoulder = halfJoint + max(halfJoint * 1.9, footprint);
  vec2 easing = (1. - smoothstep(halfJoint, shoulder, distanceToJoint))
    * min(vec2(1.), 3.0 * halfJoint / footprint);
  float recess = max(easing.x, easing.y);
  diffuseColor.rgb *= 1. - .16 * recess;
  float tint = fract(sin(dot(floor(coords), vec2(13.3, 47.4))) * 893.74);
  diffuseColor.rgb *= (1.0 - .64 * joint) * (.907 + .186 * tint);
`;

export function finish(kind, color, metalness = 0) {
  const [family, period, bumpScale, variation, roughness] = finishes[kind];
  const map = fields[family].clone();
  map.repeat.setScalar(1 / period);
  const m = new THREE.MeshStandardMaterial({ color, map, bumpMap: map, bumpScale, roughness, metalness });
  m.userData.floor = ['deck', 'tile', 'rug', 'vinyl'].includes(kind);
  const seams = kind === 'tile' || kind === 'deck' ? joints(kind === 'deck') : '';
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      float grain = texture2D(map, vMapUv).r - .5;
      // Remove illumination at the scale of the weave. The broad variation
      // is sampled separately so roughness and pigment do not move in lockstep.
      float cloud = texture2D(map, vMapUv.yx * .147 + vec2(.31,.57)).r - .5;
      diffuseColor.rgb *= 1. + (grain + .63 * cloud) * ${variation.toFixed(3)};
      ${seams}
      ${kind === 'rug' ? `
        vec2 border = vec2(2.015, .9825) - abs(vMapUv * .315 - vec2(5.7, 11.697));
        float hem = min(border.x, border.y);
        diffuseColor.rgb *= .78 + .22 * smoothstep(.029, .038, abs(hem - .08));
      ` : ''}
    `).replace('#include <roughnessmap_fragment>', `
      float roughnessFactor = clamp(roughness - .28 * grain + .37 * cloud ${seams ? '+ .22 * joint' : ''}, .18, .98);
    `).replace('#include <normal_fragment_maps>', `
      // perturbNormalArb normalises its screen-space basis. Convert height
      // in metres into a slope over each pixel, limiting grazing highlights.
      float microHeight = bumpScale * grain ${seams ? '- .0024 * recess' : ''};
      vec2 span = max(vec2(length(dFdx(vViewPosition)), length(dFdy(vViewPosition))), vec2(.00065));
      vec2 slope = vec2(dFdx(microHeight), dFdy(microHeight)) / span;
      normal = perturbNormalArb(-vViewPosition, normal, clamp(slope, -.33, .33), faceDirection);
      ${family === 'linen' ? `
        float nap = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.);
        diffuseColor.rgb *= 1. + .28 * nap;
      ` : ''}
    `);
  };
  m.customProgramCacheKey = () => 'finish|' + kind;
  return m;
}
