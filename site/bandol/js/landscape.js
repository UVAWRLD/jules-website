// Club-local metres, east / south. The court slabs, ramps and the delivery yard
// stay on survey grade. The banks below interpolate back to the wider survey.
import * as THREE from 'three';
import { pbrSet } from './materials.js';

const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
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

function grade(x, z) {
  // Broad wind-shaped banks, with a flatter clearing behind the pine terrace.
  const west = smooth(-x, 4.5, 12), east = smooth(x, 14.85, 17.2) * (1 - smooth(x, 18, 20));
  const south = smooth(z, 28.5, 34), north = smooth(-z, 11.6, 14.3) * (1 - smooth(-z, 14.3, 16));
  const ripple = .14 * sin(.71 * x + z * .3) + .08 * sin(x * 1.35 - z * 1.2);
  const rear = west * smooth(z, -3, 1.4) * (1.12 + .45 * sin(z * .32) + ripple);
  const beds = east * (.53 + .2 * cos(z * .5) + ripple) + north * (.61 + ripple);
  return .006 + rear + beds + south * (.62 + ripple) + smooth(-z, 21, 25) * (.97 + ripple);
}

function turf(root, groundAt, rand) {
  const geo = new THREE.PlaneGeometry(74, 74, 118, 118);
  geo.rotateX(-Math.PI / 2);
  geo.translate(-16, 0, 0);
  const { position: p, uv } = geo.attributes;
  const color = new THREE.Color(), shade = new THREE.Color(0xa09b8d);
  const stone = new THREE.Color(0xaaa79d);
  const rgb = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const edge = Math.min(37 - Math.abs(x + 16), 37 - Math.abs(z));
    const h = grade(x, z) + smooth(-x, 17, 22) * (.56 + .34 * sin(z * .34 + x * .31));
    const road = smooth(-z, 15.8, 16) * (1 - smooth(-z, 21, 21.3));
    const apron = smooth(x, 9.8, 10.6) * (1 - smooth(x, 14.4, 15.3)) * smooth(-z, 8, 9);
    const lane = smooth(-x, 15, 17) * (1 - smooth(-x, 36, 38)) * (1 - smooth(z, 1, 6));
    const paved = Math.max(road, apron, lane);
    const y = groundAt(x, z) + mix(h, .12, paved * smooth(-z, 8.8, 11));
    p.setY(i, y - (1 - smooth(edge, 0, 2)) * 1.45);
    uv.setXY(i, x, z);
    // Colour variation at three scales, including the dry soil beneath the hedge.
    const dry = .43 + .17 * sin(z * .81 + x * .66) + .19 * cos(x * 1.62 - z * .29) + .18 * rand();
    color.setHex(0x637146).lerp(shade, dry).lerp(stone, paved);
    const shadeLine = Math.min(Math.abs(x + 5.25), Math.abs(z + 12.7), Math.abs(x - 17.4));
    color.multiplyScalar((.7 + .3 * smooth(shadeLine, 0, 1.65)) * (.94 + .1 * rand()));
    rgb.setXYZ(i, color.r, color.g, color.b);
  }
  geo.setAttribute('color', rgb);
  geo.computeVertexNormals();
  // Reuse existing aggregate grain for rough soil rather than shipping a new atlas.
  const { map, normalMap } = pbrSet('gravel');
  const mat = new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(.58, .58),
    vertexColors: true, color: new THREE.Color(1.55, 1.57, 1.5), roughness: .96 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = 10;
  root.add(mesh);
}

export function landscape(root, groundAt, m, box, line, disc, add) {
  const rand = random(531), color = new THREE.Color();
  turf(root, groundAt, rand);
  const { blade, geometry } = foliage();
  const ground = (x, z) => grade(x, z) + groundAt(x, z);
  // Irregular evergreen masses with a fringe of individual leaves. Baked shade
  // around the base of each shrub keeps the banks readable in diffuse light.
  const masses = [];
  function bush(x, z, r, h, tall = false) {
    const base = ground(x, z);
    const green = new THREE.Color(tall ? 0x394d34 : rand() > .46 ? 0x607344 : 0x7a8250);
    masses.push({ x, z, r, h, base, green });
    for (let i = 0; i < 42; i++) {
      const a = i * 2.4, t = rand() * .92, d = Math.sqrt(1 - t * t) * r * .81;
      color.copy(green).multiplyScalar(.8 + rand() * .7);
      blade(x + cos(a) * d, base + h * t, z + sin(a) * d, a + rand() - .5,
        r * (.14 + rand() * .19), .09 + rand() * .21, .045, .05, color);
    }
  }
  // Rear boundary, a break for deliveries, and the bank alongside the courts.
  for (let i = 0; i < 36; i++) {
    const z = -11 + i * 1.18 + (rand() - .5) * .62;
    bush((z < -2 ? -8.2 : -5.34) - rand() * .44, z, .9 + rand() * .47, .9 + rand() * 1.08);
    bush(17.34 + sin(i * .64) * .6, z, .82 + rand() * .5, .62 + rand() * .51);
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
  const unit = new THREE.SphereGeometry(1, 11, 7);
  const mass = new THREE.BufferGeometry(), xyz = [], rgb = [], idx = [], uv = [];
  for (const { x, z, h, r, base, green } of masses) {
    const start = xyz.length / 3, p = unit.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const v = p.getY(j), t = .58 * v + .43;
      const uneven = .94 + .155 * sin(11 * p.getX(j) + 7 * p.getZ(j) + 13 * v + x + z * 2.7);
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
  add(root, mass, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .94, map,
    bumpMap: map, bumpScale: .031, color: new THREE.Color(1.36, 1.48, 1.28) }));
  for (let i = 0; i < 265; i++) {
    const x = i % 2 ? 15.52 + rand() * 1.23 : -2.03 - rand() * 2.55;
    const z = i % 2 ? -8.4 + rand() * 36 : 7.7 + rand() * 22;
    const h = .15 + rand() * .37;
    for (let j = 0; j < 12; j++) {
      const a = j * 2.4;
      color.setHex(i % 4 ? 0x869160 : 0xaeb692).multiplyScalar(.66 + rand() * .51);
      blade(x, ground(x, z) - .032, z, a, h * rand(), h * (.45 + rand() * .55), .034, .094, color);
    }
  }
  // Single palm beside the gable in the entrance and delivery-yard photographs.
  const x = 8.41, z = -10.74, crown = 8.43;
  disc(root, m.oak, x, 0, z, .178, crown, .255, 14);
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
  // Low stone retaining wall along the planted bank and gravel margin of the lane.
  box(root, m.stone, -4.55, 0, 6.38, .27, .49, 16.8);
  box(root, m.concrete, -4.55, .49, 6.38, .33, .061, 16.82);
  box(root, m.gravel, -2.76, -.022, 3.65, 3.27, .057, 11.96);
  box(root, m.stone, 15.38, 0, 4.4, .28, .34, 25.4);
  box(root, m.concrete, 15.38, .34, 4.4, .34, .056, 25.43);
}
