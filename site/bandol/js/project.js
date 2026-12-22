// Metres in the same orientation as the drawing in plan/index.html.
// x points north, z points east. Rotate the whole drawing once at the site origin.
import * as THREE from 'three';
import { cushion, profile, turned } from './profiles.js';
import { finish, grainUV, metric } from './finishes.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { landscape, oliveSpray, cycad } from './landscape.js';
import { pbr, tileMaterial } from './materials.js';
import { scooter, channels } from './geo.js';
import { PLAN_ORIGIN } from './config.js';
import { FLOORS, RDC_FOOT, R1_FOOT } from './plan-data.js';
import { figure, FIG } from './people.js';
import { bank, bed, kerb, soften } from './edges.js';
import { tarmacAt } from './tarmac.js';
import { litter } from './wear.js';
import { rooms as roomDetails, outside, gear } from './details.js';

const PI = Math.PI;
const FINISH = .26, STOREY = 3.1;
const turn = PI / 2;
const shell = (color, opts) => new THREE.MeshStandardMaterial({ color, roughness: .76, ...opts });

// Scale UVs in metres so limestone courses, boards and tile joints continue at the openings.
function mapUV(g, x, y, z) {
  const { position: p, normal: n, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const side = Math.abs(n.getX(i)) > .7, flat = Math.abs(n.getY(i)) > .7;
    uv.setXY(i, side ? p.getZ(i) + z : p.getX(i) + x, flat ? p.getZ(i) + z : p.getY(i) + y);
  }
  g.userData.metric = true;
  return g;
}

function add(g, geo, mat, x = 0, y = 0, z = 0, angle = 0) {
  if (mat.userData.metric) metric(geo); // turned and tubular pieces, in metres
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = angle;
  mesh.receiveShadow = mesh.castShadow = !mat.transparent;
  if (mat.userData.glass) mesh.userData.glass = true;
  g.add(mesh);
  return mesh;
}
function group(g, x = 0, y = 0, z = 0, angle = 0) {
  const t = new THREE.Group();
  t.position.set(x, y, z);
  t.rotation.y = angle;
  g.add(t);
  return t;
}
// Sample the packed limestone cavity field once during construction. On the
// porch and fireplace the coursing also affects the silhouette and casts shadows.
function masonryField(map) {
  if (!map.image?.width) return null;
  const canvas = document.createElement('canvas');
  const n = canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(map.image, 0, 0, n, n);
  const pixels = ctx.getImageData(0, 0, n, n).data;
  const wrap = x => Math.floor((x - Math.floor(x)) * n);
  return (u, v) => {
    const value = pixels[(wrap(-v * map.repeat.y) * n + wrap(u * map.repeat.x)) * 4];
    return .012 * THREE.MathUtils.clamp((value - 200) / 55, -1, 1);
  };
}

// Boxes and cylinders take the bottom elevation, not the centre, for floor-mounted fittings.
function box(g, m, x, y, z, w, h, d, round = 0, sculpt = false) {
  const relief = m.masonry && h > .28 && (sculpt || d > .04 && w < 2);
  const geo = relief ? new THREE.BoxGeometry(w, h, d, Math.ceil(w/.055), Math.ceil(h/.049), Math.ceil(d/.055))
    : round ? new RoundedBoxGeometry(w, h, d, 1, round) : new THREE.BoxGeometry(w, h, d);
  if (m.userData.grain) grainUV(geo, w, h, d, x * 3.1 + y * 7.7 + z * 5.3);
  else if (m.map) mapUV(geo, x, y + h / 2, z);
  if (relief) {
    const { position: p, uv, normal } = geo.attributes;
    for (let i = 0; i < p.count; i++) {
      const side = Math.abs(normal.getX(i)) > .5;
      if (Math.abs(normal.getY(i)) > .5) continue;
      const edge = Math.min(h/2 - Math.abs(p.getY(i)),
        side ? d/2 - Math.abs(p.getZ(i)) : w/2 - Math.abs(p.getX(i)));
      if (edge < .001) continue; // welded boundaries at the caps and corners
      const height = m.masonry(uv.getX(i), uv.getY(i));
      p.setX(i, p.getX(i) + height*normal.getX(i));
      p.setZ(i, p.getZ(i) + height*normal.getZ(i));
    }
    geo.computeVertexNormals();
  }
  return add(g, geo, m, x, y + h / 2, z);
}
function disc(g, m, x, y, z, r, h, base = r, n = 16) {
  return add(g, new THREE.CylinderGeometry(r, base, h, n), m, x, y + h / 2, z);
}
function line(g, m, a, b, r = .015, open = false) {
  const u = new THREE.Vector3(...a), v = new THREE.Vector3(...b);
  const mid = u.clone().lerp(v, .5);
  const tube = add(g, new THREE.CylinderGeometry(r, r, u.distanceTo(v), 8, 1, open), m, ...mid.toArray());
  tube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.sub(u).normalize());
  return tube;
}
function slab(g, m, points, top, depth) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.rotateX(-turn);
  return add(g, mapUV(geo, 0, top - depth, 0), m, 0, top - depth);
}
// Loose ground: thins out into the soil instead of stopping on a cut edge.
function loose(g, geo, mat, dust) {
  const mesh = add(g, geo, soften(mat, dust));
  mesh.castShadow = false;
  return mesh;
}
function kerbs(g, mat, points, opts) {
  kerb(points, (geo, x, y, z, yaw, pitch) => {
    if (mat.map && !mat.userData.metric) mapUV(geo, x, y, z);
    add(g, geo, mat, x, y, z, yaw).rotation.z = pitch;
  }, opts);
}
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
// A deck's edge: one board laid round it, a finger proud, and boards down to the ground.
function skirt(g, m, path, top, base) {
  for (let i = 1; i < path.length; i++) {
    const [r, len] = run(g, path[i - 1], path[i]), from = i > 1 ? .12 : 0, h = top - .022 - base, rows = h > .16 ? 2 : 1;
    box(r, m.nose, (from + len + .02) / 2, top - .021, .05, len + .02 - from, .025, .14, .007);
    for (let k = 0; k < rows; k++) box(r, m.riser, len / 2, base + k * h / rows, -.011, len + .02, h / rows - (rows > 1 ? .007 : 0), .022, .004);
  }
}
function run(g, a, b, y = 0) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  return [group(g, a[0], y, a[1], -Math.atan2(dz, dx)), Math.hypot(dx, dz)];
}

// Convex sheet whose top follows a height function: roof planes and graded paving.
function sheet(g, m, poly, height, depth) {
  const xyz = [], uv = [];
  const put = (p, d) => { xyz.push(p[0], height(...p) - d, p[1]); uv.push(p[0], p[1]); };
  const area = poly.reduce((a, p, i) => { const q = poly[(i + 1) % poly.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
  const pts = area > 0 ? [...poly].reverse() : poly;
  for (let i = 1; i < pts.length - 1; i++) {
    for (const p of [pts[0], pts[i], pts[i + 1]]) put(p, 0);
    for (const p of [pts[0], pts[i + 1], pts[i]]) put(p, depth);
  }
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    for (const [q, d] of [[a, 0], [a, depth], [b, depth], [a, 0], [b, depth], [b, 0]]) put(q, d);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.userData.metric = true;
  geo.computeVertexNormals();
  return add(g, geo, m);
}
function clip(poly, f) {
  const out = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], u = f(...a), v = f(...b);
    if (u >= 0) out.push(a);
    if (u * v < 0) { const t = u / (u - v); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  return out;
}
// Wall between two plan points with a raking head. off moves it along the wall normal.
function infill(g, m, a, b, t, y0, top, off = 0) {
  const [r, len] = run(g, a, b), n = Math.max(2, Math.ceil(len / .3));
  const shape = new THREE.Shape();
  shape.moveTo(0, y0); shape.lineTo(len, y0);
  for (let i = n; i >= 0; i--) {
    const k = i / n;
    shape.lineTo(len * k, Math.max(y0 + .004, top(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)));
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  return add(r, mapUV(geo, 0, 0, 0), m, 0, 0, off - t / 2);
}
function beam(g, m, a, b, w, h) {
  const d = b.map((v, i) => v - a[i]), len = Math.hypot(...d);
  const t = group(g, ...a, -Math.atan2(d[2], d[0]));
  t.rotation.order = 'YZX';
  t.rotation.z = Math.asin(d[1] / len);
  return box(t, m, len / 2, -h, 0, len, h, w, .012);
}
// Black bar fencing, on its own posts.
function bars(g, m, a, b, y, h, pitch = .115) {
  const [f, len] = run(g, a, b, y);
  for (const v of [.08, h - .05]) box(f, m.black, len / 2, v, 0, len, .035, .035);
  for (let i = 0, n = Math.ceil(len / 1.9); i <= n; i++) box(f, m.black, len * i / n, 0, 0, .055, h + .03, .055);
  for (let i = 1, n = Math.round(len / pitch); i < n; i++) box(f, m.black, len * i / n, .1, 0, .014, h - .14, .014);
}
function louvre(g, m, x, y, z, w = 1.02, h = .56) {
  box(g, m.trim, x, y, z, w, h, .34);
  for (let j = 0; j < 7; j++) box(g, m.steel, x, y + .045 + j * (h - .09) / 7, z + .185, w - .07, .026, .09).rotation.x = .42;
}

// The lounge and both porches share one low roof: two equal slopes meeting
// on a hip that runs from the chimney down to the south-east corner.
const ROOF = [[-2.07, 8.35], [3.78, 4.96], [4.66, 6.52], [5.24, 8.43], [5.24, 15.13], [-2.07, 15.13]];
const roofY = (x, z) => 2.66 + .22 * Math.min(15.13 - z, x + 2.07);
const soffit = (x, z) => roofY(x, z) - .165;

function grassPavers() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#b0ada6';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 47;
  const rand = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
    ctx.fillStyle = rand() > .48 ? '#81906b' : '#8d926b';
    ctx.beginPath(); ctx.roundRect(i * 51.2 + 6, j * 51.2 + 6, 39.2, 39.2, 6); ctx.fill();
  }
  for (let i = 0; i < 11500; i++) {
    ctx.fillStyle = rand() > .5 ? '#fff2' : '#40352a12';
    ctx.fillRect(rand() * 256, rand() * 256, 1.5, 1.5);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.setScalar(1 / .75);
  map.anisotropy = 8;
  return shell(0xffffff, { map, bumpMap: map, bumpScale: .012, roughness: .79 });
}

function palette() {
  const m = {
    foliage: shell(0xffffff, { vertexColors: true, side: THREE.DoubleSide, roughness: .92 }),
    sole: profile([[0,.094,.259,.045],[.021,.109,.27,.051]], 2),
    trainer: profile([[.021,.104,.262,.05],[.052,.099,.242,.048,-.003],
      [.08,.082,.14,.04,-.049],[.102,.077,.101,.037,-.072],[.096,.055,.069,.026,-.079],
      [.058,.046,.052,.022,-.078]], 2),
    seat: cushion(.465, .47, .079, .105),
    cafeTop: turned([[0,.71],[.362,.71],[.384,.715],[.392,.724],[.392,.74],[.386,.748],[.37,.751],[0,.751]], 40),
    pedestal: turned([[0,0],[.218,0],[.235,.009],[.23,.024],[.079,.039],[.042,.065],
      [.034,.112],[.034,.65],[.059,.683],[.127,.702],[.127,.712],[0,.712]], 20),
    spray: oliveSpray(), fronds: cycad(), bowl: planter(), back: wovenBack(), canal: tileMaterial(),
    stone: pbr('stone', { color: new THREE.Color(1.74, 1.68, 1.5) }), concrete: pbr('concrete', { color: new THREE.Color(1.6, 1.46, 1.29) }),
    oak: finish('ash', 0xccb298), roof: pbr('roof'), gravel: pbr('gravel'), asphalt: pbr('asphalt', { color: new THREE.Color(1.16, 1.14, 1.13), roughness: 1 }),
    deck: finish('deck', 0xdbc4a5), tile: finish('tile', 0xdccdb9), grid: grassPavers(),
    floor: finish('floor', 0xaba8a4), terra: finish('terra', 0xc09580),
    timber: finish('ash', 0x8f5232), fascia: finish('ash', 0x4b382c), beam: finish('concrete', 0x747b82),
    rubble: pbr('stone', { sat: 1, color: new THREE.Color(1.12, .97, .8) }), membrane: finish('rubber', 0x96958f),
    boucle: finish('canvas', 0xc6bdae), worktop: finish('stoneware', 0x8b8a87), blue: finish('coat', 0x2b62a8),
    lit: shell(0xdfe3e0, { emissive: 0xfff2dc, emissiveIntensity: .22 }),
    lime: finish('coat', 0xb9d532), glow: shell(0xffffff, { emissive: 0xfff2dc, emissiveIntensity: 1.5 }),
    vinyl: finish('vinyl', 0xd2bfa6), paper: finish('plaster', 0xf7f5ef), paint: finish('plaster', 0xeee1cd), render: finish('render', 0xeee1cd),
    locker: finish('metal', 0xc3c5c4, .14), trim: finish('metal', 0x848887, .39),
    steel: finish('metal', 0xc1c5c4, .58), black: finish('coat', 0x2f3133),
    glass: shell(0x799ea5, { transparent: true, opacity: .17, userData: { glass: true }, depthWrite: false, roughness: .052, metalness: 0, envMapIntensity: 1.15 }),
    alu: finish('metal', 0xbcbfbe, .25),
    edge: shell(0x69918e, { roughness: .23 }), porcelain: shell(0xfbf9f5, { roughness: .23 }),
    cushion: finish('canvas', 0xe0ceb2), linen: finish('canvas', 0xbaad99), batten: finish('ash', 0xd8bd95), batten2: finish('ash', 0xc6a67c), path2: finish('concrete', 0xbdb2a1), sand: pbr('gravel', { color: 0xe7d3b1 }), rug: finish('rug', 0xb3a18b),
    wood: finish('ash', 0xcfae84), nose: finish('ash', 0xd6bf9f), riser: finish('ash', 0xb99f7e), leaf: shell(0x627353),
    navy: finish('coat', 0x374a57), clay: finish('coat', 0xb16547), green: finish('coat', 0x497967),
    cloth: { navy: finish('terry', 0x374a57), lime: finish('terry', 0xb9d532), white: finish('terry', 0xf4f1ea), clay: finish('terry', 0xb16547), linen: finish('terry', 0xbaad99) }
  };
  m.canal.color.setRGB(1.0, 1.1, 1.16);
  m.stone.masonry = m.rubble.masonry = masonryField(m.stone.aoMap);
  // Cast plaster, card, frosted glass and foliage in the scale model.
  for (const key of ['asphalt', 'gravel', 'grid']) m[key].userData.clay = { color: [.492, .475, .433] };
  for (const key of ['roof', 'canal']) m[key].userData.clay = { color: [.75, .665, .565] };
  for (const key of ['leaf', 'foliage']) m[key].userData.clay = { color: [.47, .526, .411] };
  m.trim.userData.clay = { color: [.45, .444, .436] };
  m.deck.userData.clay = { color: [.73, .678, .585] };
  // Reproject the one east-facing reflection capture on the windows and
  // the thin terrace panels. Other orientations keep the environment map.
  const capture = { value: null };
  m.glass.userData.capture = capture;
  m.glass.userData.probeEye = { value: new THREE.Vector3() };
  m.glass.onBeforeCompile = sh => {
    sh.uniforms.uCourtView = capture;
    sh.uniforms.uProbeEye = m.glass.userData.probeEye;
    sh.fragmentShader = 'uniform vec3 uProbeEye; uniform sampler2D uCourtView;\n' + sh.fragmentShader;
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float grazing = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 4.0);
      vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      // Project the ray onto the court fence, 14 m from the capture.
      // This keeps the reflected horizon continuous across adjacent bays.
      vec3 offset = vRevealW - uProbeEye;
      vec3 hit = offset + ray * (14. - offset.x) / max(.02, ray.x);
      vec2 at = .5 + .5 * vec2(hit.z * .5, hit.y) / 14.;
      float edge = 1.0 - smoothstep(.34, .495, max(abs(at.x - .5), abs(at.y - .5)));
      float facing = abs(inverseTransformDirection(normal, viewMatrix).x);
      float visible = smoothstep(.65, .93, facing) * smoothstep(.0, .24, ray.x) * edge * (1.0 - maquette);
      vec3 courts = texture2D(uCourtView, at).rgb;
      vec3 paper = mix(outgoingLight, courts * vec3(.71, .81, .88), .94 * visible);
      // A clear sheet: nothing of its own, only what it mirrors, more of it at a glancing angle.
      vec3 mirrored = mix(getIBLRadiance(normalize(vViewPosition), normal, .03), courts, visible);
      float sheen = .075 + .925 * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0., 1.), 5.0);
      outgoingLight = mix(mirrored, paper, maquette);
      diffuseColor.a = mix(sheen, mix(diffuseColor.a + .115 * visible, .88, grazing), maquette);
      #include <opaque_fragment>`);
  };
  return m;
}

