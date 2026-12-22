import * as THREE from 'three';

// What stands around the Capelan, by compass bearing: the Sainte-Baume to the north, Le Castellet and
// La Cadière before it, the Gros Cerveau and Mont Caume to the east, Cap Sicié and Bendor to the
// south-east, the cliffs of La Ciotat to the west, open sea between them. Heights are true angles
// (a 1,100 m ridge at 20 km is 3 degrees), so the hills sit low, as they do from the club.
// Fixed world directions keep the horizon level during the long zoom from the site to the terrace.
// Drawn at far depth after opaque objects, before glass. The court reflections see the same sky.
// Each entry: bearing, half width, height (degrees). North is 0, east 90.
const RANGES = [
  { haze: .80, rough: .16, rock: .55, peaks: [[4, 17, 2.95], [-10, 7, 2.3], [21, 9, 2.35], [36, 9, 1.7], [-66, 9, 1.5], [-55, 9, .95], [66, 9, 2.95], [52, 9, 2.0], [84, 9, 1.75]] },
  { haze: .58, rough: .2, rock: .4, peaks: [[-34, 13, 1.1], [-12, 11, 1.25], [12, 12, 1.65], [34, 12, 1.5], [74, 13, 3.1], [92, 9, 2.1], [57, 9, 1.9], [139, 9, 1.65], [127, 9, .85], [-74, 4.5, .75]] },
  { haze: .30, rough: .26, rock: .1, peaks: [[-40, 18, .55], [-8, 18, 1.0], [26, 20, 1.3], [58, 18, 1.15], [90, 16, .85], [112, 12, .42]] },
];
const glsl = (n) => n.toFixed(4);
const rad = (n) => glsl(n * Math.PI / 180);

// The panorama is worked out once, when the page opens, then only looked up: x is the bearing, y the
// height, finest around the horizon.
const LOW = '-.2', MID = '.35', SHARE = '.7';

