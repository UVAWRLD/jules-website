// The parked cars: clay models in one colour, like the houses, but properly shaped. One skin lofted
// along the length, with wheel arches, recessed windows, door seams, lamps, mirrors and real wheels.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;

// Smooth curve through [x, value] keys (monotone cubic: never overshoots).
function curve(keys) {
  const n = keys.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return (x) => {
    if (x <= keys[0][0]) return keys[0][1];
    if (x >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (x > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], t = (x - keys[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * keys[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * keys[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

const R = .325; // wheel radius
// top: outline of bonnet, windscreen, roof, tail. belt: the line under the windows. x forward.
const SPECS = [
  { L: 1.99, W: .87, axles: [-1.22, 1.24], sill: .2, bumper: .3, // small hatchback
    top: [[-1.99, .82], [-1.95, .98], [-1.84, 1.17], [-1.66, 1.38], [-1.42, 1.46], [-.7, 1.51], [-.1, 1.5], [.28, 1.42], [.62, 1.21], [.98, .98], [1.2, .93], [1.6, .84], [1.86, .72], [1.99, .58]],
    belt: [[-1.99, .8], [-1.86, .95], [-1.4, .97], [0, .93], [.98, .89], [1.4, .84], [1.8, .7], [1.99, .55]],
    glass: [[-1.36, -.86], [-.8, -.02], [.04, .72]], doors: [-.83, .01, .86], screen: [.3, .95], rear: [-1.9, -1.6] },
  { L: 2.2, W: .92, axles: [-1.34, 1.36], sill: .27, bumper: .38, // SUV, estate
    top: [[-2.2, .94], [-2.16, 1.1], [-2.04, 1.3], [-1.86, 1.53], [-1.6, 1.62], [-.8, 1.67], [-.1, 1.65], [.34, 1.55], [.7, 1.33], [1.08, 1.1], [1.32, 1.05], [1.8, .97], [2.06, .84], [2.2, .68]],
    belt: [[-2.2, .92], [-2.06, 1.07], [-1.5, 1.09], [0, 1.05], [1.08, 1.01], [1.6, .96], [2, .82], [2.2, .65]],
    glass: [[-1.82, -1.12], [-1.0, -.12], [-.04, .8]], doors: [-1.06, -.08, .92], screen: [.36, 1.05], rear: [-2.1, -1.8] },
  { L: 2.25, W: .9, axles: [-1.32, 1.4], sill: .2, bumper: .3, // saloon
    top: [[-2.25, .8], [-2.2, .93], [-1.95, 1], [-1.66, 1.03], [-1.36, 1.16], [-1, 1.36], [-.66, 1.43], [-.15, 1.44], [.26, 1.37], [.62, 1.17], [1, .96], [1.25, .91], [1.75, .82], [2.1, .69], [2.25, .55]],
    belt: [[-2.25, .78], [-2.14, .91], [-1.6, .95], [0, .92], [1, .87], [1.5, .82], [2, .68], [2.25, .52]],
    glass: [[-1.26, -.86], [-.79, .01], [.08, .78]], doors: [-.82, .05, .9], screen: [.28, .97], rear: [-1.6, -1.02] },
];

function skin(c) {
  const top = curve(c.top), belt = curve(c.belt), L = c.L;
  // Plan shape: full width along the cabin, corners drawn in like a real bumper.
  const plan = (x) => c.W * (1 - .035 * smoothstep(Math.abs(x), .4, L)) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / (L + .012), 13)), 1 / 2.6);
  // Stations: even, then tight pairs wherever something steps (glass, seams, arches, lamps, ends).
  const xs = new Set(), put = (x) => { if (Math.abs(x) <= L) xs.add(+x.toFixed(4)); };
  for (let i = 0; i <= 26; i++) put(-L + 2 * L * i / 26);
  for (const e of [.004, .014, .035, .07, .12, .19]) { put(L - e); put(e - L); }
  const step = .011;
  for (const [a, b] of c.glass) for (const x of [a, b]) { put(x - step); put(x + step); }
  for (const x of c.doors) for (const d of [-.013, -.005, .005, .013]) put(x + d);
  for (const x of [...c.screen, ...c.rear]) { put(x - step); put(x + step); }
  const arch = R + .062;
  for (const a of c.axles) for (let k = 0; k <= 12; k++) put(a - arch * Math.cos(Math.PI * k / 12));
  for (const a of c.axles) for (const s of [-1, 1]) for (const d of [.006, .03]) put(a + s * (arch + d));
  const xl = [...xs].sort((a, b) => a - b).filter((x, i, all) => !i || x - all[i - 1] > .0075);

  const between = (x, [a, b]) => x > a && x < b;
  const rows = 25, pos = [], col = [], idx = [];
  for (const x of xl) {
    const w = plan(x), b = belt(x), t = Math.max(top(x), b + .012), cabin = smoothstep(t - b, .05, .42);
    const lift = Math.max(smoothstep(x, L - .5, L), smoothstep(-x, L - .5, L));
    const sill = lerp(c.sill, c.bumper - .04, lift * lift);
    let low = sill, well = 0;
    for (const a of c.axles) { const d = Math.abs(x - a); if (d < arch) { low = Math.max(low, R + Math.sqrt(arch * arch - d * d)); well = 1; } }
    low = Math.min(low, b - .1);
    const rise = b - low, y = (k) => low + rise * k;
    const seam = c.doors.some((d) => Math.abs(x - d) < .006) && !well, glass = c.glass.some((g) => between(x, g)) && t - b > .16;
    const front = between(x, c.screen), back = between(x, c.rear);
    const lamp = Math.abs(x) > L - .3 && Math.abs(x) < L - .035;
    const roof = lerp(w * .8, w * .7, cabin); // half width at the roof rail
    const cut = seam ? .012 : 0, dark = seam ? .5 : 1, flare = well ? .012 : 0;
    const P = [];
    const add = (yy, z, tone = 1) => P.push([yy, Math.max(0, z), tone]);
    // under the car, into the arch, then up the side
    add(sill, 0, .4); add(sill, w * .62, .4); add(low, w * .7, .32); add(low, w * .955, .5);
    add(low + .004, w * .985 + flare - cut, .8 * dark); add(low + .035, w * .994 + flare - cut, dark);
    add(y(.3), w * .984 - cut, dark); add(y(.5), w * .99 - cut, dark); add(y(.68), w * 1 - cut, dark);
    const li = lamp ? .014 : 0, lt = lamp ? .84 : 1;
    add(y(.735), w * .999 - cut, dark); add(y(.75), w * .998 - cut - li, lt * dark);
    add(y(.93), w * .972 - cut - li, lt * dark); add(y(.945), w * .968 - cut, dark); add(b, w * .945 - cut * .5, dark);
    // greenhouse: a sill, then the pane set back 16 mm, then the roof rail
    const h = t - b, side = (k) => lerp(w * .925, roof, Math.pow(k, 1.25)), g = glass ? .016 : 0, gt = glass ? .8 : 1;
    add(b + h * .06, side(.06)); add(b + h * .085, side(.085) - g, gt); add(b + h * .45, side(.45) - g, gt * 1.02); add(b + h * .8, side(.8) - g, gt);
    add(b + h * .835, side(.835)); add(b + h * .93, side(.95) - .006);
    // across the top: roof, or windscreen and rear window between their pillars
    const s = front || back, si = s ? .014 : 0, st = s ? .8 : 1;
    add(b + h * .985, roof * .92); add(b + h * .99 - si, roof * .895, st); add(t + .012 * cabin - si, roof * .55, st);
    add(t + .018 * cabin - si, roof * .25, st); add(t + .02 * cabin - si, 0, st);
    for (const side2 of [1, -1]) for (const [yy, z, tone] of P) { pos.push(x, yy, z * side2); col.push(tone, tone, tone); }
  }
  const N = rows;
  const count = pos.length / 3 / xl.length / 2;
  if (count !== N) throw new Error('car section ' + count);
  for (let i = 0; i < xl.length - 1; i++) for (const s of [0, 1]) for (let j = 0; j < N - 1; j++) {
    const a = (i * 2 + s) * N + j, b = a + 2 * N;
    if (s === 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  for (const [i, f] of [[0, 1], [xl.length - 1, 0]]) for (let j = 0; j < N - 1; j++) { // nose and tail, one skin across
    const a = i * 2 * N + j, b = a + N;
    if (f) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  // the two halves meet on the centre line: make their normals agree
  const nrm = geo.attributes.normal;
  for (let i = 0; i < xl.length; i++) for (const j of [0, N - 1]) { const a = i * 2 * N + j, b = a + N, X = nrm.getX(a) + nrm.getX(b), Y = nrm.getY(a) + nrm.getY(b), l = Math.hypot(X, Y) || 1; nrm.setXYZ(a, X / l, Y / l, 0); nrm.setXYZ(b, X / l, Y / l, 0); }
  return { geo: geo.toNonIndexed(), plan, belt, top };
}

const tone = (geo, v) => {
  const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(v), 3));
  return g;
};
// Tyre with rounded shoulders, a stepped rim, five double spokes and a hub. Outer face towards +z.
function wheel() {
  const parts = [], v = (r, y) => new THREE.Vector2(r, y);
  const spin = (pts, seg) => { const g = new THREE.LatheGeometry(pts, seg); g.rotateX(Math.PI / 2); return g; };
  parts.push(tone(spin([v(.205, -.1), v(.29, -.1), v(.316, -.085), v(R, -.055), v(R, .055), v(.316, .085), v(.292, .099), v(.228, .101)], 22), .66));
  parts.push(tone(spin([v(.228, .101), v(.222, .104), v(.212, .1), v(.2, .05), v(.19, .02), v(.0, .012)], 20), .5));
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(.026, .175, .026); g.translate(0, .118, .078); g.rotateZ(s * .13); g.rotateZ(i * Math.PI * .4); parts.push(tone(g, .95));
  }
  parts.push(tone(spin([v(.052, .06), v(.05, .092), v(.036, .1), v(0, .102)], 14), .95));
  return mergeGeometries(parts);
}

let hub;
export function buildCar(kind) {
  const c = SPECS[kind], { geo, plan, belt, top } = skin(c), parts = [geo];
  hub ||= wheel();
  for (const x of c.axles) for (const s of [1, -1]) { const g = hub.clone(); if (s < 0) g.rotateY(Math.PI); g.translate(x, R, s * (plan(x) - .108)); parts.push(g); }
  const block = (x, y, z, l, h, d, v, turn = 0) => { const g = new THREE.BoxGeometry(l, h, d); g.rotateY(turn); g.translate(x, y, z); parts.push(tone(g, v)); };
  for (const s of [1, -1]) {
    const mx = c.glass.at(-1)[1] - .03, mz = plan(mx), my = belt(mx) + .07; // mirrors on a short arm
    const g = new THREE.SphereGeometry(1, 14, 10); g.scale(.062, .062, .098); g.translate(mx, my, s * (mz + .085)); parts.push(tone(g, 1));
    block(mx, my - .045, s * (mz - .0), .05, .022, .12, .8);
    for (const d of c.doors.slice(0, 2)) block(d + .13, belt(d) - .115, s * (plan(d) + .004), .15, .022, .02, .92); // handles
  }
  for (const s of [1, -1]) block(s * (c.L + .001), c.bumper + .13, 0, .014, .105, .5, .86); // plates
  block(c.L - .005, c.bumper + .02, 0, .02, .05, 1.0, .5); // air intake
  const fin = new THREE.ConeGeometry(.03, .06, 8); fin.scale(1.8, 1, .5); const fx = c.kindFin ?? c.top[4][0] + .1; fin.translate(fx, top(fx) + .04, 0); parts.push(tone(fin, .9));
  return mergeGeometries(parts);
}