function rail(g, m, a, b, y = 0) {
  const [r, len] = run(g, a, b, y);
  box(r, m.trim, len / 2, 0, 0, len, .085, .075, .006);
  box(r, m.black, len / 2, .085, 0, len, .009, .023);
  for (const sign of [-1, 1]) box(r, m.steel, len / 2, .081, sign * .024, len, .012, .023);
  const n = Math.ceil(len / 1.34), w = len / n;
  for (let i = 0; i < n; i++) {
    const x = w * (i + .5);
    box(r, m.glass, x, .09, 0, w - .013, .98, .014);
    box(r, m.edge, x, 1.066, 0, w - .013, .013, .018);
    box(r, m.edge, x - w / 2 + .006, .09, 0, .009, .98, .014);
  }
}

// Split walls at the actual openings. An entrance or sliding leaf can overlap a window.
// In a cutaway the lintels lift off and partitions terminate at sill height.
function walls(g, heads, m, level) {
  const data = FLOORS[level], upper = level === 'r1', height = upper ? 2.72 : 2.94;
  for (const [x, z, x1, z1, t] of data.walls) {
    const a = [x, z], b = [x1, z1], [seg, len] = run(g, a, b), [cap] = run(heads, a, b);
    const dx = (x1 - x) / len, dz = (z1 - z) / len;
    const project = ([u, v]) => (u - x) * dx + (v - z) * dz;
    const on = ([u, v]) => Math.abs((u - x) * dz - (v - z) * dx) < .001;
    const lo = uv => Math.max(0, Math.min(len, project(uv)));
    const cuts = data.openings.filter(o => o.k !== 'shut' && on(o.a) && on(o.b))
      .map(o => ({ type: o.k, arch: o.arch, from: Math.min(lo(o.a), lo(o.b)), to: Math.max(lo(o.a), lo(o.b)) }))
      .filter(o => o.to - o.from > .001);
    // The first bay is drawn as one glazed opening. The entrance photo
    // shows a narrow hinged leaf on its left and two fixed lights.
    if (!upper && z === 12.83 && z1 === z)
      cuts.push({ type: 'door', from: lo([2.2, z]), to: lo([1.2, z]) });
    const rear = !upper && x === 0 && z === 7.76, wing = upper && x === 10.62 && z === 2.04;
    const sharedWall = !upper && x === 10.62 && z === 0 && x1 === 10.62 && z1 === 8.54;
    const stops = [...new Set([0, len, ...cuts.flatMap(o => [o.from, o.to])])];
    if (wing) stops.push(1.86);
    if (sharedWall) stops.push(5.05); // the rest of this elevation backs onto the accessible WC
    stops.sort((a, b) => a - b);
    // Exposed masonry is an outer skin only. White plaster returns inside the rooms.
    const exterior = t === .25 && !sharedWall;
    for (let i = 1; i < stops.length; i++) {
      const l = stops[i - 1], r = stops[i], mid = (l + r) / 2, w = r - l;
      const matches = cuts.filter(o => mid > o.from && mid < o.to);
      const hit = matches.find(o => o.type !== 'win') || matches[0], k = hit?.type;
      const u = x + dx * mid, v = z + dz * mid;
      const wet = !upper && u >= 10.6 && v < 7.6;
      const outer = exterior || (sharedWall && v < 5.05);
      const skin = outer && !(upper && (v === 8.54 && u < 10.62 || u === 10.62 && v > 3.9));
      // Limestone piers with pale board-marked panels, as on the photographs.
      const face = wing ? m.stone : upper || rear && k || !upper && x === 0 && x1 === 0 ? m.concrete : m.stone;
      // The floor polygon runs clockwise. Choose the outward normal by point-in-polygon.
      const outside = contains(upper ? R1_FOOT : RDC_FOOT, u - dz * .08, v + dx * .08) ? -1 : 1;
      const solid = (part, y, h) => {
        if (h < .001) return;
        box(part, upper ? m.paper : m.paint, mid, y, 0, w, h, t);
        if (skin) box(part, face, mid, y, outside * (t / 2 + .014), w, h, .03, 0, v === 12.83 && u < 7);
      };
      if (upper && skin) {
        // Return the concrete around the edge of the upper floor slab.
        box(seg, m.concrete, mid, -.16, outside * (t / 2 + .011), w, .16, .03);
      }
      if (!k) {
        solid(seg, 0, 1.02); solid(cap, 1.02, height - 1.02);
        continue;
      }
      const sliding = upper && (x === 7.02 || x === 11.97);
      const sill = k !== 'win' || sliding || (!upper && v > 12.7) ? 0 : wet ? 1.25 : hit.arch ? 1.15 : rear ? 1 : .87;
      const top = hit.arch ? 2.42 : k === 'open' && !upper && v === 8.54 ? 2.06 : 2.29;
      solid(seg, 0, Math.min(sill, 1.02));
      if (sill > 1.02) solid(cap, 1.02, sill - 1.02);
      solid(cap, top, height - top);
      if (k === 'open') continue;
      if (hit.arch) {
        // Segmental head over the kitchen window.
        const s = new THREE.Shape();
        s.moveTo(l, top); s.lineTo(l, top - .34);
        for (let j = 0; j <= 18; j++) s.lineTo(l + w * j / 18, top - .34 + .33 * Math.sin(PI * j / 18) ** .8);
        s.lineTo(r, top); s.lineTo(l, top);
        for (const [mat, depth, at] of [[m.paint, t, -t / 2], [m.stone, .03, outside * (t / 2 + .014) - .015]])
          add(cap, mapUV(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }), 0, 0, 0), mat, 0, 0, at);
      }
      const glazed = k === 'win' || sliding || k === 'door2' && outer || outer && v === 12.83 || upper && outer && v < 9 && u < 11;
      const frame = (part, y, h) => {
        if (h <= 0) return;
        const count = glazed ? Math.ceil(w / 1.34) : k === 'door2' ? 2 : 1;
        for (let j = 0; j <= count; j++) {
          const jamb = l + .022 + j * (w - .044) / count;
          box(part, m.alu, jamb, y, 0, .044, h, .09);
          if (glazed && outer) {
            box(part, m.black, jamb, y, 0, .057, h, .042);
            box(part, m.steel, jamb, y, outside*.045, .031, h, .006);
          }
        }
        box(part, glazed ? m.glass : m.locker, mid, y, 0, w - .05, h, .033);
      };
      frame(seg, sill, 1.02 - sill); frame(cap, Math.max(1.02, sill), top - Math.max(1.02, sill));
      box(cap, m.alu, mid, top - .052, 0, w, .052, .09);
      if (outer && sill > 0) {
        const ledge = sill > 1.02 ? cap : seg;
        box(ledge, m.concrete, mid, sill - .064, outside * .137, w + .092, .063, .152, .008);
        box(ledge, m.alu, mid, sill - .061, outside * .202, w + .068, .017, .021);
      }
      if (sill > 0) box(sill > 1.02 ? cap : seg, m.alu, mid, sill, 0, w, .048, .14);
      if (outer && glazed && !sill) {
        box(seg, m.alu, mid, .009, 0, w, .055, .094);
        box(seg, m.steel, mid, .003, outside * .077, w, .009, .065);
        if (k !== 'win') {
          box(seg, m.alu, mid, .815, 0, w, .062, .066);
          for (const x of [l + .066, r - .066]) {
            box(seg, m.steel, x, .056, outside * .026, .012, .96, .018);
            box(cap, m.steel, x, 1.02, outside * .026, .012, 1.22, .018);
          }
        }
      }
      if (outer && glazed && k !== 'win') {
        for (const side of k === 'door' ? [1] : [-1, 1]) {
          const x = k === 'door' ? l + .106 : mid + side * Math.min(w * .28, .105);
          line(seg, m.steel, [x, .655, outside * .106], [x, 1.009, outside * .106], .016);
          for (const y of [.703, .964]) line(seg, m.steel, [x, y, outside * .031], [x, y, outside * .105], .012);
        }
      } else if (k !== 'win') {
        for (const d of [-1, 1]) box(seg, m.steel, r - .135, .93, d * .06, .145, .026, .045);
      }
    }
  }
}
function contains(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i], [c, d] = poly[j];
    if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) inside = !inside;
  }
  return inside;
}

// Mounted lettering and logos use the same two brand assets as the 3D page header.
function label(g, x, y, z, w, h, text, angle = 0, ink = '#333433') {
  const cv = document.createElement('canvas');
  const W = text ? 1024 : 2048, k = W / 1024;
  cv.width = W; cv.height = Math.ceil(W * h / w);
  const ctx = cv.getContext('2d');
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  // The club sign stands 4 cm off the wall: a soft shadow falls behind it, away from the sun.
  const soft = text ? null : document.createElement('canvas');
  const shade = soft && new THREE.CanvasTexture(soft);
  if (text) {
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '600 ' + Math.round(cv.height * .78) + 'px Arial, sans-serif';
    ctx.fillText(text, 512, cv.height * .52, 1000);
  } else {
    const draw = () => {
      const crest = document.querySelector('.mark-crest'), ph = document.querySelector('.mark-ph');
      if (!crest.naturalWidth || !ph.naturalWidth) return;
      const ch = cv.height * .94, pw = 980 * k - ch, phh = pw * ph.naturalHeight / ph.naturalWidth;
      ctx.clearRect(0, 0, W, cv.height);
      ctx.drawImage(crest, 5 * k, 5 * k, ch, ch);
      // The round badge has opaque white lettering. Preserve its negative space
      // when rendering both club marks as dark aluminium cut-outs.
      const badge = ctx.getImageData(0, 0, cv.height, cv.height);
      if (badge) {
        const pixels = badge.data;
        for (let i = 0; i < pixels.length; i += 4) {
          pixels[i + 3] *= 1 - THREE.MathUtils.smoothstep(pixels[i], 85, 180);
        }
        ctx.putImageData(badge, 0, 0);
      }
      ctx.drawImage(ph, 1020 * k - pw, (cv.height - phh) / 2, pw, phh);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#353636'; ctx.fillRect(0, 0, W, cv.height);
      ctx.globalCompositeOperation = 'source-over';
      map.needsUpdate = true;
      soft.width = 192; soft.height = Math.ceil(192 * h / w); // small, so it comes back blurred
      const c = soft.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(cv, 0, 0, soft.width, soft.height);
      shade.needsUpdate = true;
    };
    document.querySelectorAll('.mark img').forEach(i => i.addEventListener('load', draw, { once: true }));
    draw();
  }
  const cut = { transparent: true, depthWrite: false, alphaTest: .01 };
  if (soft) add(g, new THREE.PlaneGeometry(w, h), shell(0x000000, { map: shade, ...cut, opacity: .42 }), x + .03, y - .035, z - .008, angle);
  add(g, new THREE.PlaneGeometry(w, h), shell(0xffffff, { map, ...cut }), x, y, z, angle);
}

