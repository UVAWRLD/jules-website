import * as THREE from 'three';

// The small marks of use that stop surfaces looking new from the box: hairline cracks, knocks, drips,
// dust, and what the pines drop. Everything is in world metres, so nothing repeats and nothing lines up.

// World height of the ground round the club house: walls get splash and damp just above it.
export const GROUND = { value: 0 };

export const WEAR = `
  float wH(vec2 p) { return fract(sin(dot(p, vec2(41.317, 289.13))) * 24634.6345); }
  float wN(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3. - 2. * u);
    return mix(mix(wH(i), wH(i + vec2(1., 0.)), u.x), mix(wH(i + vec2(0., 1.)), wH(i + vec2(1.)), u.x), u.y); }
  // A hairline that wanders and breaks off, only where a slow noise allows it. 'few' 0..1, 'wide' in metres.
  float wCrack(vec2 p, float seed, float few, float wide) {
    vec2 q = p + .035 * vec2(wN(p * 11. + seed), wN(p * 11. - seed)) + .34 * vec2(wN(p * 1.9 + seed), wN(p * 1.9 + seed + 5.));
    float n = wN(q * .72 + seed * 2.) - .5, px = max(length(fwidth(p)) * .7, 1e-5), d = abs(n) / max(fwidth(n), 1e-5);
    float line = (1. - smoothstep(.4, 1.4, d - .5 * wide / px)) * min(1., 1.3 * wide / px);
    return line * smoothstep(few, few + .08, wN(p * .24 + seed)) * smoothstep(.3, .5, wN(p * 1.4 + seed + 20.));
  }
  // Short knocks and scratches, at most one per cell.
  float wGash(vec2 p, float size, float few, float wide) {
    vec2 c = p / size, id = floor(c), o = fract(c) - .5 - (vec2(wH(id + 5.), wH(id + 9.)) - .5) * .4;
    float a = 6.283 * wH(id + 3.1), len = mix(.03, .2, wH(id + 13.) * wH(id + 17.)), t, px = max(length(fwidth(p)) * .7, 1e-5);
    vec2 dir = vec2(cos(a), sin(a)); t = clamp(dot(o, dir), -len, len);
    float d = length(o - dir * t) * size, w = wide * (1. - .7 * abs(t) / len);
    return step(few, wH(id + .7)) * (1. - smoothstep(w, w + px, d)) * min(1., 1.6 * wide / px);
  }
  // Drips and spots of a few sizes.
  float wSpot(vec2 p, float size, float few, float wide) {
    vec2 c = p / size, id = floor(c), o = fract(c) - .5 - (vec2(wH(id + 25.), wH(id + 29.)) - .5) * .7;
    float r = wide * mix(.3, 1., wH(id + 31.)), d = length(o) * size * (.8 + .4 * wN(p * 40.));
    return step(few, wH(id + 21.7)) * (1. - smoothstep(r * .7, r, d));
  }
`;

// What each kind of finish picks up. c: colour (multiplied, so tints still apply), rWear: added roughness,
// W: world position, N: world normal, rM: the pattern's own metres.
const SCUFFED = `
  c *= 1. - .16 * wGash(W.xz, 1.3, .62, .0016) - .1 * wGash(W.xz + 7.3, .8, .7, .001);
  rWear = (wN(W.xz * 1.2 + 4.) - .5) * .14 + (wN(W.xz * 5. + 9.) - .5) * .07;`;
export const WORN = {
  deck: `
    float dust = up * smoothstep(.42, .8, wN(W.xz * .55 + 2.) * .6 + wN(W.xz * 2.7) * .4);
    c *= mix(vec3(1.), vec3(1.12, 1.08, 1.), dust * .7);
    c *= .93 + .14 * wH(id + 8.2);
    c *= 1. - .2 * up * smoothstep(.7, .92, wN(W.xz * .8 + 31.)) - .24 * up * wSpot(W.xz, 1.5, .72, .028);
    c *= 1. + .3 * up * wGash(W.xz, .9, .74, .0013);
    c *= 1. + gap * up * 2.1 * smoothstep(.48, .68, wN(W.xz * 1.1 + 8.)); // sand caught between the boards
    rWear = dust * .12;`,
  render: `
    float streak = side * smoothstep(.58, .92, wN(vec2((W.x + W.z) * 2.9, W.y * .24))) * wN(vec2((W.x - W.z) * .9, W.y * .7));
    float foot = side * (1. - smoothstep(0., .22 + .4 * wN(rM * 2.1), W.y - uGround));
    c *= mix(vec3(1.), vec3(.86, .83, .77), clamp(streak * .55 + foot * .75, 0., 1.));
    c *= 1. - .34 * wCrack(rM, 3., .6, .001) - .2 * wGash(rM, .9, .8, .002);`,
  concrete: `c *= 1. - .3 * wCrack(rM, 8., .62, .0011) - .16 * wGash(rM, .8, .8, .002) - .14 * up * wSpot(W.xz, 1.2, .75, .03);`,
  plaster: `c *= 1. - .13 * wCrack(rM, 5., .7, .0007) - .07 * side * wGash(rM, 1.2, .78, .0014);`,
  metal: `c *= 1. + .09 * up * smoothstep(.4, .75, wN(W.xz * 3.1)); c *= 1. - .12 * wGash(rM, .5, .74, .0007); rWear = (wN(rM * 6.) - .5) * .12;`,
  coat: `c *= 1. + .16 * up * smoothstep(.4, .75, wN(W.xz * 3.1)) + .3 * wGash(rM, .4, .82, .0006); rWear = (wN(rM * 7.) - .5) * .14;`,
  ash: `c *= 1. - .22 * wGash(rM, .5, .74, .0009) - .1 * smoothstep(.72, .95, wN(rM * 3.3)); rWear = (wN(rM * 4.) - .5) * .12;`,
  rubber: `
    float pool = wN(W.xz * .8 + 4.) + .22 * wN(W.xz * 3.7);
    c *= 1. + up * (.13 * (1. - smoothstep(0., .022, abs(pool - .78))) - .07 * smoothstep(.77, .81, pool)); // dried puddles
    c *= 1. + .1 * up * smoothstep(.45, .8, wN(W.xz * 1.7 + 40.));`,
  stoneware: `rWear = (wN(rM * 2.3) - .5) * .16 + (wN(rM * 9.) - .5) * .06;`,
  tile: SCUFFED, floor: SCUFFED, vinyl: SCUFFED, terra: SCUFFED,
};

