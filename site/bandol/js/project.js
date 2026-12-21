// Metres in the same orientation as the drawing in plan/index.html.
// x points north, z points east. Rotate the whole drawing once at the site origin.
import * as THREE from 'three';
import { cushion, profile, turned } from './profiles.js';
import { finish } from './finishes.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { landscape, oliveSpray, cycad } from './landscape.js';
import { pbr, tileMaterial } from './materials.js';
import { scooter, channels } from './geo.js';
import { PLAN_ORIGIN } from './config.js';
import { FLOORS, RDC_FOOT, R1_FOOT } from './plan-data.js';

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
  return g;
}

function add(g, geo, mat, x = 0, y = 0, z = 0, angle = 0) {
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
  if (m.map) mapUV(geo, x, y + h / 2, z);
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
function run(g, a, b, y = 0) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  return [group(g, a[0], y, a[1], -Math.atan2(dz, dx)), Math.hypot(dx, dz)];
}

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
    stone: pbr('stone', { sat: .7, color: new THREE.Color(1.31, 1.28, 1.16) }), concrete: pbr('concrete', { sat: .71, color: new THREE.Color(1.23, 1.21, 1.18) }),
    oak: pbr('oak', { sat: .66 }), roof: pbr('roof'), slab: pbr('slab'), path: pbr('slab', { color: 0xe9c4ae }), gravel: pbr('gravel'), asphalt: pbr('asphalt', { color: new THREE.Color(3.66, 3.75, 3.84), roughness: .96 }),
    deck: finish('deck', 0xdbc4a5), tile: finish('tile', 0xdccdb9), grid: grassPavers(),
    vinyl: finish('vinyl', 0xd2bfa6), paper: finish('plaster', 0xf7f5ef), paint: finish('plaster', 0xeee1cd),
    locker: finish('metal', 0xc3c5c4, .14), trim: finish('metal', 0x848887, .39),
    steel: finish('metal', 0xc1c5c4, .58), black: shell(0x2f3133),
    glass: shell(0x799ea5, { transparent: true, opacity: .17, userData: { glass: true }, depthWrite: false, roughness: .052, metalness: 0, envMapIntensity: 1.15 }),
    edge: shell(0x69918e, { roughness: .23 }), porcelain: shell(0xfbf9f5, { roughness: .23 }),
    cushion: finish('canvas', 0xe0ceb2), linen: finish('canvas', 0xbaad99), rug: finish('rug', 0xb3a18b),
    wood: finish('ash', 0xc6a174), leaf: shell(0x627353),
    navy: shell(0x374a57), clay: shell(0xb16547), green: shell(0x497967)
  };
  m.stone.masonry = masonryField(m.stone.aoMap);
  // Cast plaster, card, frosted glass and foliage in the scale model.
  for (const key of ['asphalt', 'gravel', 'grid', 'path']) m[key].userData.clay = { color: [.492, .475, .433] };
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
      outgoingLight = mix(outgoingLight, courts * vec3(.71, .81, .88), .94 * visible);
      diffuseColor.a = mix(diffuseColor.a + .115 * visible, .88, grazing);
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
      .map(o => ({ type: o.k, from: Math.min(lo(o.a), lo(o.b)), to: Math.max(lo(o.a), lo(o.b)) }))
      .filter(o => o.to - o.from > .001);
    // The first bay is drawn as one glazed opening. The entrance photo
    // shows a narrow hinged leaf on its left and two fixed lights.
    if (!upper && z === 12.83 && z1 === z)
      cuts.push({ type: 'door', from: lo([2.2, z]), to: lo([1.2, z]) });
    const sharedWall = !upper && x === 10.62 && z === 0 && x1 === 10.62 && z1 === 8.54;
    const stops = [...new Set([0, len, ...cuts.flatMap(o => [o.from, o.to])])];
    if (sharedWall) stops.push(5.3); // the rest of this elevation backs onto the accessible WC
    stops.sort((a, b) => a - b);
    // Exposed masonry is an outer skin only. White plaster returns inside the rooms.
    const exterior = t === .25 && !sharedWall;
    const face = upper ? m.concrete : m.stone;
    for (let i = 1; i < stops.length; i++) {
      const l = stops[i - 1], r = stops[i], mid = (l + r) / 2, w = r - l;
      const matches = cuts.filter(o => mid > o.from && mid < o.to);
      const k = (matches.find(o => o.type !== 'win') || matches[0])?.type;
      const u = x + dx * mid, v = z + dz * mid;
      const wet = !upper && u >= 10.6 && v < 7.6;
      const outer = exterior || (sharedWall && v < 5.3);
      const skin = outer && !(upper && (v === 8.54 && u < 10.62 || u === 10.62 && v > 2.04));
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
      const sill = k !== 'win' || sliding || (!upper && v > 12.7 && u < 11) ? 0 : wet ? 1.25 : .87;
      const top = 2.29;
      solid(seg, 0, Math.min(sill, 1.02));
      if (sill > 1.02) solid(cap, 1.02, sill - 1.02);
      solid(cap, top, height - top);
      if (k === 'open') continue;
      const glazed = k === 'win' || sliding || k === 'door2' && outer || outer && v === 12.83 || upper && outer && v < 9 && u < 11;
      const frame = (part, y, h) => {
        if (h <= 0) return;
        const count = glazed ? Math.ceil(w / 1.34) : k === 'door2' ? 2 : 1;
        for (let j = 0; j <= count; j++) {
          const jamb = l + .022 + j * (w - .044) / count;
          box(part, m.trim, jamb, y, 0, .044, h, .09);
          if (glazed && outer) {
            box(part, m.black, jamb, y, 0, .057, h, .042);
            box(part, m.steel, jamb, y, outside*.045, .031, h, .006);
          }
        }
        box(part, glazed ? m.glass : m.locker, mid, y, 0, w - .05, h, .033);
      };
      frame(seg, sill, 1.02 - sill); frame(cap, Math.max(1.02, sill), top - Math.max(1.02, sill));
      box(cap, m.trim, mid, top - .052, 0, w, .052, .09);
      if (outer && sill > 0) {
        const ledge = sill > 1.02 ? cap : seg;
        box(ledge, m.concrete, mid, sill - .064, outside * .137, w + .092, .063, .152, .008);
        box(ledge, m.trim, mid, sill - .061, outside * .202, w + .068, .017, .021);
      }
      if (sill > 0) box(sill > 1.02 ? cap : seg, m.trim, mid, sill, 0, w, .048, .14);
      if (outer && glazed && !sill) {
        box(seg, m.trim, mid, .009, 0, w, .055, .094);
        box(seg, m.steel, mid, .003, outside * .077, w, .009, .065);
        if (k !== 'win') {
          box(seg, m.trim, mid, .815, 0, w, .062, .066);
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
  cv.width = 1024; cv.height = Math.ceil(1024 * h / w);
  const ctx = cv.getContext('2d');
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  if (text) {
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '600 ' + Math.round(cv.height * .78) + 'px Arial, sans-serif';
    ctx.fillText(text, 512, cv.height * .52, 1000);
  } else {
    const draw = () => {
      const crest = document.querySelector('.mark-crest'), ph = document.querySelector('.mark-ph');
      if (!crest.naturalWidth || !ph.naturalWidth) return;
      const ch = cv.height * .94, pw = 980 - ch, phh = pw * ph.naturalHeight / ph.naturalWidth;
      ctx.clearRect(0, 0, 1024, cv.height);
      ctx.drawImage(crest, 5, 5, ch, ch);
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
      ctx.drawImage(ph, 1020 - pw, (cv.height - phh) / 2, pw, phh);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#353636'; ctx.fillRect(0, 0, 1024, cv.height);
      ctx.globalCompositeOperation = 'source-over';
      map.needsUpdate = true;
    };
    document.querySelectorAll('.mark img').forEach(i => i.addEventListener('load', draw, { once: true }));
    draw();
  }
  add(g, new THREE.PlaneGeometry(w, h), shell(0xffffff, { map, alphaTest: .32 }), x, y, z, angle);
}

function planter() {
  const section = [[.13, .003], [.18, .008], [.218, .033], [.267, .11], [.296, .229],
    [.303, .341], [.29, .45], [.281, .474], [.274, .48], [.252, .48], [.246, .47], [.255, .415]];
  return new THREE.LatheGeometry(section.map(p => new THREE.Vector2(...p)), 24);
}

function pot(g, m, x, z, s = 1, y = 0, low = false) {
  const p = group(g, x, y, z); p.scale.setScalar(s);
  p.userData.planting = true;
  add(p, m.bowl, m.paint);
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
    storage(g, m, lx, 5.1, 8, 3.58, sign * turn);
    bench(g, m, bx, 5.1, 2.78, turn);
    box(g, m.oak, bx + sign * .244, 1.396, 5.1, .039, .12, 2.777);
    for (const side of [-1, 1]) box(g, m.trim, bx + sign * .244, .997, 5.1 + side * 1.205, .032, .43, .032);
    for (let i = 0; i < 7; i++) {
      const z = 3.81 + i * .427;
      line(g, m.steel, [bx + sign * .244, 1.46, z], [bx + sign * .132, 1.518, z], .016);
    }
    box(g, m.locker, gate, 1.02, 7.61, .767, .58, .052);
    label(g, gate, 1.49, 7.639, .72, .095, sign === 1 ? 'Vestiaire femmes' : 'Vestiaire hommes');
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
  line(g, m.steel, [15.82, 1, 7.435], [15.82, 4.025, 3.149], .028);
  box(g, m.paper, 11.16, 2.406, 8.597, 2.788, .235, .095);
  for (const x of [10.653, 11.674]) box(g, m.trim, x, 1.019, 8.593, .036, 1.388, .041);
  label(g, 11.16, 2.526, 8.652, 2.7, .161, 'Accès vestiaires, sanitaires hommes, femmes');
}

function kitchen(g, m) {
  // Fluted return counter with grey top. The kitchen remains open behind it.
  box(g, m.wood, 11.45, 0, 10.398, .6, 1, 2.3);
  box(g, m.wood, 12.275, 0, 11.25, 1.05, 1, .6);
  for (let i = 0; i < 43; i++) box(g, m.paint, 11.138, .068, 9.279 + i * .054, .026, .928, .023);
  for (let i = 0; i < 30; i++) box(g, m.paint, 11.176 + i * .054, .068, 11.56, .022, .928, .024);
  box(g, m.locker, 11.44, 1, 10.401, .696, .067, 2.395, .017);
  box(g, m.locker, 12.316, 1, 11.25, 1.055, .067, .695, .017);
  // A thin sign panel ends above the worktop, leaving an open passage on either side.
  box(g, m.paint, 11.721, 1.067, 10.49, .082, 1.174, 1.68);
  label(g, 11.668, 1.809, 10.49, 1.427, .411, null, -turn);
  label(g, 11.668, 1.457, 10.49, 1.421, .142, 'TC BANDOL TENNIS PADEL', -turn);
  label(g, 11.668, 1.239, 10.49, .937, .091, 'BACK-OFFICE CUISINE', -turn);
  box(g, m.black, 11.45, 1.069, 9.485, .175, .16, .055);
  box(g, m.black, 11.444, 1.173, 9.485, .036, .214, .302, .012).rotation.z = -.27;
  box(g, m.trim, 11.249, 1.069, 9.743, .184, .062, .109, .017);
  box(g, m.trim, 11.499, 1.069, 10.02, .176, .142, .156, .018);
  for (const z of [9.855, 10.844]) {
    disc(g, m.linen, 10.762, .71, z, .205, .067);
    for (const s of [-1, 1]) for (const t of [-1, 1]) line(g, m.wood, [10.762 + s * .166, 0, z + t * .166], [10.762 + s * .123, .719, z + t * .123], .024);
    line(g, m.wood, [10.617, .264, z - .155], [10.617, .264, z + .155], .018);
  }
  for (const [x, z, w, d] of [[14.288, 8.966, 3.143, .59], [16.154, 10.8, .583, 3.626], [14, 10.68, 1.62, .824]]) {
    box(g, m.locker, x, 0, z, w, .86, d);
    box(g, m.steel, x, .86, z, w + .045, .05, d + .045);
  }
  box(g, m.steel, 12.345, 0, 9.008, .672, 1.949, .655, .033);
  box(g, m.trim, 12.345, 1.214, 9.339, .653, .024, .018);
  box(g, m.trim, 16.149, .909, 10.019, .415, .012, .631);
  line(g, m.steel, [16.381, .9, 10.01], [16.325, 1.221, 10.01], .016);
  line(g, m.steel, [16.325, 1.221, 10.01], [16.143, 1.221, 10.01], .016);
  for (const x of [16.018, 16.284]) for (const z of [11.465, 11.767]) disc(g, m.black, x, .91, z, .115, .011);
  for (let i = 0; i < 5; i++) box(g, m.wood, 7.138, .143 + .394 * i, 7.19, .449, .045, 2.296);
  for (const z of [6.089, 8.296]) for (const x of [6.945, 7.34]) box(g, m.trim, x, 0, z, .036, 1.783, .036);
  for (let i = 0; i < 3; i++) {
    const x = 5.548 + i * .452;
    disc(g, m.steel, x, .01, 7.832, .202, .535);
    for (const y of [.062, .424, .529]) disc(g, m.trim, x, y, 7.832, .206, .022);
    disc(g, m.trim, x, .542, 7.832, .047, .031);
    for (let j = 0; j < 6; j++) disc(g, j % 2 ? m.green : m.navy, 7.137, .579 + i * .394, 6.372 + j * .335, .065, .244);
  }
}

function salon(g, m, props) {
  // Keep the aisle along the fireplace clear from the porch to the bar.
  box(g, m.rug, 5.7, .003, 11.697, 4.03, .015, 1.965);
  lounge(g, m, 5.7, 12.189, 2.057, PI);
  lounge(g, m, 4.169, 11.337, .81, turn + .21);
  lounge(g, m, 7.231, 11.337, .81, -turn - .21);
  table(g, m, 5.7, 11.259, 1.242, .524, .354);
  box(g, m.stone, 4.72, .006, 8.879, 1.444, 2.927, .49);
  box(g, m.black, 4.72, 1.235, 9.141, 1.223, .696, .059, .024);
  // Pedestal, string bed, side clamps and tension head.
  disc(g, m.trim, 4.539, 0, 9.617, .283, .062);
  disc(g, m.trim, 4.539, .062, 9.617, .052, .834);
  box(g, m.navy, 4.596, .888, 9.617, .821, .11, .341, .028);
  for (const i of [-1, 1]) box(g, m.black, 4.477 + i * .218, .992, 9.617, .084, .123, .299);
  for (let j = 0; j < 6; j++)line(g, m.steel, [4.243, 1.062, 9.523 + j * .035], [4.71, 1.062, 9.523 + j * .035], .005);
  box(g, m.trim, 4.916, .996, 9.617, .176, .128, .171);
  box(g, m.oak, 2.276, .035, 8.956, 2.924, .061, .448);
  for (const x of [.916, 3.643]) box(g, m.trim, x, 0, 8.963, .033, 1.722, .034);
  line(g, m.trim, [.9, 1.704, 8.963], [3.657, 1.704, 8.963], .02);
  for (let i = 0; i < 19; i++) {
    const x = 1.041 + i * .134, cloth = [m.paper, m.paper, m.navy, m.wood, m.linen, m.green][Math.floor(i / 3.2)];
    line(g, m.trim, [x, 1.704, 8.963], [x, 1.543, 8.963], .01);
    // Hanging jerseys taper into the shoulders. A slightly flared hem and
    // staggered sleeves leave daylight between garments on the rail.
    const hem = .945 - .059 * (i % 3);
    add(g, profile([[hem,.07,.407,.034],[hem+.05,.066,.398,.031],
      [1.179,.046,.364,.021],[1.397,.061,.406,.029],[1.506,.058,.355,.028],
      [1.554,.047,.164,.021]], 2), cloth, x, 0, 8.963);
    for (const sign of [-1,1]) {
      const sleeve = profile([[0,.084,.137,.04],[.15,.071,.124,.035],[.198,.046,.076,.022]], 2);
      add(g, sleeve, cloth, x, 1.276, 8.963 + sign * .254).rotation.x = -sign * .46;
    }
    add(g, profile([[1.538,.05,.165,.023],[1.573,.052,.145,.024]], 2), m.trim, x, 0, 8.963);
  }
  for (const x of [1.772, 2.838]) box(g, m.trim, x, 1.013, 8.672, .029, 1.113, .032);
  box(g, m.wood, 2.31, 1.79, 8.704, 1.382, .443, .054);
  for (const z of [9.714, 12.019]) box(g, m.trim, .535, 0, z, .044, 1.84, .044);
  // Keep the side window visible through the open racket display.
  for (const y of [1.278, 1.797])
    box(g, m.trim, .533, y, 10.872, .038, .043, 2.349);
  label(g, 2.31, 2.023, 8.735, 1.141, .204, 'EYLAP', 0, '#fffdf6');
  for (let j = 0; j < 4; j++) {
    box(g, m.wood, .679, .145 + j * .295, 10.876, .414, .035, 2.323);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
      const shoe = group(g, .675, .181 + j * .295, 9.937 + i * .372 + s * .062, turn);
      add(shoe, m.sole, m.paper);
      add(shoe, m.trainer, (j + i) % 4 ? m.linen : m.navy);
    }
  }
  for (let j = 0; j < 4; j++) {
    const src = props[j % 2 ? 'tennis' : 'padel'];
    if (!src) continue;
    const p = src.clone(), bounds = new THREE.Box3().setFromObject(p);
    const size = bounds.getSize(new THREE.Vector3());
    const longest = Math.max(...size.toArray());
    if (!longest) continue;
    const mount = group(g, .619, 1.672, 9.974 + j * .586, turn);
    const scale = (j % 2 ? .68 : .455) / longest;
    mount.scale.setScalar(scale);
    p.position.sub(bounds.getCenter(new THREE.Vector3()));
    if (size.x === longest) mount.rotation.z = turn;
    if (size.z === longest) mount.rotation.x = turn;
    if (size.x === Math.min(...size.toArray())) mount.rotation.y = turn;
    p.traverse(o => { if (o.isMesh) o.material = o.material.clone(); });
    mount.add(p);
  }
  // Trophy ledge on the lounge side of the opening over reception.
  const shelf = group(g, 7.65, 0, 10.655, -turn);
  box(shelf, m.paint, 1.963, 0, -.115, .116, 2.218, .213);
  box(shelf, m.paint, 0, 2.218, -.115, 4.042, .716, .213);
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
  pot(g, m, 9.682, 12.334, .742);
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
  box(g, m.oak, 12.876, 0, 3.167, 1.347, .754, .386);
  pot(g, m, 13.352, 3.179, .343, .754);
  storage(g, m, 12.289, 6.307, 4, 2.017);
  bench(g, m, 12.173, 6.965, 1.599);
  toilet(g, m, 13.23, 8.122);
  basin(g, m, 10.988, 7.858, turn);
  pot(g, m, 14.29, 3.489, .527);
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
  box(g, m.grid, -18.15, -.244, 9.75, 4.3, .041, 6);
  const p = group(g, 0, -.203, 0);
  for (let i = 0; i < 5; i++) {
    const z = 7.156 + i * .661;
    for (const x of [-17.779, -16.914]) line(p, m.trim, [x, 0, z], [x, .737, z], .023);
    line(p, m.trim, [-17.779, .737, z], [-16.914, .737, z], .023);
    bike(p, m, -17.217, z + .097, [m.navy, m.black, m.clay, m.green, m.paper][i]);
  }
  for (let i = 0; i <= 5; i++) {
    const x = -20.233 + .833 * i;
    box(p, m.paper, x, .004, 11.545, .037, .005, 2.291);
    if (i === 5) continue;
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
  box(p, m.paper, -18.15, .003, 12.69, 4.246, .005, .037);
}

function foosball(g, m, x, z) {
  const f = group(g, x, 0, z);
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
function terrace(g, roof, m) {
  // The porch follows the shallow RDC outline. Only the café projects
  // out to the outer edge on the site plan. Leave the stair completely open.
  box(g, m.deck, 3.75, -.26, 13.88, 6.9, .26, 2.1);
  box(g, m.deck, 11.9, -.26, 14.905, 9.4, .26, 4.15);
  box(g, m.deck, 2.85, -.26, 15.105, 5.1, .1375, .35);
  for (const [y,z] of [[0,14.93],[-.1225,15.28]]) {
    box(g, m.deck, 2.85, y-.035, z, 5.1, .035, .052, .006);
    box(g, m.trim, 2.85, y-.054, z, 5.1, .016, .008);
  }
  box(g, m.trim, 11.9, -.042, 16.994, 9.4, .032, .028);
  rail(g, m, [7.265, 14.972], [7.265, 16.909]);
  rail(g, m, [7.265, 16.909], [16.529, 16.909]);
  rail(g, m, [16.529, 16.909], [16.529, 12.956]);
  // 245 mm between the finished floor and the asphalt.
  const ramp = group(g, 6.3, 0, 14.93);
  const length = Math.hypot(4.9, .245);
  ramp.rotation.x = Math.atan2(.245, 4.9);
  box(ramp, m.deck, 0, -.255, length / 2, 1.8, .255, length);
  for (const x of [-.818, .818]) {
    line(ramp, m.trim, [x, .878, .02], [x, .878, length], .023);
    for (const z of [.02, length / 2, length]) line(ramp, m.trim, [x, 0, z], [x, .878, z], .02);
  }
  for (const x of [.463, 5.11]) box(g, m.stone, x, 0, 14.329, .312, 2.729, .352).userData.building = true;
  box(g, m.trim, 8.9, .002, 13.454, 1.67, .008, .936);
  for (let j = 0; j < 18; j++) box(g, m.black, 8.9, .009, 13.032 + j * .05, 1.635, .004, .036);
  box(g, m.trim, 1.71, .002, 13.367, .983, .009, .748);
  for (let j = 0; j < 14; j++) box(g, m.black, 1.71, .011, 13.03 + j*.05, .953, .004, .034);
  lounge(g, m, 3.121, 13.477, 1.64);
  lounge(g, m, 4.535, 13.582, .746, -.51);
  table(g, m, 3.276, 14.289, .996, .467, .364);
  box(g, m.trim, .94, 0, 13.392, .4, .869, .413, .025);
  box(g, m.black, .94, .686, 13.606, .32, .104, .016);
  // Notice case and intercom between the pier and the reception doors.
  box(roof, m.trim, 5.937, 1.176, 13.032, 1.166, .848, .085, .018);
  box(roof, m.navy, 5.937, 1.227, 13.08, 1.057, .742, .013);
  for (let j = 0; j < 4; j++) {
    box(roof, j === 2 ? m.cushion : m.paper, 5.575 + j * .241, 1.5 - j % 2 * .131, 13.094, .192, .285, .009);
  }
  for (let j = 0; j < 4; j++) {
    const x = 5.575 + j * .241, y = 1.5 - j % 2 * .131;
    box(roof, j === 1 ? m.clay : m.navy, x, y + .192, 13.099, .154, .071, .003);
    for (let i = 0; i < 5; i++) box(roof, m.trim, x, y + .031 * (i + 1), 13.099, .143, .008, .003);
  }
  box(roof, m.glass, 5.937, 1.22, 13.111, 1.076, .75, .008);
  box(roof, m.trim, 6.702, 1.196, 13.013, .166, .299, .042, .008);
  for (const x of [11.07, 13.408, 15.464]) bistro(g, m, x, 15.596, turn);
  pot(g, m, 7.693, 16.408, .858); pot(g, m, 16.023, 13.648, .94);
  // The tiled porch remains under the roof. The freestanding aluminium pergola
  // covers the dining and lounge area and stops short of the trees.
  box(g, m.tile, -.637, -.26, 10.705, 1.87, .26, 4.31);
  box(g, m.tile, -.637, -.26, 13.681, 1.87, .26, 1.642);
  foosball(g, m, -.558, 10.747);
  box(g, m.deck, -3.978, -.26, 10.993, 4.807, .26, 7.006);
  const cover = group(roof);
  for (const x of [-6.19, -1.596]) for (const z of [7.717, 14.249]) {
    box(cover, m.trim, x, 0, z, .094, 2.635, .094, .006);
    box(cover, m.trim, x, 0, z, .181, .018, .181, .008);
    box(cover, m.trim, x, 2.535, z, .108, .086, .108, .005);
    for (const i of [-1,1]) for (const j of [-1,1])
      disc(cover, m.steel, x + i*.067, .018, z + j*.067, .01, .009, .01, 6);
  }
  for (const z of [7.717, 14.249]) box(cover, m.trim, -3.895, 2.614, z, 4.791, .152, .112);
  for (const x of [-6.19, -1.596]) box(cover, m.trim, x, 2.614, 10.983, .112, .152, 6.747);
  for (let j = 0; j < 33; j++) {
    const z = 7.845 + j * .196;
    box(cover, m.steel, -3.895, 2.659, z, 4.52, .026, .113).rotation.x = -.33;
  }
  table(g, m, -3.668, 12.137, 2.111, 1.01, .737, m.trim);
  for (let j = -1; j <= 1; j++) for (const i of [-1, 1]) chair(g, m, -3.668 + j * .642, 12.137 + i * .812, i > 0 ? PI : 0, true);
  lounge(g, m, -4.254, 8.334, 2.418);
  lounge(g, m, -5.734, 9.378, .883, turn);
  table(g, m, -4.209, 9.436, 1.27, .574, .373);
  for (const [x, z] of [[-5.795, 13.721], [-2.191, 8.302], [-5.91, 8.33]]) pot(g, m, x, z, .927, 0, true);
  box(g, m.deck, -9.648, -.26, 11.201, 6.508, .26, 6.599);
  for (const x of [-7.574, -9.647, -11.726]) for (const z of [9.48, 12.768]) bistro(g, m, x, z);
  for (const z of [8.461, 13.918]) pot(g, m, -12.382, z, .91, 0, true);
}
function lane(g, heads, m) {
  slab(g, m.slab, [[.291, 6.5], [3.706, 6.5], [4.2, 5.6], [7.6, 3.55], [10.62, 3.55], [10.62, 5.3], [7.58, 5.3], [4.63, 7.06], [5, 8.54], [.291, 8.54]], 0, .201);
  box(g, m.slab, -.687, -.26, 7.261, 1.961, .26, 2.557);
  const incline = group(g, -1.667, 0, 6.69);
  incline.rotation.z = .059;
  box(incline, m.slab, -2.19, -.08, 0, 4.38, .08, 1.402);
  for (const x of [1.44, 3.861, 7.302]) {
    const z = x > 5 ? 5.034 : 8.224;
    box(heads, m.trim, x, 1.979, z, 1.074, .601, .379);
    for (let j = 0; j < 7; j++)box(heads, m.steel, x, 2.016 + j * .079, z - .205, 1.011, .028, .108).rotation.x = .366;
    line(heads, m.trim, [x + .43, 2.004, z], [x + .43, .059, z], .019);
  }
  for (const [x, z] of [[1, 5.996], [3.54, 6.052], [7.632, 3.041]]) pot(g, m, x, z, .74, -.213);
  box(g, m.gravel, 17.991, -.245, 6.237, 2.64, .052, 12.286);
  box(g, m.gravel, 16.364, -.245, 4.222, .657, .052, 8.46);
  box(g, m.deck, 17.271, -.193, 10.467, .936, 1.281, 2.172);
  box(g, m.trim, 17.271, 1.087, 10.467, .964, .047, 2.201);
  box(g, m.trim, 17.742, -.157, 10.467, .021, 1.232, .021);
  for (const z of [1.346, 2.169, 8.103]) pot(g, m, 16.685, z, .897, -.193);
  // Green delivery-yard net above the stone plinth.
  box(g, m.stone, 19.308, -.193, 6.237, .23, .46, 12.3);
  for (let j = 0; j < 7; j++)box(g, m.trim, 19.308, .267, .108 + j * 2.043, .042, 1.46, .041);
  const mesh = shell(0x426650, { transparent: true, opacity: .63, depthWrite: false });
  box(g, mesh, 19.308, .27, 6.237, .015, 1.425, 12.3);
}
function kiosk(g, m, ground) {
  const s = group(g, -32, ground, 42.25, -turn);
  box(s, m.slab, 0, -.088, .683, 8.4, .105, 5.839);
  box(s, m.wood, 0, 0, -1.139, 6, 2.704, .146);
  for (const i of [-1, 1]) {
    box(s, m.wood, i * 2.928, 0, 0, .144, 2.704, 2.398);
    for (let j = 0; j < 19; j++)box(s, m.oak, i * 3.011, .023, -1.14 + j * .126, .032, 2.652, .118);
    const x = i * 1.34;
    box(s, m.oak, x, 0, 1.104, 2.412, 1.061, .166);
    box(s, m.oak, x, 2.315, 1.104, 2.412, .384, .166);
    box(s, m.steel, x, 1.018, 1.243, 2.463, .076, .58);
    box(s, m.trim, x, 2.289, 1.672, 2.429, .054, 1.112).rotation.x = .156;
    for (const t of [-1, 1]) line(s, m.trim, [x + t * 1.119, 1.708, 1.134], [x + t * 1.119, 2.22, 2.137], .02);
    for (const t of [-1, 0, 1]) {
      const u = x + t * .677;
      disc(s, m.wood, u, .737, 1.87, .185, .063);
      for (const q of [-1, 1]) for (const k of [-1, 1]) line(s, m.trim, [u + q * .164, 0, 1.87 + k * .164], [u + q * .11, .739, 1.87 + k * .11], .018);
    }
    box(s, m.locker, x, 0, -.771, 2.562, .899, .558);
    box(s, m.steel, x, .899, -.771, 2.599, .044, .615);
  }
  for (const x of [-2.766, 0, 2.766]) box(s, m.wood, x, 0, 1.107, x === 0 ? .277 : .468, 2.709, .171);
  for (let j = 0; j < 49; j++) box(s, m.oak, -2.94 + j * .1225, 0, 1.198, .115, 1.012, .02);
  box(s, m.trim, 0, 2.697, 0, 6.116, .105, 2.524);
}

// Two intersecting canal-tile roofs. Keep the lower eaves over the existing porch.
function roofs(g, up, m) {
  const upNormal = new THREE.Vector3(0, 1, 0);
  function tiles(parent, depth, length, height) {
    const count = Math.ceil(depth / .234);
    const segments = Array.from({ length: count }, (_, i) => {
      const x = (i + .5) * depth / count - depth / 2;
      return [new THREE.Vector3(x, height, -length / 2), new THREE.Vector3(x, height, length / 2), upNormal];
    });
    parent.add(channels(segments, m.canal, { r: .064 }));
  }
  // Project the cut tile ends beyond the fascia. A short, tapered
  // half-barrel gives the verge a visible lip and a hollow underside.
  function eaves(parent, width, z, y) {
    const count = Math.ceil(width / .234);
    const lip = new THREE.CylinderGeometry(.071, .064, .178, 9, 1, true, turn, PI);
    lip.rotateX(turn);
    for (let i = 0; i < count; i++) {
      const x = (i + .5) * width / count - width / 2;
      add(parent, lip, m.clay, x, y, z - .024);
    }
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
    const cap = new THREE.CylinderGeometry(.134, .111, step + .035, 12, 1, true, turn, PI);
    cap.rotateX(turn);
    for (let i = 0; i < count; i++) add(parent, cap, m.clay, cx, eave + rise + .018, z0 + (i + .5) * step);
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
  // Lean-to roof over the salon and front porch.
  const r = group(g, 1.734, 3.081, 11.403);
  r.rotation.x = .134;
  box(r, m.roof, 0, 0, 0, 6.831, .134, 6.55);
  box(r, m.wood, 0, -.032, 0, 6.831, .036, 6.55);
  tiles(r, 6.831, 6.55, .131);
  eaves(r, 6.831, 3.275, .131);
  box(r, m.oak, 0, -.163, 3.209, 6.821, .17, .114);
  for (const x of [-.944, 1.632, 2.884]) {
    box(r, m.trim, x, -.112, 3.275, .16, .114, .071);
    box(r, m.porcelain, x, -.098, 3.313, .131, .079, .011);
  }
  for (let j = 0; j < 10; j++)box(r, m.wood, -3.155 + j * .701, -.147, 0, .085, .127, 6.59);
  // Close the tapering gap between the level lintels and the sloping timber soffit.
  box(g, m.concrete, 2.654, 2.936, 8.54, 4.999, .498, .292);
  const end = new THREE.Shape();
  end.moveTo(8.4, 2.934);
  end.lineTo(12.74, 2.934);
  end.lineTo(8.4, 3.49);
  const returnWall = new THREE.ExtrudeGeometry(end, { depth: .277, bevelEnabled: false });
  returnWall.rotateY(-turn);
  add(g, mapUV(returnWall, 0, 0, 0), m.concrete, .437);
  box(g, m.stone, 4.55, 2.933, 8.879, 1.104, .353, .49);
  box(g, m.stone, 4.278, 2.813, 7.221, .765, 2.345, .835);
  box(g, m.concrete, 4.278, 5.161, 7.221, .916, .125, .99);
  label(up, 10.593, 2.12, 12.995, 3.85, 1.03, null);
  label(up, 10.593, 1.342, 12.995, 3.64, .261, 'TC BANDOL TENNIS PADEL');
  // The entry photo shows a narrow canopy and exposed grey rainwater pipes.
  const awning = group(g, 13.73, 2.657, 12.985);
  awning.rotation.x = .16;
  box(awning, m.linen, 0, -.031, .57, 3.986, .051, 1.14);
  box(awning, m.trim, 0, -.057, 1.113, 4.016, .042, .055);
  box(awning, m.trim, 0, -.02, .039, 4.034, .127, .1, .02);
  for (const x of [-1.89, 1.89]) {
    box(awning, m.steel, x, -.371, -.048, .078, .347, .064);
    disc(awning, m.trim, x, -.079, 1.042, .041, .051);
    line(awning, m.steel, [x, -.331, -.053], [x, -.055, 1.09], .019);
  }
  for (let i = 0; i < 24; i++) {
    const x = -1.913 + i * .1663;
    box(awning, m.linen, x, -.125, 1.141, .1663, .111, .02);
    disc(awning, m.linen, x, -.113, 1.136, .083, .021, .083, 12).rotation.x = turn;
  }
  for (const x of [5.512, 15.964]) {
    line(g, m.trim, [x, 0, 13.033], [x, 2.959, 13.033], .041);
    line(up, m.trim, [x, -.141, 13.033], [x, 2.918, 13.033], .041);
    for (const y of [.37, 2.45]) {
      disc(g, m.steel, x, y, 13.033, .048, .043);
      disc(up, m.steel, x, y, 13.033, .048, .043);
    }
  }
}

function upperDeck(g, m) {
  const pts = FLOORS.r1.rooms.find(r => r.id === 'terrasse').poly;
  slab(g, m.concrete, pts, -.052, .155);
  slab(g, m.deck, pts, 0, .051);
  for (let i = 0; i < 3; i++)rail(g, m, pts[i], pts[i + 1]);
  bistro(g, m, 8.877, 5.543, turn);
  bistro(g, m, 6.075, 6.841);
  pot(g, m, 5.31, 7.938, .936);
  pot(g, m, 9.866, 7.793, .946);
  bistro(g, m, 6.122, 10.736);
  pot(g, m, 5.591, 12.352, .592);
  box(g, m.concrete, 5.215, 0, 10.668, .176, .892, 4.275);
  box(g, m.paint, 5.215, .892, 10.668, .292, .082, 4.275);
  for (let j = 0; j < 13; j++)box(g, m.trim, 10.703, 0, .116 + j * .15, .024, .981, .026);
  box(g, m.trim, 10.703, .981, 1.023, .065, .055, 1.963);
  box(g, m.trim, 10.703, .164, 1.023, .054, .044, 1.963);
}

export function buildProject(props, groundAt, gate) {
  const root = new THREE.Group(), m = palette();
  root.name = 'Projet · TC Bandol';
  const plan = group(root, PLAN_ORIGIN.x, FINISH, PLAN_ORIGIN.z, turn);
  const roofsGroup = group(plan), interior = group(plan), upper = group(plan, 0, STOREY);
  const upRoof = group(upper), upperInterior = group(upper);
  const footprint = RDC_FOOT;
  slab(plan, m.concrete, footprint, -.039, .215);
  slab(plan, m.tile, footprint, 0, .039);
  // Split the upstairs slab around the existing stair. The landing is continuous.
  const hole = [[14.9, 3.812], [14.9, 7.42], [15.895, 7.42], [15.895, 3.812]];
  const shape = new THREE.Shape(R1_FOOT.map(([x, z]) => new THREE.Vector2(x, -z)));
  shape.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))));
  const floor = new THREE.ExtrudeGeometry(shape, { depth: .161, bevelEnabled: false });
  floor.rotateX(-turn);
  add(upper, mapUV(floor, 0, -.161, 0), m.vinyl, 0, -.161, 0);
  for (const room of FLOORS.r1.rooms) {
    if (room.id === 'balcon1' || room.id === 'balcon2') slab(upper, m.deck, room.poly, .004, .012);
    if (room.id === 'perso') slab(upper, m.tile, room.poly, .004, .012);
  }
  walls(plan, roofsGroup, m, 'rdc');
  walls(upper, upRoof, m, 'r1');
  roofs(roofsGroup, upRoof, m);
  salon(interior, m, props);
  changing(interior, m);
  kitchen(interior, m);
  upstairs(upperInterior, m);
  upperDeck(upper, m);
  // Maquette includes the upper balcony but excludes plants and site work.
  function markBuilding(o) {
    if (o.userData.planting) return;
    if (o.isMesh) o.userData.building = true;
    o.children.forEach(markBuilding);
  }
  markBuilding(plan);
  // Cover the photographic footprint of the old terrace and forecourt.
  slab(plan, m.asphalt, [[16.6, 12.86], [17.1, 20.7], [1, 21.56], [-8, 19.4], [-20.39, 16.91], [-20.39, 11.13], [-12.77, 12.8], [.3, 12.8]], -.245, .045);
  const gardenCrown = group(root);
  landscape(root, groundAt, m, box, line, disc, add, gardenCrown, gate);
  // The ivy uses site coordinates. Keep its world transform when lifting
  // the upper portion of the façade for the ground-floor plan.
  roofsGroup.attach(gardenCrown);
  terrace(plan, roofsGroup, m);
  lane(plan, roofsGroup, m);
  parking(plan, m, props);
  kiosk(plan, m, groundAt(35.42, 40) - FINISH);
  return { root, roofs: roofsGroup, interior, upper, upRoof, upperInterior, glass: m.glass };
}