export function coast(clay, renderer, wide = 8192) {
  const paint = new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false,
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      varying vec2 at;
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
      // Octaves finer than a pixel are left out, so nothing shimmers.
      float field(vec2 p, float px) {
        float h = 0., w = .5, sum = 0.;
        for (int i=0; i<8; i++) {
          float keep = 1. - smoothstep(.35, .9, px);
          if (keep <= 0.) break;
          h += w*keep*noise(p); sum += w*keep;
          p = mat2(1.6,1.24,-1.24,1.6)*p + 3.29; px *= 2.03;
          w *= .52;
        }
        return h / max(sum, .001);
      }
      float peak(float az, float at, float wide, float high) {
        float q = (az - at) / wide;
        return high * exp(-q*q*(.55 + .45*q*q));
      }
      ${RANGES.map(({ peaks }, i) => `float range${i}(float az) { float h = 0.;
        ${peaks.map(([at, wide, high]) => `h = max(h, peak(az, ${rad(at)}, ${rad(wide)}, ${rad(high)}));`).join(' ')}
        return h; }`).join('\n')}
      // Garrigue, pine and pale limestone on a slope lit from the south-east.
      vec3 slope(float az, float el, float top, float seed, float rock, float px) {
        vec2 p = vec2(az*26., el*70.) + seed;
        float fold = field(p, px*40.), step1 = field(p + vec2(.22,-.16), px*40.);
        float lit = clamp(.5 + (fold - step1)*3.4, 0., 1.);
        float cover = field(vec2(az*150., el*330.) + seed*3., px*200.);
        vec3 green = mix(vec3(.075,.115,.062), vec3(.185,.205,.105), cover);
        vec3 stone = vec3(.58,.54,.46);
        float bare = rock * smoothstep(.46, .66, fold*.6 + cover*.4 + .22*smoothstep(.45, 1., el/max(top,.001)));
        return mix(green, stone, bare) * (.5 + 1.05*lit);
      }
      void main() {
        float az = (at.x - .5) * 6.2831853;
        float el = at.y < ${SHARE} ? mix(${LOW}, ${MID}, at.y / ${SHARE}) : mix(${MID}, 1., (at.y - ${SHARE}) / (1. - ${SHARE}));
        vec3 d = vec3(sin(az) * sqrt(1. - el*el), el, -cos(az) * sqrt(1. - el*el));
        float px = ${(2 * Math.PI / wide).toFixed(7)};
        float h = max(0., el);
        vec3 sunward = normalize(vec3(90.,106.,115.));
        float glow = max(0., dot(sunward, d));
        vec3 haze = vec3(.80,.905,1.02);
        vec3 sky = mix(haze, vec3(.30,.56,.98), 1.-exp(-9.*h));
        sky = mix(sky, vec3(.085,.27,.72), 1.-exp(-1.55*h));
        sky += vec3(1.,.9,.74) * (.16*pow(glow,5.) + 2.5*pow(glow,160.));

        // High cirrus, combed by the wind.
        vec2 high = d.xz/(h+.16);
        vec2 comb = mat2(.86,.5,-.5,.86)*high;
        float bend = field(comb*.7+4., px*6.);
        float cirrus = field(vec2(comb.x*.55 + bend*1.5, comb.y*3.6 + bend*2.2), px*22.);
        cirrus = smoothstep(.5,.86,cirrus) * smoothstep(.36,.62,field(comb*.42+9.,px*3.)) * smoothstep(.05,.3,h);
        sky = mix(sky, vec3(1.18,1.21,1.26), cirrus*.62);
        // Fair weather cumulus standing over the hills: flat below, billowing above.
        float bank = smoothstep(.05,.085,el)*(1.-smoothstep(.2,.42,el));
        if (bank > 0.) {
          vec2 puff = vec2(az*5.2, el*13.) + 21.;
          vec2 curl = vec2(field(puff*1.9+3., px*24.), field(puff*1.9+8., px*24.)) - .5;
          vec2 at = puff + curl*.55;
          float body = field(at, px*13.), rim = field(at + vec2(.16,.2), px*13.);
          float crisp = field(at*4.3 + 5., px*56.) - .5;
          float sparse = smoothstep(.42,.72,noise(vec2(az*2.3+3., el*3.+1.3)));
          float dens = body + crisp*.17 + sparse*.13;
          float veil = smoothstep(.565,.70, dens) * bank * sparse;
          float bright = clamp(.52 + (body-rim)*2.6 + crisp*.5, 0., 1.);
          sky = mix(sky, mix(vec3(.80,.87,.98), vec3(1.42,1.41,1.38), bright), veil*.92);
        }

        // Sea to the horizon: it mirrors the low sky more and more with distance.
        if (el < 0.) {
          float graze = pow(1. + max(el,-1.), 5.);
          vec3 sea = mix(vec3(.018,.12,.175), vec3(.36,.56,.80), .16 + .42*graze);
          sea *= .95 + .1*field(vec2(az*60., .5/max(-el,.004)), px*90.);
          sky = mix(sea, haze*.92, .55*exp(el*260.));
        } else sky = mix(sky, haze, .35*exp(-el*70.));

        ${RANGES.map(({ haze, rough, rock }, i) => `{
          float base = range${i}(az);
          float jag = field(vec2(az*${glsl([34, 46, 60][i])}, ${i}.7), px*${glsl([34, 46, 60][i])}) - .5;
          float top = base * (1. + ${glsl(rough * 2)}*jag) - .0022;
          float cover = smoothstep(-px, px, top - el) * smoothstep(-.0022-px, -.0022+px, el);
          if (cover > 0.) {
            vec3 land = slope(az, el, top, ${i * 17}.3, ${glsl(rock)}, px);
            float mist = ${glsl(haze)} + (1.-${glsl(haze)})*.42*exp(-max(el,0.)*${glsl([75, 90, 120][i])});
            sky = mix(sky, mix(land, haze*vec3(.80,.86,.93), mist), cover);
          }
        }`).join('\n')}

        // The wooded slopes of Bandol just past the site; they run down into the sea at each end.
        float town = smoothstep(-1.25,-.8,az) * (1.-smoothstep(1.7,2.05,az));
        float crowns = field(vec2(az*95., 5.), px*95.), swell = field(vec2(az*9., 2.), px*9.);
        float top = mix(-.3, .003 + .012*swell + .006*crowns, pow(town, .3));
        float shown = smoothstep(-px, px, top - el);
        if (shown > 0.) {
          // Crowns catch the light on top and go dark between; streets and clearings break them up.
          vec2 tree = vec2(az*120., el*250.);
          float leafy = field(tree, px*190.), above = field(tree + vec2(-.18,.5), px*190.);
          vec3 wood = mix(vec3(.034,.06,.028), vec3(.15,.185,.075), clamp(.42 + (leafy-above)*2.2 + (leafy-.5)*1.1, 0., 1.));
          wood *= .7 + .6*field(vec2(az*16.,el*46.)+4., px*46.);
          wood = mix(wood, vec3(.36,.33,.26), .4*smoothstep(.6,.74,field(vec2(az*44.,el*150.)+9., px*110.)));
          sky = mix(sky, mix(wood, haze*vec3(.80,.86,.93), .16 + .26*smoothstep(-.06,.012,el)), shown);
        }
        // Bendor, a kilometre off the point.
        float isle = (az-2.29)/.125;
        if (abs(isle) < 1.) {
          float crest = (.0125*pow(1.-isle*isle,.45))*(.55+.75*field(vec2(az*70.,8.),px*70.));
          float on = smoothstep(-px,px,crest-el)*smoothstep(-.0062-px,-.0062+px,el);
          vec3 rockwood = mix(vec3(.44,.40,.33), mix(vec3(.05,.085,.04),vec3(.16,.2,.09),field(vec2(az*260.,el*420.),px*300.)), smoothstep(-.004,-.0012,el));
          sky = mix(sky, mix(rockwood, haze*vec3(.80,.86,.93), .2), on);
        }
        gl_FragColor = vec4(sky, 1.);
      }`,
  });
  const view = new THREE.WebGLRenderTarget(wide, wide / 8, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), paint);
  quad.frustumCulled = false;
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(view);
  renderer.render(quad, new THREE.Camera());
  renderer.setRenderTarget(before);
  paint.dispose();
  const sky = new THREE.Mesh(quad.geometry, new THREE.ShaderMaterial({
    uniforms: { paper: clay, view: { value: view.texture } },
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
      uniform float paper; uniform sampler2D view;
      varying vec3 bearing;
      void main() {
        vec3 d = normalize(bearing);
        // Transition to the paper surround below the surveyed site.
        float air = smoothstep(-.2, -.1, d.y) * (1.-paper);
        if (air < .001) discard;
        float y = d.y < ${MID} ? (d.y - (${LOW})) / (${MID} - (${LOW})) * ${SHARE} : ${SHARE} + (d.y - ${MID}) / (1. - ${MID}) * (1. - ${SHARE});
        vec3 sky = textureLod(view, vec2(atan(d.x, -d.z) / 6.2831853 + .5, y), 0.).rgb;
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
