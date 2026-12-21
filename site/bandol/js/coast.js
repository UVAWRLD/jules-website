import * as THREE from 'three';

// Fixed world directions keep the horizon level during the long zoom from
// the site to the terrace. Draw at far depth after opaque objects, before
// glass. The court reflection camera sees the same sky as the visitor.
export function coast(clay) {
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { paper: clay },
    depthWrite: false,
    vertexShader: `
      varying vec3 bearing;
      void main() {
        vec2 plane = (position.xy + vec2(projectionMatrix[2].xy)) /
                     vec2(projectionMatrix[0].x, projectionMatrix[1].y);
        bearing = vec3(plane, -1.) * mat3(viewMatrix);
        gl_Position = vec4(position.xy, 1., 1.);
      }`,
    fragmentShader: `
      uniform float paper;
      varying vec3 bearing;
      float hash(vec2 p) {
        vec3 p3 = fract(p.xyx * vec3(.1031,.1030,.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), t = fract(p);
        t = t*t*(3.-2.*t);
        return mix(mix(hash(i),hash(i+vec2(1,0)),t.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),t.x),t.y);
      }
      float field(vec2 p) {
        float h = .0, w = .52;
        for (int i=0; i<5; i++) {
          h += w*noise(p);
          p = mat2(1.6,1.24,-1.24,1.6)*p + 3.29;
          w *= .49;
        }
        return h;
      }
      void main() {
        vec3 d = normalize(bearing);
        // Transition to the paper surround below the surveyed site.
        float air = smoothstep(-.17, -.045, d.y) * (1.-paper);
        if (air < .001) discard;
        float h = max(.0, d.y);
        float glow = max(.0, dot(normalize(vec3(90.,150.,115.)), d));
        vec3 haze = vec3(.79,.91,1.07);
        vec3 sky = mix(haze, vec3(.125,.379,.895), 1.-exp(-6.4*h));
        sky += vec3(1.,.88,.70) * (.19*pow(glow,4.) + 2.5*pow(glow,120.));
        vec2 cloud = 2.5*d.xz/(h+.117);
        float vapour = field(cloud);
        float density = smoothstep(.445,.66,vapour)*smoothstep(.018,.155,h);
        sky = mix(sky, mix(vec3(1.53,1.58,1.6),vec3(.82,.92,1.04),smoothstep(.58,.77,vapour)), density);
        // Layered, atmospheric inland ridges. Leave the sea side open.
        float land = smoothstep(-.48,.71,-d.x-d.z*.53);
        for (int i=0; i<2; ++i) {
          float ridge = land * (.022+.112*field(d.xz*vec2(6.,9.)+float(i)*8.)-.031*float(i));
          sky = mix(sky, mix(vec3(.5,.64,.73),vec3(.31,.44,.49),float(i)),
                    land*(1.-smoothstep(ridge-.003, ridge+.003,d.y)));
        }
        sky = mix(sky, mix(vec3(.32,.53,.63), haze, land), 1.-smoothstep(-.006,.0,d.y));
        gl_FragColor = vec4(mix(vec3(.86,.825,.77), sky, air),1.);
      }`,
  }));
  sky.name = 'Horizon';
  sky.frustumCulled = false;
  sky.renderOrder = 10000;
  sky.raycast = () => {};
  sky.userData.backdrop = true;
  return sky;
}