function planter() {
  const section = [[.13, .003], [.18, .008], [.218, .033], [.267, .11], [.296, .229],
    [.303, .341], [.29, .45], [.281, .474], [.274, .48], [.252, .48], [.246, .47], [.255, .415]];
  return new THREE.LatheGeometry(section.map(p => new THREE.Vector2(...p)), 24);
}

function pot(g, m, x, z, s = 1, y = 0, low = false) {
  const p = group(g, x, y, z); p.scale.setScalar(s);
  p.userData.planting = true;
  add(p, m.bowl, m.render);
  disc(p, m.black, 0, .426, 0, .253, .005);
  if (low) {
    add(p, m.fronds, m.foliage, 0, .433, 0, x);
    return;
  }
  line(p, m.wood, [0, .429, 0], [.04, 1, 0], .035);
  for (let j = 0; j < 11; j++) {
    const a = j * 2.4, h = .94 + .055 * j, dx = .26 * Math.cos(a), dz = .26 * Math.sin(a);
    line(p, m.wood, [.02, .73, 0], [dx, h, dz], .012);
    add(p, m.spray, m.foliage, dx, h, dz, a);
  }
}
function table(g, m, x, z, w, d, h = .75, mat = m.oak) {
  box(g, mat, x, h - .056, z, w, .056, d, .019);
  for (const s of [-1, 1]) for (const t of [-1, 1])
    box(g, m.trim, x + s * (w / 2 - .078), 0, z + t * (d / 2 - .078), .042, h - .05, .042);
}
// Bent aluminium hoop with a continuous lacing around the back and arms.
// Build once and instance the rope across all the outdoor chairs.
function rim(t) {
  return new THREE.Vector3(.252 * Math.sin(t), .716 + .092 * Math.cos(t), -.259 * Math.cos(t));
}
function wovenBack() {
  const xyz = [], uv = [], index = [];
  for (let i = -13; i <= 13; i++) {
    const t = i * .154, top = rim(t);
    const bottom = new THREE.Vector3(top.x * .915, .437, top.z * .821);
    // Zigzag lacing follows the arched profile of the chair.
    top.x += .014 * Math.cos(t) * (i % 2 ? -1 : 1);
    top.z += .014 * Math.sin(t) * (i % 2 ? -1 : 1);
    const start = xyz.length / 3;
    for (const p of [bottom, top]) for (let j = 0; j < 5; j++) {
      const a = j * PI * .4;
      xyz.push(p.x + .009 * Math.sin(a), p.y, p.z + .009 * Math.cos(a));
      uv.push(.012 * j, p.y);
      if (p === top) {
        const u = start + j, v = start + (j + 1) % 5;
        index.push(u, v, u + 5, v, v + 5, u + 5);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}
function chair(g, m, x, z, a = 0, outdoor = false) {
  const c = group(g, x, 0, z, a);
  const frame = outdoor ? m.trim : m.wood;
  for (const i of [-1, 1]) for (const j of [-1, 1])
    line(c, frame, [i * .205, 0, j * .208], [i * .177, .44, j * .175], .017, true);
  // The bent rails sit just inside the upholstery, with the uprights
  // landing on the actual hoop instead of projecting through the back.
  add(c, profile([[.404,.402,.415,.081],[.412,.444,.45,.1],[.443,.442,.448,.1]], 3), frame);
  add(c, m.seat, outdoor ? m.cushion : m.linen, 0, .44);
  if (outdoor) {
    add(c, m.back, m.linen);
    const arc = new THREE.CatmullRomCurve3(Array.from({length: 13}, (_, i) => rim((i - 6) * .34)));
    add(c, new THREE.TubeGeometry(arc, 18, .0145, 6, false), frame);
    for (const i of [-1, 1]) {
      line(c, frame, rim(i * 2.04).toArray(), [i * .203, .423, .169], .013, true);
      line(c, frame, rim(i * .83).toArray(), [i * .18, .419, -.161], .014, true);
    }
  } else {
    for (const i of [-1, 1]) line(c, frame, [i * .174, .4, -.161], [i * .18, .754, -.223], .016, true);
    const back = cushion(.46, .294, .078, .085);
    const p = back.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + .85 * p.getX(i) ** 2);
    back.computeVertexNormals();
    add(c, back, m.linen, 0, .682, -.267).rotation.x = turn - .122;
  }
}
function bistro(g, m, x, z, a = 0) {
  const c = group(g, x, 0, z, a);
  add(c, m.pedestal, m.trim);
  add(c, m.cafeTop, m.trim);
  for (const i of [-1, 1]) chair(c, m, 0, i * .63, i > 0 ? PI : 0, true);
}
function lounge(g, m, x, z, width, a = 0) {
  const c = group(g, x, 0, z, a);
  const n = Math.ceil(width / .87), pitch = (width - .108) / n;
  for (let i = 0; i < n; i++) {
    const u = (i - (n - 1) * .5) * pitch;
    const phase = x*2 + z + i*2.4;
    add(c, cushion(pitch - .011, .678, .18, .097, phase), m.cushion, u, .245, .043);
    add(c, cushion(pitch - .009, .446, .165, .094, phase + 1), m.cushion, u, .609, -.371)
      .rotation.x = turn - .16 + .022*Math.sin(phase);
  }
  for (const i of [-1, 1]) {
    const u = i * (width / 2 - .026);
    box(c, m.trim, 0, .185, i * .32, width - .049, .061, .042, .01);
    const loop = [[.306,0],[.306,.537],[.291,.579],[.251,.599],[-.291,.599],
      [-.338,.57],[-.348,.532],[-.348,0]].map(([z,y]) => new THREE.Vector3(u,y,z));
    const arm = new THREE.CatmullRomCurve3(loop, false, 'catmullrom', .15);
    add(c, new THREE.TubeGeometry(arm, 21, .021, 8), m.trim);
    for (const z of [-.29, .248]) {
      disc(c, m.steel, u, .628, z, .006, .003, .006, 8);
      disc(c, m.black, u, .001, z > 0 ? .306 : -.348, .025, .019, .026, 10);
    }
    box(c, m.wood, u, .595, -.018, .054, .036, .587, .014);
    line(c, m.trim, [u,.2,-.344], [u,.2,.305], .021);
    line(c, m.trim, [u,.31,-.345], [u,.705,-.39], .02);
  }
  for (const y of [.421,.694]) box(c, m.trim, 0, y, -.379, width - .047, .032, .03, .009);
  for (let i = 0; i < 6; i++) box(c, m.wood, 0, .224, -.27 + i * .107, width - .066, .024, .086);
}

// Fixtures face +z. The accessible shower, basin and WC leave the central turn clear.
function basin(g, m, x, z, a = 0) {
  const b = group(g, x, 0, z, a);
  add(b, profile([[.696,.36,.268,.11],[.723,.536,.416,.126],[.773,.593,.455,.105],
    [.831,.598,.46,.091],[.843,.587,.45,.09],[.844,.525,.323,.117,.039],
    [.831,.502,.30,.119,.04],[.752,.422,.24,.11,.04],[.727,.187,.114,.056,.028],
    [.725,.076,.076,.038,.022]], 6), m.porcelain);
  disc(b, m.steel, 0, .725, .022, .032, .004);
  disc(b, m.steel, 0, .84, -.16, .025, .142);
  box(b, m.steel, 0, .951, -.101, .041, .029, .148, .009);
  box(b, m.steel, 0, .988, -.13, .031, .011, .098, .005);
  disc(b, m.steel, 0, .46, -.068, .03, .27);
  // The return behind the mirror stays with the fittings in the cutaway.
  box(b, m.paper, 0, 1.02, -.255, .636, .768, .035);
  const mirror = disc(b, m.steel, 0, 1.42, -.223, .287, .028, .287, 32);
  mirror.rotation.x = turn;
}
function toilet(g, m, x, z) {
  const t = group(g, x, 0, z, PI);
  add(t, profile([[.164,.224,.246,.105,-.109],[.174,.262,.326,.12,-.091],
    [.241,.351,.539,.173,-.028],[.336,.389,.608,.19],[.405,.388,.606,.19],
    [.417,.375,.595,.18],[.417,.289,.411,.144,.051],[.393,.271,.39,.135,.05],
    [.27,.152,.211,.075,.014],[.265,.103,.156,.05]], 6), m.porcelain);
  add(t, profile([[.419,.362,.466,.18,.049],[.428,.378,.48,.188,.05],
    [.449,.367,.472,.183,.05],[.449,.259,.348,.129,.05],[.422,.253,.345,.126,.05]], 6, false), m.paper);
  for (const side of [-1,1]) disc(t, m.steel, side * .106, .415, -.185, .024, .026);
  box(t, m.steel, 0, .87, -.303, .2, .13, .015);
  box(t, m.paper, 0, .912, -.29, .088, .045, .01);
}
function shower(g, m, x, z, a = 0, accessible = false) {
  const s = group(g, x, 0, z, a);
  box(s, m.tile, 0, .003, .48, accessible ? 1.19 : .761, .009, .88);
  box(s, m.tile, 0, 0, .018, accessible ? 1.19 : .834, 2.115, .034);
  disc(s, m.trim, 0, .012, .406, .046, .004);
  line(s, m.steel, [0, .72, .076], [0, 1.99, .076], .016);
  line(s, m.steel, [-.132, .925, .091], [.132, .925, .091], .032);
  line(s, m.steel, [0, 1.98, .076], [0, 1.98, .319], .016);
  add(s, turned([[0,0],[.082,0],[.087,.008],[.084,.017],[.038,.031],[.015,.038],[0,.038]], 16), m.steel, 0, 1.944, .319);
  disc(s, m.trim, 0, 1.942, .319, .076, .003);
  for (const y of [.766, 1.937]) line(s, m.steel, [0, y, .035], [0, y, .076], .026);
  box(s, m.porcelain, .258, 1.16, .106, .205, .027, .15);
  if (accessible) {
    box(s, m.paper, .33, .437, .247, .396, .062, .432, .025);
    line(s, m.steel, [-.46, .817, .066], [.461, .817, .066], .021);
    line(s, m.steel, [.526, .812, .062], [.526, .812, .87], .021);
  }
}
function storage(g, m, x, z, n, w, a = 0) {
  const c = group(g, x, 0, z, a), step = w / n;
  for (let j = 0; j < n; j++) {
    const u = (j - (n - 1) / 2) * step;
    box(c, m.locker, u, .048, 0, step - .009, 1.41, .422, .006);
    box(c, m.black, u + step * .34, .645, .213, .051, .132, .007);
    line(c, m.steel, [u + step * .34, .666, .245], [u + step * .34, .751, .245], .009);
    for (const h of [.666, .751]) line(c, m.steel, [u + step * .34, h, .216], [u + step * .34, h, .245], .009, true);
    for (let i = 0; i < 3; i++) box(c, m.trim, u, 1.298 + i * .032, .212, step * .38, .009, .007);
  }
  box(c, m.trim, 0, 0, 0, w - .03, .05, .36);
  box(c, m.locker, 0, 1.459, 0, w, .033, .443);
}
function bench(g, m, x, z, w, a = 0) {
  const b = group(g, x, 0, z, a);
  for (const i of [-1, 0, 1]) box(b, m.wood, 0, .423, i * .12, w, .054, .108, .009);
  for (const i of [-1, 1]) for (const j of [-1, 1]) box(b, m.trim, i * (w * .5 - .175), 0, j * .12, .035, .429, .035);
}
function changing(g, m) {
  for (const [lx, bx, sign, sx, wall, gate] of [[10.97, 12.61, 1, 11.64, 13.09, 11.6], [14.59, 13.28, -1, 14.05, 15.88, 13.9]]) {
    storage(g, m, lx, 4.56, 7, 3.02, sign * turn);
    bench(g, m, bx, 4.66, 2.5, turn);
    box(g, m.oak, bx + sign * .244, 1.396, 4.66, .039, .12, 2.5);
    for (const side of [-1, 1]) box(g, m.trim, bx + sign * .244, .997, 4.66 + side * 1.08, .032, .43, .032);
    for (let i = 0; i < 7; i++) {
      const z = 3.52 + i * .38;
      line(g, m.steel, [bx + sign * .244, 1.46, z], [bx + sign * .132, 1.518, z], .016);
    }
    box(g, m.locker, gate, 1.02, 6.77, .767, .58, .052);
    label(g, gate, 1.49, 6.799, .72, .095, sign === 1 ? 'Vestiaire femmes' : 'Vestiaire hommes');
    for (const [i, z] of [.565, 1.427, 2.307].entries()) {
      const len = wall - sx;
      if (i > 0) box(g, m.locker, sx + len / 2, .095, z - .438, len, 1.915, .045);
      box(g, m.trim, sx, .018, z - .412, .063, 2.012, .065);
      const door = group(g, sx, 0, z - .367, i === 2 ? -.9 : 0);
      box(door, m.locker, 0, .141, .341, .036, 1.824, .68);
      box(door, m.trim, -.026, .953, .575, .073, .052, .092);
      shower(g, m, wall, z, -turn);
    }
  }
  shower(g, m, 8.302, 8.416, PI, true);
  basin(g, m, 7.933, 6.282, turn);
  toilet(g, m, 10, 8.117);
  for (const x of [9.73, 10.345]) {
    line(g, m.steel, [x, .746, 8.404], [x, .746, 7.63], .022);
    line(g, m.steel, [x, .746, 8.404], [x, 1.06, 8.404], .022);
  }
  // Existing stair and the landing opening share their two long edges.
  for (let i = 0; i < 16; i++) box(g, m.vinyl, 15.419, 0, 7.44 - (i + .5) * .272, .903, (i + 1) * STOREY / 16, .272);
  box(g, m.paper, 11.04, 2.075, 8.655, .8, .22, .02);
  label(g, 11.04, 2.23, 8.667, .72, .075, 'Accès vestiaires');
  label(g, 11.04, 2.135, 8.667, .72, .052, 'sanitaires hommes, femmes');
}

// Backlit drinks fridge with a glazed door facing +z.
function cooler(g, m, x, z, a = 0) {
  const c = group(g, x, 0, z, a);
  for (const i of [-1, 1]) box(c, m.trim, i * .335, .1, 0, .04, 1.86, .58);
  box(c, m.trim, 0, 0, 0, .71, .16, .6); box(c, m.trim, 0, 1.92, 0, .71, .06, .6);
  box(c, m.lit, 0, .16, -.27, .63, 1.76, .02);
  const drinks = [m.clay, m.clay, m.green, m.lime, m.porcelain];
  for (let j = 0; j < 5; j++) {
    box(c, m.steel, 0, .2 + j * .35, 0, .63, .012, .48);
    for (let i = 0; i < 6; i++) for (const d of [.02, .16]) disc(c, drinks[4 - j], -.255 + i * .102, .212 + j * .35, d, .032, .17, .036, 8);
  }
  box(c, m.glass, 0, .17, .285, .62, 1.74, .012);
  for (const i of [-1, 1]) box(c, m.black, i * .33, .16, .29, .035, 1.76, .02);
  box(c, m.steel, .3, .85, .32, .018, .5, .02);
}
function stool(g, m, x, z, a = 0, legs = m.wood, h = .74) {
  const c = group(g, x, 0, z, a);
  add(c, cushion(.37, .37, .075, .05), legs === m.wood ? m.linen : m.wood, 0, h - .02);
  for (const i of [-1, 1]) for (const j of [-1, 1]) line(c, legs, [i * .19, 0, j * .19], [i * .145, h - .04, j * .145], legs === m.wood ? .019 : .012);
  for (const i of [-1, 1]) { line(c, legs, [i * .172, .27, -.172], [i * .172, .27, .172], .01); line(c, m.steel, [-.176, .22, i * .176], [.176, .22, i * .176], .01); }
}
function bottles(g, m, x, y, z, list, along = .085) {
  list.forEach((mat, i) => {
    if (!mat) return;
    const v = z + i * along;
    disc(g, mat, x, y, v, .032, .17, .034, 10);
    disc(g, mat, x, y + .17, v, .012, .09, .03, 10);
  });
}
function monitor(g, m, x, y, z, a, w = .54) {
  const c = group(g, x, y, z, a);
  box(c, m.steel, 0, 0, -.05, .2, .012, .17, .004);
  box(c, m.steel, 0, .01, -.09, .06, .2, .014);
  box(c, m.steel, 0, .12, -.045, w, w * .62, .024, .008).rotation.x = -.07;
  box(c, m.black, 0, .135, -.03, w - .03, w * .56, .006).rotation.x = -.07;
  box(c, m.black, 0, 0, .2, w * .78, .014, .13, .004);
}

function kitchen(g, m) {
  // Pale fluted counter under a grey top. The return runs back to the kitchen
  // on the façade side, so staff pass behind the sign wall.
  box(g, m.wood, 10.5, 0, 10.45, .56, .985, 2.66);
  box(g, m.wood, 11.26, 0, 11.5, .98, .985, .56);
  box(g, m.trim, 10.5, 0, 10.45, .5, .06, 2.72);
  for (let i = 0; i < 49; i++) box(g, m.wood, 10.211, .06, 9.14 + i * .0548, .024, .92, .034);
  for (let i = 0; i < 28; i++) box(g, m.wood, 10.24 + i * .0548, .06, 11.79, .034, .92, .024);
  box(g, m.worktop, 10.5, .985, 10.45, .68, .055, 2.78, .008);
  box(g, m.worktop, 11.28, .985, 11.5, 1.02, .055, .68, .008);
  // Sign wall: marks between the bottle shelves, readable from the lounge.
  box(g, m.paint, 11.335, 1.02, 8.94, .02, 1.42, 2.5);
  label(g, 11.318, 1.72, 9.12, 1.35, .39, null, -turn);
  label(g, 11.318, 1.42, 9.12, 1.3, .115, 'TC BANDOL TENNIS PADEL', -turn);
  const wine = m.black, water = m.edge, juice = m.lime;
  for (const [y, z, w, list] of [
    [2.09, 9.12, 1.5, [wine, wine, wine, wine, 0, 0, m.green, m.green, 0, 0, m.clay, m.clay]],
    [1.17, 9.12, 1.5, [water, water, water, water, 0, juice, juice, m.clay, m.clay, 0, 0, m.green, m.green, m.green, m.green]],
    [1.63, 8.05, .5, [m.clay, m.clay, juice, m.green, m.green]]]) {
    box(g, m.oak, 11.23, y, z, .2, .035, w, .004);
    bottles(g, m, 11.22, y + .035, z - w / 2 + .12, list);
  }
  // Screen on the right-hand end, then two beer taps, till on the left.
  monitor(g, m, 10.55, 1.04, 11.42, turn + .45);
  box(g, m.black, 10.34, 1.04, 11.05, .09, .05, .17, .012);
  for (const z of [10.42, 10.66]) {
    disc(g, m.steel, 10.52, 1.04, z, .034, .3, .042);
    disc(g, m.steel, 10.52, 1.34, z, .044, .03);
    line(g, m.steel, [10.52, 1.27, z], [10.61, 1.25, z], .014);
    line(g, m.steel, [10.61, 1.25, z], [10.61, 1.19, z], .011);
    line(g, m.black, [10.52, 1.36, z], [10.49, 1.52, z], .017);
  }
  box(g, m.steel, 10.56, 1.04, 10.54, .26, .014, .46, .004);
  monitor(g, m, 10.52, 1.04, 9.4, turn, .3);
  box(g, m.black, 10.4, 1.04, 9.68, .08, .05, .16, .01);
  box(g, m.black, 10.56, 1.04, 9.92, .15, .13, .15, .015);
  stool(g, m, 9.8, 9.8); stool(g, m, 9.8, 10.95, .1);
  cooler(g, m, 7.98, 9.02); cooler(g, m, 14.72, 12.32, -turn);
  // Grey kitchen units: sink under the arched window, hob on the back wall.
  for (const [x, z, w, d] of [[15.58, 10.68, .6, 2.6], [14.3, 8.96, 1.9, .6], [12.35, 8.04, 1.45, .6], [13.6, 10.55, 1.4, .72]]) {
    box(g, m.trim, x, 0, z, w - .05, .1, d - .05);
    box(g, m.locker, x, .1, z, w, .77, d);
    box(g, m.worktop, x, .87, z, w + .03, .04, d + .03);
    const long = d > w, n = Math.max(2, Math.round((long ? d : w) / .6));
    for (let i = 1; i < n; i++) for (const f of [-1, 1])
      box(g, m.trim, long ? x + f * w / 2 : x - w / 2 + i * w / n, .12, long ? z - d / 2 + i * d / n : z + f * d / 2, long ? .004 : .006, .73, long ? .006 : .004);
  }
  box(g, m.steel, 15.56, .902, 10.9, .4, .012, .66);
  box(g, m.trim, 15.56, .908, 10.9, .34, .008, .58);
  line(g, m.black, [15.8, .9, 10.9], [15.8, 1.26, 10.9], .014);
  line(g, m.black, [15.8, 1.26, 10.9], [15.6, 1.26, 10.9], .014);
  line(g, m.black, [15.6, 1.26, 10.9], [15.6, 1.17, 10.9], .012);
  box(g, m.black, 15.62, .91, 9.9, .34, .28, .46, .02);
  box(g, m.steel, 15.58, .91, 11.65, .3, .25, .42, .02);
  box(g, m.steel, 15.62, 0, 12.36, .66, 1.86, .66, .025);
  box(g, m.trim, 15.284, .72, 12.36, .01, .012, .64);
  box(g, m.steel, 15.265, .9, 12.12, .018, .62, .02);
  box(g, m.black, 13.75, .91, 8.96, .58, .008, .5);
  for (const x of [13.62, 13.88]) for (const z of [8.84, 9.08]) add(g, new THREE.RingGeometry(.07, .078, 24), m.trim, x, .92, z).rotation.x = -turn;
  for (let i = 0; i < 5; i++) box(g, m.wood, 7.138, .143 + .394 * i, 7.19, .449, .045, 2.296);
  for (const z of [6.089, 8.296]) for (const x of [6.945, 7.34]) box(g, m.trim, x, 0, z, .036, 1.783, .036);
  for (let i = 0; i < 3; i++) {
    const x = 5.548 + i * .452;
    disc(g, m.steel, x, .01, 6.92, .202, .535);
    for (const y of [.062, .424, .529]) disc(g, m.trim, x, y, 6.92, .206, .022);
    disc(g, m.trim, x, .542, 6.92, .047, .031);
    for (let j = 0; j < 6; j++) disc(g, j % 2 ? m.green : m.navy, 7.137, .579 + i * .394, 6.372 + j * .335, .065, .244);
  }
}

// Low rounded sofa in bouclé, as in the lounge photograph.
function couch(g, m, x, z, w, a = 0) {
  const c = group(g, x, 0, z, a), n = 3, pitch = (w - .44) / n;
  box(c, m.boucle, 0, .06, 0, w, .3, .88, .06);
  for (const i of [-1, 1]) box(c, m.boucle, i * (w / 2 - .11), .08, 0, .23, .5, .9, .1);
  box(c, m.boucle, 0, .1, -.36, w - .3, .62, .22, .1);
  for (let i = 0; i < n; i++) {
    const u = (i - 1) * pitch;
    add(c, cushion(pitch - .008, .66, .2, .08, i), m.boucle, u, .34, .1);
    add(c, cushion(pitch - .02, .42, .19, .08, i + 2), m.boucle, u, .66, -.2).rotation.x = turn - .2;
  }
  add(c, cushion(.42, .42, .15, .08, 5), m.linen, pitch * .95, .66, -.02).rotation.set(turn - .35, 0, .3);
}
function armchair(g, m, x, z, a) {
  const c = group(g, x, 0, z, a);
  for (const i of [-1, 1]) {
    for (const [d, h] of [[.33, .58], [-.33, .6]]) box(c, m.wood, i * .35, 0, d, .045, h, .055, .008);
    box(c, m.wood, i * .35, .58, 0, .06, .032, .76, .01);
    box(c, m.wood, i * .35, .24, 0, .03, .06, .64);
  }
  add(c, cushion(.62, .64, .17, .06, x), m.boucle, 0, .3, .04);
  add(c, cushion(.62, .5, .16, .06, z), m.boucle, 0, .62, -.27).rotation.x = turn - .26;
}
// A chrome rail of jerseys. Local z faces the room.
function garments(g, m, u, d, n, cloths) {
  const w = n * .1 + .24;
  for (const i of [-1, 1]) {
    line(g, m.steel, [u + i * w / 2, .04, d], [u + i * w / 2, 1.62, d], .014);
    line(g, m.steel, [u + i * w / 2, .04, d - .24], [u + i * w / 2, .04, d + .24], .014);
  }
  line(g, m.steel, [u - w / 2, 1.62, d], [u + w / 2, 1.62, d], .014);
  for (let i = 0; i < n; i++) {
    const x = u + (i - (n - 1) / 2) * .1, cloth = cloths[Math.floor(i * cloths.length / n)], hem = .9 - .03 * (i % 3);
    line(g, m.trim, [x, 1.62, d], [x, 1.5, d], .006);
    const shirt = group(g, x, 0, d, .3);
    add(shirt, profile([[hem,.05,.42,.024],[hem+.05,.048,.41,.022],[1.18,.04,.38,.018],
      [1.36,.05,.42,.024],[1.46,.046,.36,.022],[1.51,.036,.16,.016]], 2), cloth);
    for (const sign of [-1, 1])
      add(shirt, profile([[0,.05,.14,.024],[.15,.045,.12,.02],[.2,.03,.07,.014]], 2), cloth, 0, 1.24, sign * .26).rotation.x = -sign * .46;
  }
}

function salon(g, m, props) {
  box(g, m.rug, 3.45, .003, 11.3, 3.9, .015, 2.3);
  couch(g, m, 3.45, 12.17, 2.25, PI);
  armchair(g, m, 4.55, 10.55, PI + .75 + PI);
  armchair(g, m, 2.05, 10.7, .62);
  table(g, m, 3.35, 11.02, 1.2, .62, .38, m.wood);
  // Everything along the rear wall follows its angle.
  const back = group(g, 0, 0, 7.76, .5262);
  garments(back, m, 1.12, .72, 10, [m.cloth.white, m.cloth.navy, m.cloth.navy]);
  garments(back, m, 2.35, .72, 8, [m.cloth.lime, m.cloth.white, m.cloth.navy]);
  for (let j = 0; j < 2; j++) {
    box(back, m.oak, 3.3, .16 + j * .34, .42, .78, .03, .34);
    for (let i = 0; i < 3; i++) for (const q of [-1, 1]) {
      const shoe = group(back, 3.06 + i * .24 + q * .052, .19 + j * .34, .42);
      add(shoe, m.sole, m.paper); add(shoe, m.trainer, [m.lime, m.linen, m.navy][(i + j) % 3]);
    }
  }
  for (const u of [2.92, 3.68]) for (const d of [.27, .57]) box(back, m.oak, u, 0, d, .03, .62, .03);
  box(back, m.wood, 3.36, 1.5, .15, .62, .42, .03);
  label(back, 3.36, 1.76, .168, .5, .12, 'EYLAP', 0, '#fffdf6');
  // Rubble chimney breast at full height, with the screen and the stringing machine.
  const hearth = group(g, 4, 0, 7.76, -1.0785);
  box(hearth, m.rubble, 0, 1.02, -.02, 1.52, 1.27, .07, 0, true);
  box(hearth, m.black, 0, 1.22, .06, 1.24, .71, .045, .012);
  for (const i of [-1, 1]) { box(hearth, m.trim, -.32 + i * .24, 0, .52, .07, .05, .62, .015); disc(hearth, m.black, -.32 + i * .24, 0, .8, .03, .03); }
  box(hearth, m.trim, -.32, .03, .5, .5, .05, .09, .012);
  box(hearth, m.trim, -.32, .05, .5, .1, .8, .1, .01);
  box(hearth, m.navy, -.32, .82, .5, .52, .1, .24, .03);
  label(hearth, -.32, .87, .623, .3, .05, 'Babolat', 0, '#ffffff');
  const bed = add(hearth, new THREE.TorusGeometry(.17, .014, 6, 28), m.steel, -.2, 1.02, .5);
  bed.rotation.x = turn; bed.scale.set(1.25, 1, 1);
  for (const i of [-1, 1]) for (const j of [-1, 1]) box(hearth, m.black, -.2 + i * .19, .92, .5 + j * .1, .05, .13, .04, .01);
  box(hearth, m.trim, -.62, .92, .5, .22, .15, .22, .025);
  // Racket display under the glazing, on the reception side of the opening.
  box(g, m.oak, 5.98, .56, 12.48, 1.4, .035, .36); box(g, m.oak, 5.98, .14, 12.48, 1.4, .035, .36);
  for (const i of [-1, 1]) box(g, m.oak, 5.98 + i * .685, 0, 12.48, .035, .6, .36);
  for (let i = 0; i < 5; i++) for (const q of [-1, 1]) {
    const shoe = group(g, 5.45 + i * .265 + q * .052, .595, 12.4, PI);
    add(shoe, m.sole, m.paper); add(shoe, m.trainer, [m.navy, m.linen, m.lime, m.navy, m.linen][i]);
  }
  for (let j = 0; j < 4; j++) {
    const src = props[j % 2 ? 'tennis' : 'padel'];
    if (!src) continue;
    const p = src.clone(), bounds = new THREE.Box3().setFromObject(p);
    const size = bounds.getSize(new THREE.Vector3());
    const longest = Math.max(...size.toArray());
    if (!longest) continue;
    const mount = group(group(g, 5.5 + j * .32, .98, 12.6, PI), 0, 0, 0);
    mount.scale.setScalar((j % 2 ? .68 : .455) / longest);
    p.position.sub(bounds.getCenter(new THREE.Vector3()));
    if (size.x === longest) mount.rotation.z = turn;
    if (size.z === longest) mount.rotation.x = turn;
    if (size.x === Math.min(...size.toArray())) mount.rotation.y = turn;
    p.traverse(o => { if (o.isMesh) o.material = o.material.clone(); });
    mount.add(p);
  }
  // Trophy ledge on the lounge side of the opening over reception.
  const shelf = group(g, 5.06, 0, 10.655, -turn);
  box(shelf, m.paint, 0, 2.12, -.11, 4.1, .82, .2);
  box(shelf, m.paper, 0, 2.222, .147, 2.673, .055, .323, .008);
  for (let i = 0; i < 6; i++) {
    const x = -1.0175 + i * .407;
    disc(shelf, m.black, x, 2.277, .155, .082, .056);
    disc(shelf, m.steel, x, 2.333, .155, .022, .162);
    const h = .168 - .03 * (i % 3);
    add(shelf, turned([[.019,0],[.046,.013],[.087,h*.39],[.102,h*.88],[.113,h],
      [.103,h+.004],[.093,h*.87],[.074,h*.4],[.029,.022],[0,.022]], 16), m.steel, x, 2.495, .155);
    for (const side of [-1,1]) {
      const arc = new THREE.CatmullRomCurve3([[.093,.81],[.143,.92],[.151,.59],[.064,.17]]
        .map(([r,t]) => new THREE.Vector3(x + side*r, 2.495 + h*t, .155)));
      add(shelf, new THREE.TubeGeometry(arc, 8, .008, 5), m.steel);
    }
  }
}

function upstairs(g, m) {
  table(g, m, 11.5, 11.112, 6.197, 1.026);
  for (let i = 0; i < 9; i++) {
    chair(g, m, 8.737 + i * .69, 10.316);
    chair(g, m, 8.737 + i * .69, 11.896, PI);
  }
  chair(g, m, 14.943, 11.112, -turn);
  for (const x of [10.15, 12.74]) box(g, m.trim, x, 0, 11.112, .039, .705, .746);
  box(g, m.paper, 11.5, 2.097, 11.112, 3.926, .044, .072);
  for (const x of [9.946, 13.055]) line(g, m.trim, [x, 2.142, 11.112], [x, 2.707, 11.112], .005);
  pot(g, m, 7.745, 12.295, .859);
  for (const x of [12.691, 14.016, 15.346]) {
    table(g, m, x, .537, 1.045, .674);
    chair(g, m, x, 1.282, PI);
    line(g, m.trim, [x + .367, .755, .468], [x + .318, 1.09, .537], .014);
    disc(g, m.trim, x + .318, 1.067, .537, .079, .084, .101);
  }
  table(g, m, 11.931, 5.554, 1.611, .619);
  chair(g, m, 11.931, 4.833);
  monitor(g, m, 11.85, .75, 5.6, PI);
  box(g, m.trim, 12.45, .75, 5.6, .16, .03, .3, .006);
  storage(g, m, 12.82, 3.19, 3, 1.5);
  storage(g, m, 12.289, 6.307, 4, 2.017);
  bench(g, m, 12.173, 6.965, 1.599);
  toilet(g, m, 13.23, 8.122);
  basin(g, m, 10.988, 7.858, turn);
  pot(g, m, 15.62, 9.16, .527); // clear of the office door
  box(g, m.paper, 14.843, 0, 5.655, .123, .974, 3.65);
  box(g, m.paper, 15.363, 0, 7.474, 1.17, .974, .117);
  box(g, m.trim, 14.843, .974, 5.655, .146, .046, 3.673);
}


function bike(g, m, x, z, paint) {
  const b = group(g, x, 0, z);
  // Thin section tyres, rims, crossed spokes and a two-triangle frame.
  const wheel = (u, y, r, t, mat) => add(b, new THREE.TorusGeometry(r, t, 6, 28), mat, u, y, 0);
  for (const u of [-.527, .527]) {
    wheel(u, .34, .317, .023, m.black); wheel(u, .34, .289, .009, m.steel);
    for (let i = 0; i < 7; i++) {
      const dx = Math.cos(i * PI / 7) * .29, dy = Math.sin(i * PI / 7) * .29;
      line(b, m.steel, [u - dx, .34 - dy, 0], [u + dx, .34 + dy, 0], .003);
    }
  }
  const A = [-.527, .34, 0], B = [-.066, .29, 0], C = [-.196, .787, 0], D = [.382, .792, 0], E = [.527, .34, 0];
  for (const [a, c] of [[A, B], [B, C], [A, C], [C, D], [B, D], [D, E]]) line(b, paint, a, c, .018);
  line(b, m.steel, C, [-.227, .94, 0]); line(b, m.steel, D, [.33, 1.028, 0]);
  line(b, m.black, [.33, 1.028, -.257], [.33, 1.028, .257]);
  box(b, m.black, -.232, .902, 0, .234, .062, .151, .03);
  wheel(-.066, .29, .086, .012, m.trim);
  line(b, m.trim, [-.092, .27, 0], [-.23, 0, -.126], .009);
}

function parking(g, m, props) {
  // Two perpendicular banks leave the approach and the trunk clear.
  // Laid flush with the drive, inside a concrete kerb.
  box(g, m.grid, -18.15, -.276, 9.75, 4.3, .041, 6);
  kerbs(g, m.path2, [[-20.3, -.232, 6.75], [-16, -.232, 6.75], [-16, -.232, 12.75], [-20.3, -.232, 12.75]], { closed: true, height: .16 });
  const p = group(g, 0, -.235, 0);
  for (let i = 0; i < 5; i++) {
    const z = 7.156 + i * .661;
    for (const x of [-17.779, -16.914]) line(p, m.trim, [x, 0, z], [x, .737, z], .023);
    line(p, m.trim, [-17.779, .737, z], [-16.914, .737, z], .023);
    bike(p, m, -17.217, z + .097, [m.navy, m.black, m.clay, m.green, m.paper][i]);
  }
  for (let i = 0; i <= 5; i++) {
    const x = -20.233 + .833 * i;
    if (i === 5) continue;
    for (const d of [-.16, .16]) line(p, m.trim, [x + .4165 + d, 0, 12.62], [x + .4165 + d, .42, 12.62], .02);
    line(p, m.trim, [x + .2565, .42, 12.62], [x + .5765, .42, 12.62], .02);
    // Models are grounded and centred at export. The long axis must follow the bay.
    const base = props[i % 2 ? 'vespa' : 'gilera'];
    const model = base ? base.clone() : scooter(i % 2 ? 0xb5c5bb : 0x434447, m);
    model.name = 'Scooter ' + (i + 1);
    model.traverse(o => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.castShadow = o.receiveShadow = true;
    });
    model.position.set(x + .4165, 0, 11.545);
    model.rotation.y = base ? (i % 2 ? 0 : -turn) : PI;
    p.add(model);
  }
}

function foosball(g, m, x, z) {
  const f = group(g, x, 0, z);
  f.scale.x = .9; // 1.29 m long: fits between the window sill and the edge of the tiles
  for (const i of [-1, 1]) for (const j of [-1, 1]) line(f, m.trim, [i * .603, 0, j * .302], [i * .529, .731, j * .24], .048);
  box(f, m.wood, 0, .649, 0, 1.436, .158, .754, .03);
  box(f, m.green, 0, .805, 0, 1.343, .017, .654);
  box(f, m.paper, 0, .822, 0, .007, .001, .653);
  add(f, new THREE.RingGeometry(.097,.104,32), m.paper, 0,.8235,0).rotation.x = -turn;
  for (const i of [-1, 1]) {
    box(f, m.trim, 0, .812, i * .356, 1.423, .124, .052);
    box(f, m.wood, i * .686, .812, 0, .056, .121, .682);
  }
  for (let i = 0; i < 8; i++) {
    const u = (i - 3.5) * .153, side = [1, 1, -1, 1, -1, 1, -1, -1][i], n = [1, 2, 3, 5, 5, 3, 2, 1][i];
    line(f, m.steel, [u, .886, -.489], [u, .886, .489], .008);
    line(f, m.black, [u, .886, .404 * side], [u, .886, .535 * side], .019);
    for (let j = 0; j < n; j++) {
      const z = (j - (n - 1) / 2) * .598 / n;
      const shirt = side > 0 ? m.clay : m.navy;
      disc(f, shirt, u, .856, z, .024, .048, .014, 8);
      box(f, m.black, u, .825, z, .027, .033, .027);
      add(f, new THREE.SphereGeometry(.016, 8, 5), m.wood, u, .916, z);
    }
  }
}
// Standing table with four stools for the front terrace.
function highTable(g, m, x, z, a = 0) {
  const t = group(g, x, 0, z, a);
  disc(t, m.trim, 0, 0, 0, .24, .018, .25, 28);
  disc(t, m.trim, 0, .018, 0, .032, 1.05, .032, 14);
  disc(t, m.trim, 0, 1.06, 0, .35, .03, .345, 36);
  for (let i = 0; i < 4; i++) stool(t, m, .64 * Math.cos(i * turn), .64 * Math.sin(i * turn), 0, m.trim, .76);
}
// Painted wheelchair sign, drawn once for the ramp and the porch wall.
function accessSign(ink, ground) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const c = cv.getContext('2d');
  if (ground) { c.fillStyle = ground; c.fillRect(0, 0, 256, 256); }
  c.strokeStyle = c.fillStyle = ink; c.lineWidth = 17; c.lineCap = c.lineJoin = 'round';
  c.beginPath(); c.arc(108, 44, 16, 0, 7); c.fill();
  c.beginPath(); c.moveTo(108, 74); c.lineTo(112, 136); c.lineTo(164, 136); c.lineTo(188, 196); c.lineTo(206, 190); c.stroke();
  c.beginPath(); c.moveTo(110, 102); c.lineTo(154, 102); c.stroke();
  c.beginPath(); c.arc(116, 170, 50, -2.2, 1.15, true); c.stroke();
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return shell(0xffffff, { map, alphaTest: ground ? 0 : .4, polygonOffset: true, polygonOffsetFactor: -2 });
}