// ---------- what the pines drop ----------
let seed = 20261222;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), span = (a, b) => a + (b - a) * rnd();

// One sheet, two halves: needles strewn loosely (top), and a drift gathered against an edge (bottom).
// Colour and cover are separate: a nearly empty pixel of a canvas loses its hue.
function sheets() {
  const W = 1024, H = 1024, [ink, cover] = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d'); });
  ink.fillStyle = '#8a7356'; ink.fillRect(0, 0, W, H); cover.fillStyle = '#000'; cover.fillRect(0, 0, W, H);
  ink.lineCap = cover.lineCap = 'round';
  const needle = (x, y, top) => {
    const a = rnd() * 6.283, l = span(34, 58), k = rnd(), low = top ? 0 : 512;
    const ends = [-.07, .07].map((q) => [x + Math.cos(a) * l * .55, y + Math.sin(a) * l * .55, x + Math.cos(a + q + .14) * l, y + Math.sin(a + q + .14) * l]);
    if (ends.some((e) => e[2] < 4 || e[2] > W - 4 || e[3] < low + 4 || e[3] > low + 508)) return;
    ink.strokeStyle = `rgb(${112 + 78 * k | 0},${84 + 62 * k | 0},${54 + 44 * k | 0})`; cover.strokeStyle = '#fff';
    for (const g of [ink, cover]) { g.lineWidth = g === ink ? 4 : 2; for (const e of ends) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(...e); g.stroke(); } }
  };
  const crumb = (x, y) => { const r = span(1, 3), k = rnd(); ink.fillStyle = `rgb(${120 + 60 * k | 0},${96 + 50 * k | 0},${68 + 40 * k | 0})`; cover.fillStyle = '#ddd'; for (const g of [ink, cover]) { g.beginPath(); g.ellipse(x, y, r, r * .6, rnd() * 3, 0, 7); g.fill(); } };
  for (let i = 0; i < 105; i++) needle(512 + (rnd() + rnd() - 1) * 470, 256 + (rnd() + rnd() - 1) * 220, true);
  for (let i = 0; i < 90; i++) crumb(512 + (rnd() + rnd() - 1) * 480, 256 + (rnd() + rnd() - 1) * 230);
  // thickest along the bottom edge, thinning out to the ends and away from the wall
  const thin = (x) => .35 + .65 * Math.sin(Math.min(1, Math.max(0, x / W)) * Math.PI) * (.6 + .4 * Math.sin(x * .021 + 1));
  for (let i = 0; i < 420; i++) { const x = rnd() * W; needle(x, 1014 - 330 * thin(x) * rnd() ** 2.3, false); }
  for (let i = 0; i < 520; i++) { const x = rnd() * W; crumb(x, 1020 - 260 * thin(x) * rnd() ** 2.6); }
  const [map, alphaMap] = [ink, cover].map((g) => new THREE.CanvasTexture(g.canvas));
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = alphaMap.anisotropy = 8;
  return { map, alphaMap };
}

