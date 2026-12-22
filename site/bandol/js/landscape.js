// Club-local metres, east / south. The court slabs, ramps and the delivery yard
// stay on survey grade. The banks below interpolate back to the wider survey.
import { bed, soften } from './edges.js';
import * as THREE from 'three';
import { ACCESS, walkGrade } from './config.js';
import { leafMaterial, shrub } from './nature.js';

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

// The hedges and cypresses: leafy branch ends around a small dark heart, a few shapes turned
// and scaled for every plant (see shrub in nature.js).
function hedges(root, masses, material) {
  const shapes = [shrub(104, { size: .66 }), shrub(104, { size: .66 }), shrub(104, { size: .66 }), shrub(330, { size: .72, tall: true })];
  const at = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), rand = random(7889);
  shapes.forEach((geo, k) => {
    const list = masses.filter((b, i) => (b.tall ? 3 : i % 3) === k);
    const mesh = new THREE.InstancedMesh(geo, material, list.length);
    list.forEach(({ x, z, r, h, base, green, tall }, i) => {
      q.setFromAxisAngle(up, rand() * 6.283);
      const w = r * (tall ? 1 : 1.02);
      mesh.setMatrixAt(i, at.compose(new THREE.Vector3(x, base - .08, z), q, new THREE.Vector3(w, tall ? h / 6 : h * .92, w)));
      mesh.setColorAt(i, green.clone().multiplyScalar(1.55 + .5 * rand()));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.planting = true;
    root.add(mesh);
  });
}

// The climbing plant beside the reception awning in the entrance photo.
function ivy(roof, material, add) {
  const rand = random(7889), xyz = [], nor = [], uv = [], rgb = [], idx = [], c = new THREE.Color(0x4f5d38);
  for (let n = 0; n < 322; n++) {
    const t = rand(), k = xyz.length / 3;
    const x = 6.14 + rand() * .3, y = .7 + t * 3.1, z = 2.2 + (rand() - .5) * (.6 + .72 * t) + .084 * sin(t * 18);
    const a = rand() * 1.7 - .85, tilt = rand() * .71, size = .17 + .12 * rand(), shade = .8 + .85 * rand() + .4 * t;
    const u = cos(a), v = sin(a), h = sin(tilt), w = cos(tilt);
    for (const [i, j] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) {
      xyz.push(x + (u * j * h - v * i) * size, y + w * j * size, z + (v * j * h + u * i) * size);
      nor.push(u * .73, .66 + .22 * j, v * .73); uv.push(.5 + i * .44, .5 + j * .44);
      const f = shade * (1 + j * .21); rgb.push(c.r * f, c.g * f, c.b * f);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, n] of [['position', xyz, 3], ['normal', nor, 3], ['color', rgb, 3], ['uv', uv, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
  g.setIndex(idx);
  add(roof, g, material);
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
    const z = 31.5 + rand() * 3.2, r = .85 + rand(), h = 1 + rand();
    if (x > .4) continue; // the boules court takes this bed
    bush(x, z, r, h);
  }
  for (let i = 0; i < 19; i++) {
    bush(-13.5 - 1.6 * rand(), -14 + i * 1.44, 1.38 + rand() * .89, 1.32 + rand() * 1.91);
  }
  const leaves = leafMaterial();
  hedges(root, masses, leaves);
  ivy(roof, leaves, add);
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
  add(root, bed([[-4.4, -2.33], [-1.125, -2.33], [-1.125, 9.63], [-4.4, 9.63]], { top: .035, ground, reach: .7 }), soften(m.gravel)).castShadow = false;
  const north = ACCESS.z - ACCESS.half, south = ACCESS.z + ACCESS.half;
  for (const [a,b] of [[-8.3, north], [south, 17.1]]) {
    box(root, m.stone, 15.38, -.09, (a+b)/2, .28, .43, b-a);
    const count = Math.ceil(b-a), span = (b-a)/count;
    for (let j = 0; j < count; j++)
      box(root, m.concrete, 15.38, .34, a + span*(j+.5), .34, .056, span-.008);
  }

  // The ways between the courts are the bare ground of the aerial. Only the
  // wicket keeps a concrete doorstep, warped onto the surveyed court slab.
  for (const [a,b,ya,yb] of [[20.5,gate.x,.0,gate.y]]) {
    const mesh = box(root, m.concrete, (a+b)/2, -.36, ACCESS.z, b-a, .36, 2*ACCESS.half);
    const geo = mesh.geometry, p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const last = p.getX(i) > 0;
      if (last && b === gate.x) p.setX(i, p.getX(i) + gate.skew*p.getZ(i));
      if (p.getY(i) > 0) p.setY(i, p.getY(i) + (last ? yb : ya));
    }
    geo.computeVertexNormals();
  }
}