const DECK = -.2; // side terraces sit flush with the forecourt
function terrace(g, roof, m) {
  // Porch and café form one level deck, about 70 m2.
  box(g, m.deck, 2.585, -.26, 14.565, 5.17, .26, 3.47);
  box(g, m.deck, -.8, -.26, 15.6, 1.6, .26, 1.4);
  box(g, m.deck, 10.885, -.26, 15.115, 11.43, .26, 4.57);
  box(g, m.deck, 2.585, -.26, 16.475, 5.17, .1375, .35);
  for (const [y, z] of [[0, 16.3], [-.1225, 16.65]]) {
    box(g, m.deck, 2.585, y - .035, z, 5.17, .035, .052, .006);
    box(g, m.trim, 2.585, y - .054, z, 5.17, .016, .008);
  }
  skirt(g, m, [[16.6, 12.98], [16.6, 17.4], [5.17, 17.4], [5.17, 16.3]], 0, -.255);
  skirt(g, m, [[0, 16.3], [-1.6, 16.3]], 0, -.255);
  for (const [y, h, z] of [[-.1225, .066, 16.306], [-.255, .075, 16.656]]) box(g, m.riser, 2.585, y, z, 5.17, h, .014, .003);
  box(g, m.riser, -.006, -.255, 16.475, .014, .13, .35, .003);
  rail(g, m, [5.23, 16.36], [5.23, 17.34]);
  rail(g, m, [5.23, 17.34], [16.54, 17.34]);
  rail(g, m, [16.54, 17.34], [16.54, 12.98]);
  // Access ramp off the south end of the porch: 245 mm over 4.9 m, 5 %.
  const ramp = group(g, -1.6, 0, 15.6), length = Math.hypot(4.9, .245);
  ramp.rotation.z = Math.atan2(.245, 4.9);
  box(ramp, m.path2, -length / 2, -.2, 0, length, .2, 1.4);
  for (const z of [-.66, .66]) {
    for (const y of [.9, .55]) line(ramp, m.steel, [-.02, y, z], [-length, y, z], .021);
    for (let i = 0; i <= 4; i++) line(ramp, m.trim, [-.02 - i * (length - .04) / 4, 0, z], [-.02 - i * (length - .04) / 4, .9, z], .019);
    box(ramp, m.trim, -length / 2, 0, z, length, .06, .03);
  }
  const paint = add(ramp, new THREE.PlaneGeometry(1, 1), accessSign('#fbfaf5'), -2.45, .004, 0);
  paint.rotation.set(-turn, 0, turn);
  // Entrance mats, bin and the porch lounge.
  for (const [x, w] of [[1.7, .98], [8.9, 1.6], [12.05, .98]]) {
    box(g, m.trim, x, .002, 13.4, w, .008, .75);
    for (let j = 0; j < 14; j++) box(g, m.black, x, .009, 13.07 + j * .05, w - .03, .004, .034);
  }
  lounge(g, m, 3.3, 13.42, 1.95);
  lounge(g, m, 4.3, 14.5, .78, -turn);
  table(g, m, 3.15, 14.4, .98, .5, .36, m.trim);
  box(g, m.trim, .48, 0, 13.22, .4, .87, .4, .02);
  box(g, m.black, .48, .69, 13.425, .32, .1, .01);
  // Marble plaque, framed notice board, intercom and the access sign.
  box(roof, m.porcelain, .163, 1.32, 13.95, .03, .92, .58, .004);
  const board = group(roof, 4.835, 0, 14.05, -turn);
  box(board, m.blue, 0, 1.15, 0, 1.06, .82, .06, .012);
  box(board, m.navy, 0, 1.2, .034, .96, .72, .006);
  for (let j = 0; j < 4; j++) {
    const x = -.33 + j * .22, y = 1.45 - j % 2 * .16;
    box(board, j === 2 ? m.cushion : m.paper, x, y, .04, .18, .27, .004);
    box(board, j === 1 ? m.clay : m.blue, x, y + .19, .044, .15, .06, .002);
    for (let i = 0; i < 4; i++) box(board, m.trim, x, y + .032 * (i + 1), .044, .14, .007, .002);
  }
  box(board, m.glass, 0, 1.19, .056, .98, .74, .006);
  box(roof, m.trim, 4.63, 1.22, 12.99, .17, .28, .05, .008);
  add(roof, new THREE.PlaneGeometry(.3, .3), accessSign('#ffffff', '#1f5fae'), 5, 1.65, 15.172);
  // Low stone planter carrying the climber beside the reception glazing.
  box(g, m.stone, 5.86, 0, 14.8, 1.38, .52, .2); box(g, m.stone, 6.46, 0, 13.88, .2, .52, 1.66);
  box(g, m.concrete, 5.86, .52, 14.8, 1.44, .05, .26); box(g, m.concrete, 6.46, .52, 13.83, .26, .05, 1.68);
  box(g, m.gravel, 5.76, .1, 13.85, 1.2, .34, 1.7);
  bistro(g, m, 7.72, 14, turn); bistro(g, m, 10.45, 14.1, turn); bistro(g, m, 14, 14.1, turn);
  for (const [x, a] of [[7.35, .3], [9.85, .7], [12.35, .2], [14.85, .5]]) highTable(g, m, x, 16.05, a);
  pot(g, m, 15.95, 13.55, .94); pot(g, m, 5.75, 16.75, .86, 0, true);
  // Tiled porch under the south eaves, one step above the side deck.
  slab(g, m.terra, [[0, 7.76], [0, 14.9], [-1.57, 14.9], [-1.57, 8.68]], 0, .26);
  box(g, m.render, -1.6, -.26, 11.79, .06, .262, 6.22, .01);
  box(g, m.terra, -1.78, -.26, 11.79, .34, .16, 6.22); box(g, m.render, -1.965, -.26, 11.79, .06, .162, 6.22, .01);
  foosball(g, m, -.9, 10.72);
  const side = group(g, 0, DECK, 0);
  box(side, m.deck, -4.27, -.12, 10.6, 4.66, .12, 8.2);
  skirt(g, m, [[-1.94, 14.7], [-13, 14.7], [-13, 7.7], [-6.6, 7.7], [-6.6, 6.5], [-1.94, 6.5]], DECK, DECK - .085);
  const cover = group(roof, 0, DECK, 0);
  const posts = [[-6.4, 6.75], [-6.4, 10.55], [-6.4, 14.35], [-2.24, 9.1], [-2.24, 14.35]];
  for (const [x, z] of posts) {
    box(cover, m.trim, x, 0, z, .11, 2.6, .11, .006);
    box(cover, m.trim, x, 0, z, .19, .016, .19, .006);
  }
  for (const z of [6.75, 10.55, 14.35]) box(cover, m.trim, -4.32, 2.56, z, 4.27, .19, .11, .006);
  for (const x of [-6.4, -2.24]) box(cover, m.trim, x, 2.56, 10.55, .11, .19, 7.71, .006);
  for (let j = 0; j < 39; j++) {
    const z = 6.92 + j * .19;
    if (Math.abs(z - 10.55) < .1) continue;
    box(cover, m.steel, -4.32, 2.66, z, 4.06, .026, .15).rotation.x = -.3;
  }
  table(side, m, -3.75, 12.55, 2.1, .98, .74, m.trim);
  for (let j = -1; j <= 1; j++) for (const i of [-1, 1]) chair(side, m, -3.75 + j * .66, 12.55 + i * .78, i > 0 ? PI : 0, true);
  lounge(side, m, -4.55, 7.5, 2.75); lounge(side, m, -5.75, 9.2, 1.75, turn);
  table(side, m, -4.15, 9.05, 1.2, .62, .37, m.trim);
  for (const [x, z] of [[-5.95, 14.1], [-3.95, 14.15], [-2.6, 7.35]]) pot(side, m, x, z, .95, 0, true);
  // The same boards carry on under the pines.
  box(side, m.deck, -9.8, -.12, 11.2, 6.4, .12, 7);
  for (const x of [-7.75, -9.8, -11.85]) for (const z of [9.45, 12.85]) bistro(side, m, x, z);
  for (const z of [8.3, 14.1]) pot(side, m, -12.55, z, .91, 0, true);
}
function lane(g, heads, m, soil) {
  // Smooth paving, level at the accessible WC and easing down to the side deck.
  slab(g, m.path2, [[3.4, 5.78], [3.58, 5.68], [4.28, 6.92], [7.58, 5.05], [10.62, 5.05], [10.62, 3.2], [7.3, 3.2], [3.4, 4.1]], 0, .24);
  sheet(g, m.path2, [[3.4, 5.78], [-1.9, 8.86], [-2.3, 7], [-.9, 5.9], [3.4, 4.1]], x => -.2 * (3.4 - x) / 5.7, .2);
  // Kerb along the garden side, the gravel banked up against it.
  const fall = x => Math.min(0, -.2 * (3.4 - x) / 5.7), edge = [[-1.664, 6.5], [-.9, 5.9], [3.4, 4.1], [7.3, 3.2], [10.62, 3.2]];
  kerbs(g, m.path2, edge.map(([x, z]) => [x, fall(x) + .004, z]));
  loose(g, bank(edge.map(([x, z]) => [x - .03, z - .09]), { top: x => fall(x) - .05, ground: soil, reach: .8 }), m.gravel);
  const back = group(heads, 0, 0, 7.76, .5262 + PI);
  louvre(back, m, -3.4, 2.02, .33, .95);
  const mid = group(heads, 5.93, 0, 5.985, .5155 + PI);
  louvre(mid, m, .2, 2.02, .33, .95);
  line(mid, m.trim, [-.2, 2.04, .17], [-.2, .06, .17], .019);
  for (const [x, z] of [[8.35, 3.6], [4.95, 4.35]]) pot(g, m, x, z, .74);
  loose(g, bed(rect(16.02, .05, 19.2, 12.38), { top: -.193, ground: soil, reach: .6 }), m.gravel);
  box(g, m.deck, 17.271, -.193, 10.467, .936, 1.281, 2.172);
  box(g, m.trim, 17.271, 1.087, 10.467, .964, .047, 2.201);
  box(g, m.trim, 17.742, -.157, 10.467, .021, 1.232, .021);
  for (const z of [1.346, 2.169, 8.103]) pot(g, m, 16.62, z, .897, -.193);
  // Green delivery-yard net above the stone plinth.
  box(g, m.stone, 19.308, -.193, 6.237, .23, .46, 12.3);
  for (let j = 0; j < 7; j++)box(g, m.trim, 19.308, .267, .108 + j * 2.043, .042, 1.46, .041);
  const mesh = shell(0x426650, { transparent: true, opacity: .63, depthWrite: false });
  box(g, mesh, 19.308, .27, 6.237, .015, 1.425, 12.3);
}
// Blue double gate between rendered pillars, at the head of the forecourt.
function gateway(g, m) {
  const x = 17, y = -.245;
  for (const z of [17.55, 21.05]) {
    box(g, m.paper, x, y, z, .46, 1.95, .46);
    box(g, m.trim, x, y + 1.95, z, .54, .05, .54, .008);
  }
  // Two aluminium leaves: a solid frame filled with horizontal slats.
  for (const [z, sign] of [[17.8, 1], [20.8, -1]]) {
    const leaf = group(g, x, y + .07, z, sign > 0 ? -turn - .95 : turn + .95);
    const w = 1.47, h = 1.6, f = .08, n = 11, step = (h - 2 * f) / n;
    for (const u of [f / 2, w - f / 2]) box(leaf, m.trim, u, 0, 0, f, h, .055, .006);
    for (const v of [0, h - f]) box(leaf, m.trim, w / 2, v, 0, w - 2 * f, f, .055);
    for (let k = 0; k < n; k++) box(leaf, m.trim, w / 2, f + k * step + .009, 0, w - 2 * f, step - .018, .026);
    for (const v of [.2, h - .3]) box(leaf, m.trim, -.03, v, 0, .06, .1, .07);
    // Lever handle on the meeting stile, both faces.
    for (const d of [-1, 1]) {
      box(leaf, m.steel, w - f / 2, .93, d * .032, .035, .19, .01);
      box(leaf, m.steel, w - f / 2 - .05, 1.04, d * .062, .13, .02, .018);
      box(leaf, m.steel, w - f / 2, 1.04, d * .046, .02, .02, .032);
    }
  }
  box(g, m.stone, x, y, 14.95, .24, .36, 4.3); box(g, m.concrete, x, y + .36, 14.95, .3, .05, 4.34);
  bars(g, m, [x, 12.85], [x, 17.25], y + .41, 1.12);
  box(g, m.stone, x, y, 22.75, .5, 1.75, .7); box(g, m.concrete, x, y + 1.75, 22.75, .56, .06, .76);
  box(g, m.paper, x - .27, y + .85, 22.75, .02, .55, .5, .004);
}
// Boules court, 12 by 3 m, between the scooters and the padel.
function boules(g, m, soil) {
  const x = -24.3, z = 16.45, y = -.24;
  loose(g, bed(rect(x - 2.3, z - 6.8, x + 2.3, z + 6.8), { top: y + .01, ground: soil, reach: .55 }), m.gravel);
  box(g, m.sand, x, y - .04, z, 3, .075, 12);
  for (const i of [-1, 1]) {
    box(g, m.wood, x + i * 1.56, y - .04, z, .12, .2, 12.24, .01);
    box(g, m.wood, x, y - .04, z + i * 6.06, 3, .2, .12, .01);
  }
  const ball = new THREE.SphereGeometry(.038, 16, 10);
  for (const [u, v] of [[.2, 2.9], [-.35, 3.2], [.5, 3.35], [-.1, 3.7], [.05, 2.45], [-.7, 2.7]]) add(g, ball, m.steel, x + u, y + .073, z + v);
  add(g, new THREE.SphereGeometry(.016, 10, 8), m.lime, x + .02, y + .05, z + 3.1);
  for (const v of [-2.6, 2.6]) {
    const seat = group(g, x + 2.02, y + .01, z + v, turn);
    for (const q of [-1, 0, 1]) box(seat, m.wood, 0, .42, q * .13, 1.6, .045, .115, .008);
    for (const q of [-.62, .62]) box(seat, m.trim, q, 0, 0, .05, .42, .36);
  }
}
// Container clad in pale upright battens, standing straight on the gravel.
function kiosk(g, m, ground, soil) {
  const s = group(g, -32, ground, 42.25, -turn);
  loose(g, bed(rect(-36.4, 37.7, -29.4, 46.8), { top: ground + .015, ground: soil, reach: .9 }), m.gravel);
  for (const x of [-2.6, 0, 2.6]) for (const z of [-.95, .95]) box(s, m.concrete, x, 0, z, .3, .1, .22);
  const y0 = .1, H = 2.5, L = 6.06, D = 2.44, hatch = [1.42, 2.14];
  box(s, m.trim, 0, y0, 0, L, .09, D);
  box(s, m.paper, 0, y0 + .09, -D / 2 + .05, L - .1, H - .1, .05);
  for (const i of [-1, 1]) box(s, m.paper, i * (L / 2 - .05), y0 + .09, 0, .05, H - .1, D - .1);
  box(s, m.vinyl, 0, y0 + .09, 0, L - .12, .02, D - .12);
  // Dark lining first, so the gaps between the battens read as shadow.
  const skin = (x, y, z, w, h, d) => box(s, m.black, x, y, z, w, h, d);
  skin(0, y0, -D / 2, L, H, .03);
  for (const i of [-1, 1]) skin(i * L / 2, y0, 0, .03, H, D);
  const front = D / 2, open = [[-hatch[0] - 1.07, -hatch[0] + 1.07], [hatch[0] - 1.07, hatch[0] + 1.07]];
  skin(0, y0, front, L, 1, .03); skin(0, y0 + 2.12, front, L, H - 2.12, .03);
  for (const [a, b] of [[-L / 2, open[0][0]], [open[0][1], open[1][0]], [open[1][1], L / 2]]) skin((a + b) / 2, y0 + 1, front, b - a, 1.12, .03);
  const batten = (x, y, z, h, a) => box(s, a ? m.batten : m.batten2, x, y, z, a === 2 ? .024 : .074, h, a === 2 ? .074 : .024);
  for (let i = 0, n = Math.round(L / .092); i < n; i++) {
    const x = -L / 2 + (i + .5) * L / n, tone = (i * 7) % 3 ? 1 : 0;
    batten(x, y0, -D / 2 - .028, H, tone);
    if (open.some(([a, b]) => x > a && x < b)) { batten(x, y0, front + .028, .98, tone); batten(x, y0 + 2.14, front + .028, H - 2.14, tone); }
    else batten(x, y0, front + .028, H, tone);
  }
  for (const i of [-1, 1]) for (let j = 0, n = Math.round(D / .092); j < n; j++)
    batten(i * (L / 2 + .028), y0, -D / 2 + (j + .5) * D / n, H, 2);
  box(s, m.black, 0, y0 + H, 0, L + .16, .09, D + .16, .006);
  for (const [a, b] of open) {
    const x = (a + b) / 2, w = b - a;
    for (const e of [a, b]) box(s, m.black, e, y0 + 1, front, .035, 1.13, .1);
    box(s, m.black, x, y0 + 2.12, front, w, .035, .1);
    // Steel counter on black brackets.
    box(s, m.steel, x, y0 + .97, front + .2, w + .06, .045, .56, .006);
    for (const e of [-.75, .75]) line(s, m.black, [x + e, y0 + .95, front + .4], [x + e, y0 + .62, front + .05], .014);
    // Flap hatch, propped open on gas struts and clad like the walls.
    const flap = group(s, x, y0 + 2.15, front + .05); flap.rotation.x = -1.32;
    box(flap, m.black, 0, -1.1, 0, w, 1.1, .03);
    for (let i = 0, n = Math.round(w / .092); i < n; i++) box(flap, m.batten, -w / 2 + (i + .5) * w / n, -1.1, .028, .074, 1.1, .024);
    for (const e of [-1, 1]) line(s, m.black, [x + e * (w / 2 - .04), y0 + 1.55, front + .03], [x + e * (w / 2 - .04), y0 + 2, front + .74], .012);
    // Working wall inside: fridge, shelves, glasses.
    box(s, m.locker, x, y0 + .11, -.82, w - .2, .86, .56); box(s, m.steel, x, y0 + .97, -.82, w - .16, .04, .6);
    for (const h of [1.42, 1.78]) {
      box(s, m.oak, x, y0 + h, -.99, w - .3, .03, .24);
      for (let i = 0; i < 13; i++) disc(s, [m.green, m.clay, m.edge, m.porcelain][(i + (h > 1.5 ? 1 : 0)) % 4], x - .82 + i * .137, y0 + h + .03, -.99, .033, .19, .035, 8);
    }
    for (const e of [-.42, .42]) stool(s, m, x + e, front + .82, 0, m.trim, .75);
    line(s, m.black, [x, y0 + H, .3], [x, y0 + 2.1, .3], .006);
    add(s, new THREE.SphereGeometry(.05, 12, 8), m.glow, x, y0 + 2.05, .3);
  }
  gear(s, m, { add, box, disc, line, group }, front);
  highTable(s, m, 0, front + 2.35, .4);
  disc(s, m.black, 0, y0 + H + .09, 0, .001, .001);
}

