// Greenery, court fences and houses close to the camera clear where they stand between the eye and the club house.
import * as THREE from 'three';

// Centre of the club house and its terraces in world metres, w = on or off. Set by main.js.
export const sight = { value: new THREE.Vector4(0, 0, 0, 0) };
export const GRAIN = `float grain() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); }
`;
// seen(world, near, far): 1 = solid. Clears within `near` metres of the camera, untouched past `far`.
export const SIGHT = `uniform vec4 uSight;
float seen(vec3 w, float near, float far) {
  vec3 ray = w - cameraPosition; float d = length(ray); ray /= d;
  float t = dot(uSight.xyz - cameraPosition, ray);
  vec3 q = abs(cameraPosition + ray * t - uSight.xyz) - vec3(8.5, 4., 14.5);
  float covers = 1. - smoothstep(.5, 5., length(max(q, 0.)));
  return 1. - .92 * uSight.w * covers * smoothstep(0., 4., t - 8. - d) * (1. - smoothstep(near, far, d));
}
${GRAIN}`;
export const addSight = (sh) => { sh.uniforms.uSight = sight; sh.fragmentShader = SIGHT + sh.fragmentShader; };
// A house clears as a whole, or its walls would still fill the picture round the hole. Runs per vertex:
// house = centre x, centre z, radius, top of the roof.
export const HOUSE_SIGHT = `uniform vec4 uSight; attribute vec4 house; varying float vClear;
float clearHouse() {
  vec2 eye = cameraPosition.xz, way = uSight.xz - eye, to = house.xy - eye;
  float L = max(length(way), .01); way /= L;
  float along = dot(to, way), side = abs(to.x * way.y - to.y * way.x), s = clamp(along / L, 0., 1.);
  float line = mix(cameraPosition.y, uSight.y - 4., s);                     // lowest sight line to the club house here
  float covers = (1. - smoothstep(0., 6., side - house.z - 4. - 13. * s))   // across the view of it
    * smoothstep(-house.z - 3., -house.z, along) * (1. - smoothstep(L - 18., L - 12., along)) // in front of it
    * smoothstep(-2.5, -.5, house.w - line) * (1. - smoothstep(75., 95., length(to)));
  float within = (1. - smoothstep(1., 5., length(to) - house.z)) * smoothstep(-1., 1., house.w - cameraPosition.y);
  return uSight.w * max(covers, within);
}
`;