let made = null;
function kit() {
  if (made) return made;
  const needles = new THREE.MeshStandardMaterial({ ...sheets(), roughness: 1, transparent: true, opacity: .92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const flat = (w, d, v0, v1) => {
    const g = new THREE.PlaneGeometry(w, d), uv = g.attributes.uv; g.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) uv.setY(i, uv.getY(i) ? v1 : v0);
    return g;
  };
  const edge = flat(1.6, .46, 0, .5); edge.translate(0, 0, -.23); // gathers at z = 0, thins toward -z
  // A dry leaf: a small blade folded along its rib and curled at the tip.
  const leaf = new THREE.BufferGeometry(), pos = [], idx = [], n = 5;
  for (let i = 0; i <= n; i++) { const t = i / n, w = .015 * Math.sin(Math.PI * Math.min(1, t * .92 + .06)) ** .8, x = (t - .5) * .062, y = .004 + .011 * (t - .45) ** 2 * 4; pos.push(x, y + w * .5, -w, x, y, 0, x, y + w * .62, w); }
  for (let i = 0; i < n; i++) for (const k of [0, 1]) { const a = i * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); leaf.setIndex(idx); leaf.computeVertexNormals();
  return made = { loose: [flat(1.6, .8, .5, 1), needles], edge: [edge, needles], leaf: [leaf, new THREE.MeshStandardMaterial({ roughness: .85, side: THREE.DoubleSide })] };
}

// Collects placements for one group, then adds one instanced mesh per kind.
export function litter() {
  const lists = { loose: [], edge: [], leaf: [] }, e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3();
  const put = (kind, x, y, z, a, s, sz = s, tilt = 0) => lists[kind].push([new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(tilt, a, 0, 'YXZ')), one.set(s, 1, sz)), span(.82, 1.12)]);
  const api = {
    lists, rnd, span,
    // needles and the odd leaf over a rectangle, 'many' per square metre
    over(x0, z0, x1, z1, y, many) {
      for (let i = 0, n = Math.round((x1 - x0) * (z1 - z0) * many); i < n; i++) {
        const x = span(x0 + .5, x1 - .5), z = span(z0 + .5, z1 - .5);
        put('loose', x, y + .003, z, rnd() * 6.283, span(.55, 1));
        if (rnd() < .25) put('leaf', x + span(-.4, .4), y + .002, z + span(-.4, .4), rnd() * 6.283, span(.7, 1.3));
      }
    },
    // a drift against the foot of a wall or a step, from a to b; the open side is on the left of the run
    along([ax, az], [bx, bz], y, cover = .6) {
      const len = Math.hypot(bx - ax, bz - az), a = Math.atan2(-(bz - az), bx - ax);
      for (let d = .5; d < len - .4; d += span(.7, 1.3)) {
        if (rnd() > cover) continue;
        const s = Math.min(span(.45, 1), (len - d) / .8, d / .8), t = d / len;
        put('edge', ax + (bx - ax) * t, y + .004, az + (bz - az) * t, a, s, span(.35, .95));
        if (rnd() < .3) put('leaf', ax + (bx - ax) * t + Math.sin(-a) * .1, y + .002, az + (bz - az) * t - Math.cos(a) * .1, rnd() * 6.283, span(.7, 1.3));
      }
    },
    // needles washed down the channel between two rows of tiles
    channel(from, to, many) {
      const X = to.clone().sub(from), len = X.length(); X.normalize();
      const side = X.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), Y = side.clone().cross(X), Z = X.clone().cross(Y);
      for (let k = 0; k < 2; k++) {
        if (rnd() > many) continue;
        const m = new THREE.Matrix4().makeBasis(X, Y, Z).scale(new THREE.Vector3(span(.25, .6), 1, .27));
        m.setPosition(from.clone().addScaledVector(X, span(.5, Math.max(.5, len - .5))).addScaledVector(Z, .055).addScaledVector(Y, .009));
        lists.edge.push([m, span(.6, .85)]);
      }
    },
    // a drift round the inside of a kerb
    ring(poly, y, inset, cover) {
      const cx = poly.reduce((t, p) => t + p[0], 0) / poly.length, cz = poly.reduce((t, p) => t + p[1], 0) / poly.length;
      poly.forEach((a, i) => {
        let b = poly[(i + 1) % poly.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 1.2) return;
        let nx = (b[1] - a[1]) / len, nz = -(b[0] - a[0]) / len;
        if (nx * (cx - a[0]) + nz * (cz - a[1]) < 0) { [a, b] = [b, a]; nx = -nx; nz = -nz; }
        api.along([a[0] + nx * inset, a[1] + nz * inset], [b[0] + nx * inset, b[1] + nz * inset], y, cover);
      });
    },
    into(group) {
      const tone = new THREE.Color();
      for (const [kind, list] of Object.entries(lists)) {
        if (!list.length) continue;
        const mesh = new THREE.InstancedMesh(...kit()[kind], list.length);
        list.forEach(([m, k], i) => { mesh.setMatrixAt(i, m); if (kind === 'leaf') tone.setRGB(.34 * k, .19 * k + .05 * rnd(), .075 * k); else tone.setRGB(k, k, k); mesh.setColorAt(i, tone); });
        mesh.receiveShadow = true; mesh.name = 'litter-' + kind;
        mesh.computeBoundingSphere(); group.add(mesh);
      }
    },
  };
  return api;
}