// Two intersecting canal-tile gables upstairs, one hipped lean-to below.
function roofs(g, up, m) {
  const upNormal = new THREE.Vector3(0, 1, 0);
  // No two tiles leave the kiln the same.
  const fired = (c, i) => {
    const f = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1, h = Math.abs(Math.sin(i * 78.233) * 12345.678) % 1;
    c.setRGB(.78 + .34 * f, (.78 + .34 * f) * (.95 + .07 * h), (.78 + .34 * f) * (.9 + .12 * h));
  };
  function tiles(parent, depth, length, height) {
    const count = Math.ceil(depth / .234);
    const segments = Array.from({ length: count }, (_, i) => {
      const x = (i + .5) * depth / count - depth / 2;
      return [new THREE.Vector3(x, height, -length / 2), new THREE.Vector3(x, height, length / 2), upNormal];
    });
    parent.add(channels(segments, m.canal, { r: .064, tint: fired }));
    const fallen = litter();
    for (let i = 1; i < count; i++) { const x = i * depth / count - depth / 2; fallen.channel(new THREE.Vector3(x, 0, -length / 2), new THREE.Vector3(x, 0, length / 2), .1); }
    fallen.into(parent);
  }
  // Project the cut tile ends beyond the fascia. A short, tapered
  // half-barrel gives the verge a visible lip and a hollow underside.
  function eaves(parent, width, z, y) {
    const count = Math.ceil(width / .234);
    parent.add(channels(Array.from({ length: count }, (_, i) => {
      const x = (i + .5) * width / count - width / 2;
      return [new THREE.Vector3(x, y, z - .113), new THREE.Vector3(x, y - .004, z + .065), upNormal];
    }), m.canal, { r: .071, tint: fired }));
    box(parent, m.wood, 0, y - .119, z + .006, width, .096, .061, .009);
  }
  function pitch(parent, x0, x1, z0, z1, eave, rise) {
    const cx = (x0 + x1) / 2, span = (x1 - x0) / 2, depth = z1 - z0, mid = (z0 + z1) / 2;
    const slope = Math.atan2(rise, span), length = Math.hypot(span, rise);
    for (const sign of [-1, 1]) {
      const half = group(parent, cx + sign * span / 2, eave + rise / 2, mid);
      half.rotation.z = -sign * slope;
      const plane = group(half, 0, 0, 0, turn);
      box(plane, m.roof, 0, -.126, 0, depth, .126, length + .06);
      box(plane, m.wood, 0, -.158, 0, depth, .032, length);
      tiles(plane, depth, length, .006);
      const edge = group(plane, 0, 0, sign * length / 2, sign > 0 ? 0 : PI);
      eaves(edge, depth, 0, .006);
      for (let i = 0; i < Math.ceil(depth / .68); i++)
        box(half, m.wood, 0, -.24, z0 + .286 + i * .68 - mid, length, .105, .072);
    }
    const count = Math.ceil(depth / .385), step = depth / count;
    // Each ridge tile laps over the next, so the line steps instead of running as one tube.
    parent.add(channels(Array.from({ length: count }, (_, i) => [
      new THREE.Vector3(cx, eave + rise - .002, z0 + i * step - .02), new THREE.Vector3(cx, eave + rise + .028, z0 + (i + 1) * step + .03), upNormal,
    ]), m.canal, { r: .124, tint: fired }));
    for (const z of [z0 + .394, z1 - .394]) {
      const triangle = new THREE.Shape();
      triangle.moveTo(x0 + .182, eave - .199);
      triangle.lineTo(x1 - .182, eave - .199);
      triangle.lineTo(cx, eave + rise - .117);
      const geo = new THREE.ExtrudeGeometry(triangle, { depth: .136, bevelEnabled: false });
      add(parent, mapUV(geo, 0, 0, z), m.concrete, 0, 0, z - .068);
    }
  }
  pitch(up, 4.982, 16.291, 8.119, 13.31, 2.895, 1.374);
  pitch(up, 10.315, 16.295, -.414, 8.87, 2.909, .792);
  const planes = [[(x, z) => x + z - 13.06, true], [(x, z) => 13.06 - x - z, false]];
  const above = new THREE.Vector3(0, 1, 0);
  for (const [side, front] of planes) {
    const poly = clip(ROOF, side);
    sheet(g, m.roof, poly, roofY, .13);
    sheet(g, m.timber, poly, (x, z) => roofY(x, z) - .13, .034);
    const k = front ? 0 : 1, lo = Math.min(...poly.map(p => p[k])), hi = Math.max(...poly.map(p => p[k]));
    const span = c => {
      const line = clip(clip(poly, (...p) => p[k] - c + .001), (...p) => c + .001 - p[k]).map(p => p[1 - k]);
      return line.length ? [Math.min(...line), Math.max(...line)] : [0, 0];
    };
    const at = (c, d) => { const [x, z] = front ? [c, d] : [d, c]; return new THREE.Vector3(x, roofY(x, z) + .006, z); };
    const rows = [], fallen = litter(), count = Math.ceil((hi - lo) / .234);
    for (let i = 0; i < count; i++) {
      const c = lo + (i + .5) * (hi - lo) / count, [a, b] = span(c);
      if (b - a > .05) rows.push([at(c, a), at(c, b), above]);
      const v = c + .5 * (hi - lo) / count, [e, f] = span(v);
      if (i < count - 1 && f - e > 1.2) fallen.channel(at(v, e), at(v, f), .18);
    }
    fallen.into(g);
    g.add(channels(rows, m.canal, { r: .064, tint: fired }));
    // Purlins run level, parallel to the eaves.
    const d = 1 - k, from = Math.min(...poly.map(p => p[d])), to = Math.max(...poly.map(p => p[d]));
    for (let c = from + .3; c < to - .1; c += .46) {
      const cross = clip(clip(poly, (...p) => p[d] - c + .001), (...p) => c + .001 - p[d]).map(p => p[k]);
      if (!cross.length) continue;
      const a = Math.min(...cross) + .02, b = Math.max(...cross) - .02;
      const [x, z] = front ? [(a + b) / 2, c] : [c, (a + b) / 2];
      if (b - a > .2) box(g, m.timber, x, roofY(x, z) - .262, z, front ? b - a : .066, .1, front ? .066 : b - a);
    }
  }
  const hip = [];
  for (let i = 0; i < 24; i++) {
    const p = i / 24, q = (i + 1.12) / 24, at = (t, lift) => new THREE.Vector3(-2.12 + 7.1 * t, 2.665 + 1.562 * t + lift, 15.18 - 7.1 * t);
    hip.push([at(p, .02), at(q, -.008), above]);
  }
  g.add(channels(hip, m.canal, { r: .125, tint: fired }));
  const front = group(g, 1.585, 0, 15.13), south = group(g, -2.07, 0, 11.74, -turn);
  eaves(front, 7.31, 0, 2.666);
  eaves(south, 6.78, 0, 2.666);
  // Dark timber beams carry the eaves on the stone side walls.
  box(g, m.fascia, 1.585, 2.335, 14.86, 7.2, .2, .17, .012);
  box(g, m.fascia, -1.86, 2.335, 11.68, .17, .2, 6.25, .012);
  for (const x of [.95, 3.95]) {
    box(g, m.trim, x, 2.39, 14.985, .16, .114, .071);
    box(g, m.glow, x, 2.404, 15.022, .131, .079, .011);
  }
  // Raking walls close the lounge up to the ceiling.
  const stoneOut = (a, b, mat, y0 = 2.94) => {
    infill(g, m.paint, a, b, .25, y0, soffit);
    infill(g, mat, a, b, .03, y0, soffit, (contains(RDC_FOOT, (a[0] + b[0]) / 2 - (b[1] - a[1]) * .02, (a[1] + b[1]) / 2 + (b[0] - a[0]) * .02) ? -1 : 1) * .139);
  };
  stoneOut([5.05, 12.83], [0, 12.83], m.stone);
  stoneOut([0, 12.83], [0, 7.76], m.concrete);
  const R = t => [3.58 * t, 7.76 - 2.08 * t];
  stoneOut(R(0), R(.126), m.stone); stoneOut(R(.126), R(.712), m.concrete); stoneOut(R(.712), R(1), m.stone);
  stoneOut([3.58, 5.68], [4.28, 6.92], m.stone);
  infill(g, m.paint, [5.17, 8.4], [5.17, 12.83], .2, 2.94, soffit);
  // Three painted beams fan out over the lounge.
  const under = (x, z) => [x, soffit(x, z) - .02, z];
  beam(g, m.beam, under(.2, 12.72), under(4.2, 8.86), .2, .34);
  beam(g, m.beam, under(1.72, 11.34), under(1.95, 6.8), .2, .32);
  beam(g, m.beam, under(1.72, 11.34), under(5.07, 10.7), .2, .32);
  // Rubble chimney breast, and its rendered stack above the tiles.
  slab(g, m.rubble, FLOORS.rdc.chimney, 3.9, 2.88);
  slab(g, m.concrete, [[4.02, 7.12], [4.62, 6.79], [5.13, 7.52], [5.13, 8.31], [4.52, 8.31]], 5.42, 1.65);
  slab(g, m.concrete, [[3.94, 7.09], [4.64, 6.69], [5.2, 7.49], [5.2, 8.38], [4.46, 8.38]], 5.54, .12);
  label(up, 10.593, 2.12, 13.0, 3.85, 1.03, null);
  // Slim aluminium canopy over the café doors.
  const awning = group(g, 12.75, 2.47, 12.985);
  box(awning, m.trim, 0, 0, .48, 3.86, .07, .96, .008);
  box(awning, m.steel, 0, -.012, .955, 3.88, .1, .022);
  for (const x of [-1.7, 0, 1.7]) line(awning, m.steel, [x, .45, 0], [x, .07, .78], .012);
  for (const x of [15.964]) {
    line(g, m.trim, [x, 0, 13.033], [x, 2.959, 13.033], .041);
    line(up, m.trim, [x, -.141, 13.033], [x, 2.918, 13.033], .041);
    for (const y of [.37, 2.45]) {
      disc(g, m.steel, x, y, 13.033, .048, .043);
      disc(up, m.steel, x, y, 13.033, .048, .043);
    }
  }
}

