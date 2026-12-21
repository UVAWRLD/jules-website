// Club-local metres, east / south. The court slabs, ramps and the delivery yard
// stay on survey grade. The banks below interpolate back to the wider survey.
import * as THREE from 'three';
import { ACCESS, walkGrade } from './config.js';

const sin = Math.sin, cos = Math.cos;
function random(seed) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

// One indexed batch of folded leaf blades. Shaded roots, sunlit tips.
function foliage() {
  const pos = [], rgb = [], idx = [];
  function blade(x, y, z, a, length, rise, width, bend, color) {
    const u = cos(a), v = sin(a), k = pos.length / 3;
    const vertex = (d, w, h, light) => {
      pos.push(x + u * d - v * w, y + h, z + v * d + u * w);
      rgb.push(color.r * light, color.g * light, color.b * light);
    };
    vertex(0, 0, 0, .42);
    vertex(length * .48, -width, rise * .48 + bend, .83);
    vertex(length * .48, width, rise * .48 + bend, 1);
    vertex(length, 0, rise, 1.21);
    idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  function geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  return { blade, geometry };
}

// The two low planters at the front of the side terrace carry a cycad
// rosette. Pair narrow leaflets along each arched frond.
export function cycad() {
  const { blade, geometry } = foliage(), rand = random(3672);
  const colour = new THREE.Color();
  for (let i = 0; i < 19; ++i) {
    const theta = i * 2.4;
    const length = .24 + i * .019, height = .64 - i * .038;
    for (let j = 0; j < 16; ++j) {
      const t = j / 16, x = length * t, y = height * t + .94 * t * (1 - t);
      colour.setHex(i < 6 ? 0x8caa44 : 0x57772b).multiplyScalar(.63 + .34 * rand() + t * .33);
      blade(x * cos(theta), y, x * sin(theta), theta, length / 16, (height + .94 * (.93 - 2 * t)) / 16, .01, 0, colour);
      if (j < 2) continue;
      for (const sign of [-1, 1]) {
        blade(x * cos(theta), y, x * sin(theta), theta + sign * (.99 - .33 * t),
          .067 + .14 * sin(t * 3.1), .086 - .144 * t, .019, .026, colour);
      }
    }
  }
  return geometry();
}

export function oliveSpray() {
  const { blade, geometry } = foliage(), rand = random(274);
  const col = new THREE.Color();
  for (let j = 0; j < 76; j++) {
    const a = j * 2.4, d = .125 * Math.sqrt(rand());
    col.setHex(j % 3 ? 0x66764a : 0x95a37d).multiplyScalar(.63 + rand() * .52);
    blade(d * cos(a), rand() * .28 - .11, d * sin(a), a + rand() - .5,
      .055 + .085 * rand(), .15 * rand() - .04, .021, .021, col);
  }
  return geometry();
}

// Small leafy branch clusters along the outside of the hedge. The centre
// stays opaque, only the irregular silhouette needs alpha-tested geometry.
function hedgeSprays(root, roof, masses, add) {
  const rand = random(7889);
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 256;
  const ctx = sheet.getContext('2d');
  for (let j = 0; j < 14; j++) {
    const a = j * 2.4, length = 46 + 73 * rand();
    ctx.strokeStyle = '#938866';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(128 + length * cos(a), 128 + length * sin(a));
    ctx.stroke();
    for (let i = 0; i < 22; i++) {
      const t = i / 22, side = i % 2 ? -1 : 1, b = a + side * (.39 + rand());
      const u = 128 + length * t * cos(a), v = 128 + length * t * sin(a);
      ctx.fillStyle = ['#c6cbb5', '#84896d', '#a8b186', '#e3e2bc'][Math.floor(rand() * 4)];
      ctx.beginPath();
      ctx.ellipse(u + 8 * cos(b), v + 8 * sin(b), 11 + rand() * 5, 4 + rand() * 3, b, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  const xyz = [], nor = [], uv = [], rgb = [], idx = [];
  const card = (x, y, z, a, tilt, size, color, shade) => {
    const k = xyz.length / 3, u = cos(a), v = sin(a), h = sin(tilt), w = cos(tilt);
    for (const [i, j] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) {
      xyz.push(x + (u * j * h - v * i) * size, y + w * j * size, z + (v * j * h + u * i) * size);
      nor.push(u * .73, .66 + .22 * j, v * .73);
      uv.push((i + 1) / 2, (j + 1) / 2);
      const f = shade * (1 + j * .21);
      rgb.push(color.r * f, color.g * f, color.b * f);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  for (const { x, z, r, h, base, green, tall } of masses) {
    const count = tall ? 128 : 51;
    for (let k = 0; k < count; k++) {
      const t = (.5 + k) / count, a = k * 2.4 + .8 * rand();
      const d = r * (.86 + rand() * .22) * Math.sqrt(1 - ((t - .43) / .58) ** 2) * (tall ? 1.05 - .51 * t : 1);
      card(x + d * cos(a), base + t * h, z + d * sin(a), a, .13 + .78 * rand(),
        (.22 + rand() * .18) * Math.min(1.53, r), green, (.9 + rand() * .72) * (.75 + t));
    }
  }
  function batch() {
    const g = new THREE.BufferGeometry();
    for (const [name, data, n] of [['position', xyz, 3], ['normal', nor, 3], ['color', rgb, 3], ['uv', uv, 2]]) {
      g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
      data.length = 0;
    }
    g.setIndex(idx);
    idx.length = 0;
    return g;
  }
  const hedgeMesh = batch();
  // The climbing plant beside the reception awning in the entrance photo.
  const ivy = new THREE.Color(0x567031);
  for (let k = 0; k < 322; k++) {
    const t = rand();
    card(6.2 + rand() * .28, .32 + t * 3.02, -3.23 + (rand() - .5) * (.38 + .84 * t) + .084 * sin(t * 18),
      rand() * 1.7 - .85, rand() * .71, .17 + .12 * rand(), ivy, .63 + 1.16 * rand() + .47 * t);
  }
  const ivyMesh = batch();
  const brush = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: .9, alphaTest: .43,
    side: THREE.DoubleSide, alphaToCoverage: true });
  brush.userData.clay = { color: [.515, .556, .463], amt: .96 };
  // Back faces light like their branch, avoiding black cut-out silhouettes.
  brush.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection; nonPerturbedNormal = normal;');
  };
  add(root, hedgeMesh, brush).castShadow = false;
  add(roof, ivyMesh, brush);
}

export function landscape(root, groundAt, m, box, line, disc, add, roof, gate = { x: 21.3, y: .06, skew: -.042 }) {
  const rand = random(531), color = new THREE.Color();
  const { blade, geometry } = foliage();
  const ground = groundAt;
  // Irregular evergreen masses with a fringe of individual leaves. Baked shade
  // around the base of each shrub keeps the banks readable in diffuse light.
  const masses = [];
  function bush(x, z, r, h, tall = false) {
    const base = ground(x, z);
    const green = new THREE.Color(tall ? 0x394d34 : rand() > .46 ? 0x607344 : 0x7a8250);
    masses.push({ x, z, r, h, base, green, tall });
  }
  // Rear boundary, a break for deliveries, and the bank alongside the courts.
  for (let i = 0; i < 36; i++) {
    const z = -11 + i * 1.18 + (rand() - .5) * .62;
    bush((z < -2 ? -8.2 : -5.34) - rand() * .44, z, .9 + rand() * .47, .9 + rand() * 1.08);
    const r = .82 + rand() * .5, h = .62 + rand() * .51;
    if (Math.abs(z - ACCESS.z) > ACCESS.half + r + .2 && Math.abs(z - 27.2) > 2 + r)
      bush(17.08 + sin(i * .64) * .26, z, r, h);
  }
  for (let i = 0; i < 22; i++) {
    const x = -16 + i * 1.17;
    bush(x, -13.08 - rand(), 1.06 + rand() * .36, .85 + rand() * 1.01);
  }
  for (const [x, z] of [[-11, 8], [-13, 6], [-9.6, 4.8], [-10, -10], [-7, -14], [-5.4, -14.3], [16, -12]]) {
    bush(x, z, .71 + rand() * .36, 4.72 + rand() * 2.2, true);
  }
  for (let i = 0; i < 30; i++) {
    const x = -15 + rand() * 29;
    bush(x, 31.5 + rand() * 3.2, .85 + rand(), 1 + rand());
  }
  for (let i = 0; i < 19; i++) {
    bush(-13.5 - 1.6 * rand(), -14 + i * 1.44, 1.38 + rand() * .89, 1.32 + rand() * 1.91);
  }
  hedgeSprays(root, roof, masses, add);
  const unit = new THREE.SphereGeometry(1, 11, 7);
  const mass = new THREE.BufferGeometry(), xyz = [], rgb = [], idx = [], uv = [];
  for (const { x, z, h, r, base, green, tall } of masses) {
    const start = xyz.length / 3, p = unit.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const v = p.getY(j), t = .58 * v + .43;
      const uneven = (.91 + .157 * sin(11 * p.getX(j) + 7 * p.getZ(j) + 13 * v + x + z * 2.7)) * (tall ? 1.05 - .51 * t : 1);
      xyz.push(x + r * uneven * p.getX(j), base + h * t, z + r * uneven * p.getZ(j));
      uv.push(unit.attributes.uv.getX(j) * r * 6, unit.attributes.uv.getY(j) * h * 1.8);
      color.copy(green).multiplyScalar((.39 + .74 * t) * (.71 + rand() * .42));
      rgb.push(color.r, color.g, color.b);
    }
    for (const j of unit.index.array) idx.push(j + start);
  }
  unit.dispose();
  mass.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  mass.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  mass.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  mass.setIndex(idx);
  mass.computeVertexNormals();
  // Small leaves mottled by sky light. Share one repeat between all the hedges.
  const leaf = document.createElement('canvas');
  leaf.width = leaf.height = 256;
  const ctx = leaf.getContext('2d');
  ctx.fillStyle = '#686858';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4600; i++) {
    const tone = 75 + Math.floor(rand() * 178);
    ctx.fillStyle = 'rgb(' + tone + ',' + tone + ',' + tone + ')';
    ctx.beginPath();
    ctx.ellipse(rand() * 256, rand() * 256, 2 + rand() * 4, 1 + rand() * 2, rand() * Math.PI, 0, 2 * Math.PI);
    ctx.fill();
  }
  const map = new THREE.CanvasTexture(leaf);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const hedge = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .94, map,
    bumpMap: map, bumpScale: .031, color: new THREE.Color(1.36, 1.48, 1.28) });
  hedge.userData.clay = { color: [.437, .465, .393], amt: .96 };
  add(root, mass, hedge);
  for (let i = 0; i < 265; i++) {
    const x = i % 2 ? 15.52 + rand() * 1.23 : -2.03 - rand() * 2.55;
    const z = i % 2 ? -8.4 + rand() * 36 : 7.7 + rand() * 22;
    if (x > 15 && (Math.abs(z - ACCESS.z) < ACCESS.half + .55 || Math.abs(z - 27.2) < 2.35)) continue;
    const h = .15 + rand() * .37;
    for (let j = 0; j < 12; j++) {
      const a = j * 2.4;
      color.setHex(i % 4 ? 0x869160 : 0xaeb692).multiplyScalar(.66 + rand() * .51);
      blade(x, ground(x, z) - .032, z, a, h * rand(), h * (.45 + rand() * .55), .034, .094, color);
    }
  }
  // Single palm beside the gable in the entrance and delivery-yard photographs.
  const x = 8.41, z = -10.74, crown = 8.43;
  disc(root, m.oak, x, -.073, z, .155, crown + .073, .188, 14);
  for (let i = 0; i < 32; i++) {
    const r = .19 - i * .001;
    disc(root, m.wood, x, i * .253, z, r, .023, r + .015, 10);
  }
  for (let j = 0; j < 27; j++) {
    const a = j * 2.4, len = 1.12 + 1.13 * sin(j / 11), slope = 1.92 - j * .13;
    const pt = t => [x + cos(a) * len * t, crown + slope * t + 3.1 * t * (1 - t), z + sin(a) * len * t];
    for (let k = 0; k < 6; k++) line(root, m.leaf, pt(k / 6), pt((k + 1) / 6), .03 - k * .0035);
    for (let j = 3; j <= 21; j++) for (const side of [-1, 1]) {
      const t = j / 21, span = .15 + .55 * sin(t * 3);
      color.setHex(rand() > .44 ? 0x748043 : 0x566638);
      blade(...pt(t), a + side * (1.26 - .81 * t), span, -.16 - .51 * t + .09 * rand(), .052, .124, color);
    }
  }
  add(root, geometry(), m.foliage);
  // Kerbs at the approach. Follow the surveyed grade, leaving the dropped
  // crossing and ramp clear. Shadow gaps keep the coping legible at eye level.
  for (let i = -26; i < 20; i++) {
    if ((i >= 9 && i <= 13) || (i >= -13 && i <= -11)) continue;
    const x = i + .5, dx = Math.min(0, x - 13), z = -16.09 - .006 * dx * dx;
    const k = box(root, m.concrete, x, ground(x, z) - .167, z, Math.hypot(1, .012 * dx) - .014, .29, .186);
    k.rotation.y = Math.atan(.012 * dx);
    k.rotation.z = Math.atan(ground(x + .5, z - .006 * dx) - ground(x - .5, z + .006 * dx));
  }
  // Low stone retaining wall along the planted bank and gravel margin of the lane.
  box(root, m.stone, -4.55, -.09, 6.38, .27, .58, 16.8);
  box(root, m.concrete, -4.55, .49, 6.38, .33, .061, 16.82);
  box(root, m.gravel, -2.76, -.022, 3.65, 3.27, .057, 11.96);
  const north = ACCESS.z - ACCESS.half, south = ACCESS.z + ACCESS.half;
  for (const [a,b] of [[-8.3, north], [south, 17.1]]) {
    box(root, m.stone, 15.38, -.09, (a+b)/2, .28, .43, b-a);
    const count = Math.ceil(b-a), span = (b-a)/count;
    for (let j = 0; j < count; j++)
      box(root, m.concrete, 15.38, .34, a + span*(j+.5), .34, .056, span-.008);
  }

  // The broad cross path in the club aerial runs around the south end
  // of both tennis courts, with a second connection under the pines.
  box(root, m.path, 11.5, -.17, 20.2, 3, .198, 10.4);
  for (const [a,b] of [[10,20.5],[20.5,60]]) {
    const y = walkGrade((a+b)/2), angle = Math.atan2(walkGrade(b)-walkGrade(a), b-a);
    const length = (b-a)/Math.cos(angle);
    const paving = box(root, m.path, (a+b)/2, y-.21, 27.2, length, .21, 3.6);
    paving.rotation.z = angle;
    for (const z of [25.34,29.06]) {
      if (a === 10 && z < 27) continue;
      box(root, m.concrete, (a+b)/2, y-.21, z, length, .255, .12).rotation.z = angle;
    }
  }
  // Walk beside the fence and a splayed crossing from the forecourt.
  // Warp the last edge onto the surveyed court slab, including its yaw.
  for (const [a,b] of [[-9,north],[south,25.4]]) {
    box(root, m.path, 19.66, -.26, (a+b)/2, 1.68, .288, b-a);
    for (const x of [18.77,20.55])
      box(root, m.concrete, x, -.26, (a+b)/2, .1, .296, b-a);
  }
  for (const [a,b,ya,yb] of [[14.08,18.82,.016,.028], [18.82,20.5,.028,.028], [20.5,gate.x,.028,gate.y]]) {
    const mesh = box(root, m.path, (a+b)/2, -.36, ACCESS.z, b-a, .36, 2*ACCESS.half);
    const geo = mesh.geometry, p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const last = p.getX(i) > 0;
      if (last && b === gate.x) p.setX(i, p.getX(i) + gate.skew*p.getZ(i));
      if (p.getY(i) > 0) p.setY(i, p.getY(i) + (last ? yb : ya));
    }
    geo.computeVertexNormals();
  }
}