function upperDeck(g, m) {
  // Bare waterproofing inside a concrete kerb. The railing already there stays,
  // stripped of its green mesh and painted black.
  const pts = FLOORS.r1.rooms.find(r => r.id === 'terrasse').poly;
  slab(g, m.concrete, pts, -.03, .175);
  slab(g, m.membrane, pts, 0, .03);
  const wave = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) =>
    new THREE.Vector3(.026 * Math.sin(i * PI / 2), i * .095, 0))), 16, .0075, 5);
  for (let i = 0; i < 2; i++) {
    const [f, len] = run(g, pts[i], pts[i + 1]);
    box(f, m.concrete, len / 2, -.2, 0, len + .1, .36, .2, .01);
    for (const y of [.24, 1.03]) box(f, m.black, len / 2, y, 0, len, .035, .035);
    for (let j = 0, n = Math.ceil(len / 1.5); j <= n; j++) box(f, m.black, len * j / n, .16, 0, .04, .92, .04);
    for (let j = 1, n = Math.round(len / .125); j < n; j++) add(f, wave, m.black, len * j / n, .26, 0);
  }
  // Low raking parapet where the lounge roof meets the terrace.
  for (const [a, b] of [[pts[2], pts[3]], [pts[3], pts[4]]]) infill(g, m.concrete, a, b, .16, -.15, (x, z) => roofY(x, z) - STOREY - .05);
  bistro(g, m, 8.877, 5.543, turn);
  bistro(g, m, 6.375, 6.841);
  pot(g, m, 5.75, 8.05, .936);
  pot(g, m, 9.866, 7.793, .946);
  bistro(g, m, 6.122, 10.736);
  pot(g, m, 5.591, 12.352, .592);
  box(g, m.concrete, 5.215, 0, 10.668, .176, .892, 4.275);
  box(g, m.concrete, 5.215, .892, 10.668, .24, .05, 4.275);

  // Balcon 1: a solid ledge, no bars, as on the photos of the office (bureau) and of the path (allee).
  // Flush with the façade outside; inside, a thick band stands proud of the wall below it.
  box(g, m.paint, 10.595, 0, .957, .2, .64, 2.165);
  box(g, m.paint, 10.64, .62, .957, .29, .28, 2.165, .012);
  box(g, m.stone, 10.481, 0, .95, .03, .9, 2.18);
  box(g, m.concrete, 10.551, 0, -.139, .17, .9, .03);
  box(g, m.alu, 10.535, .9, 1.02, .05, .03, 1.79);
}

// Scale figures, clear of the furniture. Those upstairs lift away with their floor.
function people(plan, interior, rooms) {
  const put = (g, y, list) => {
    for (const [who, x, z] of list) { const f = figure(FIG[who], x, y, z); if (f) g.add(f); }
  };
  put(interior, 0, [['waiter', 11.2, 10.6], ['dress', 2.2, 8.5]]);
  put(plan, 0, [['padel', 1.3, 15.4], ['couple', 11.1, 15.75]]);
  put(plan, DECK, [['coffee', -4.9, 10.9]]);
  put(rooms, 0, [['coffee', 7.75, 10.9]]);
}

// A few pine needles and dry leaves where the wind leaves them: along walls and steps, in corners.
function strewn(plan, upper, approach) {
  const decks = litter();
  decks.along([4.5, 12.9], [.3, 12.9], 0, .3); decks.along([16.4, 12.9], [6.8, 12.9], 0, .2); decks.along([5.4, 17.28], [16.4, 17.28], 0, .28);
  decks.over(0, 13, 5, 16.3, 0, .15); decks.over(6.6, 13.1, 16.4, 17.3, 0, .12);
  decks.along([-2, 14.6], [-2, 6.7], DECK, .45); decks.along([-.03, 14.6], [-.03, 8.2], 0, .25);
  decks.over(-6.6, 6.6, -1.9, 14.7, DECK, .12); decks.over(-13, 7.8, -6.4, 14.6, DECK, .35);
  decks.over(7.3, 3.1, 10.6, 5.1, 0, .25);
  decks.into(plan);
  const ground = litter();
  ground.along([4.9, 16.7], [.1, 16.7], -.24, .5); ground.along([16.4, 17.43], [5.3, 17.43], -.24, .45); ground.along([-1.7, 16.36], [-6.4, 16.36], -.24, .35);
  ground.over(0, 17.5, 16.8, 21.7, -.24, .1); ground.over(-7.5, 16.4, 0, 19, -.24, .16);
  ground.into(approach);
  const high = litter();
  high.ring(FLOORS.r1.rooms.find(r => r.id === 'terrasse').poly, 0, .11, .3);
  high.into(upper);
}

export function buildProject(props, groundAt, gate) {
  const root = new THREE.Group(), m = palette();
  root.name = 'Projet · TC Bandol';
  const plan = group(root, PLAN_ORIGIN.x, FINISH, PLAN_ORIGIN.z, turn);
  const roofsGroup = group(plan), interior = group(plan), upper = group(plan, 0, STOREY);
  const upRoof = group(upper), upperInterior = group(upper);
  const footprint = RDC_FOOT;
  slab(plan, m.concrete, footprint, -.039, .215);
  // Large grey tiles in the public rooms, pale ones in the wet rooms.
  slab(plan, m.floor, footprint, 0, .039);
  for (const id of ['pmr', 'vestF', 'vestH', 'douchesF', 'douchesH'])
    slab(plan, m.tile, FLOORS.rdc.rooms.find(o => o.id === id).poly, .003, .012);
  slab(plan, m.rubble, FLOORS.rdc.chimney, 1.02, 1.02);
  // Split the upstairs slab around the existing stair. The landing is continuous.
  const hole = [[14.9, 3.812], [14.9, 7.42], [15.895, 7.42], [15.895, 3.812]];
  const shape = new THREE.Shape(R1_FOOT.map(([x, z]) => new THREE.Vector2(x, -z)));
  shape.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))));
  const floor = new THREE.ExtrudeGeometry(shape, { depth: .161, bevelEnabled: false });
  floor.rotateX(-turn);
  add(upper, mapUV(floor, 0, -.161, 0), m.vinyl, 0, -.161, 0);
  // Plain white ceiling below it, over the reception and the kitchen.
  const ceiling = new THREE.ExtrudeGeometry(shape, { depth: .014, bevelEnabled: false });
  ceiling.rotateX(-turn);
  add(upper, mapUV(ceiling, 0, -.175, 0), m.paper, 0, -.175, 0);
  for (const room of FLOORS.r1.rooms) {
    if (room.id === 'balcon1' || room.id === 'balcon2') slab(upper, m.deck, room.poly, .004, .012);
    if (room.id === 'perso') slab(upper, m.tile, room.poly, .004, .012);
  }
  walls(plan, roofsGroup, m, 'rdc');
  walls(upper, upRoof, m, 'r1');
  roofs(roofsGroup, upRoof, m);
  // Solid head over the balcony opening.
  box(upRoof, m.concrete, 5.215, 2.17, 10.668, .28, .74, 4.29);
  for (const [x, z, u, v, t] of FLOORS.rdc.porch) {
    infill(plan, m.stone, [x, z], [u, v], t, -.26, () => 1.02);
    infill(roofsGroup, m.stone, [x, z], [u, v], t, 1.02, soffit);
  }
  salon(interior, m, props);
  changing(interior, m);
  // Stair handrail on its wall brackets. It leaves with the walls above 1 m in the cutaway.
  line(roofsGroup, m.steel, [15.82, 1, 7.435], [15.82, 4.025, 3.149], .021);
  for (const t of [.08, .5, .92]) { const y = 1 + 3.025 * t, z = 7.435 - 4.286 * t; line(roofsGroup, m.steel, [15.82, y - .02, z], [15.89, y - .06, z], .008); }
  kitchen(interior, m);
  upstairs(upperInterior, m);
  upperDeck(upper, m);
  const tools = { add, box, disc, line, group, monitor };
  roomDetails(interior, upperInterior, m, tools);
  // Cover the photographic footprint of the old terrace and forecourt.
  const approach = group(plan);
  const soil = (x, z) => groundAt(PLAN_ORIGIN.x + z, PLAN_ORIGIN.z - x) - FINISH;
  const drive = bed([[16.75, 12.86], [17.25, 21.9], [1, 21.9], [-8, 19.4], [-20.39, 16.91], [-20.39, 11.13], [-12.77, 12.8], [.3, 12.8]], { top: -.245, ground: soil, reach: .5 });
  { // no worn edge where the walk to the courts opens into the drive
    const at = drive.attributes.position, soft = drive.attributes.soft;
    for (let i = 0; i < at.count; i++) soft.setX(i, soft.getX(i) * (1 - THREE.MathUtils.smoothstep(tarmacAt(PLAN_ORIGIN.x + at.getZ(i), PLAN_ORIGIN.z - at.getX(i)), .1, .45)));
  }
  loose(approach, drive, m.asphalt, .2);
  const gardenCrown = group(root);
  landscape(root, groundAt, m, box, line, disc, add, gardenCrown, gate);
  // The ivy uses site coordinates. Keep its world transform when lifting
  // the upper portion of the façade for the ground-floor plan.
  roofsGroup.attach(gardenCrown);
  terrace(plan, roofsGroup, m);
  lane(plan, roofsGroup, m, soil);
  parking(plan, m, props);
  gateway(approach, m);
  boules(plan, m, soil);
  kiosk(plan, m, groundAt(35.42, 40) - FINISH, soil);
  outside(plan, roofsGroup, upper, m, tools, approach);
  strewn(plan, upper, approach);
  // Maquette keeps the colours of every space on the list, furniture and pots included (Jules).
  // The drive, the gate and the rest of the site turn to paper.
  (function mark(o) {
    if (o === approach) return;
    if (o.isMesh) o.userData.building = true;
    o.children.forEach(mark);
  })(plan);
  people(plan, interior, upperInterior);
  return { root, roofs: roofsGroup, interior, upper, upRoof, upperInterior, glass: m.glass };
}
