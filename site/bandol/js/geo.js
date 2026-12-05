import * as THREE from 'three';

// World-scaled box-projected UVs: 1 UV unit = 1 metre (textures carry their own repeat).
export function worldUV(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export function mesh(geo, mat, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
}

// Axis-aligned box from min/max corners.
export function boxMM(x0, y0, z0, x1, y1, z1, mat) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return mesh(worldUV(g), mat);
}

/**
 * Straight wall from (x1,z1) to (x2,z2), height h, thickness t.
 * Walls wind so the building sits on local +w: local -w is the street face.
 * openings: [{ a, b, y0, y1, mullion?, transom? }] in metres along the wall.
 * mats: wall, glass, frame, frameWidth and the optional dressings
 *   sill (projecting sills / thresholds), lintel (dressed head), surround (render band round the opening),
 *   plinth (base course), cornice (moulded band + coping), quoin (dressed corner stones),
 *   quoins: [atStart, atEnd].
 */
export function wall(x1, z1, x2, z2, h, mats, openings = [], t = 0.3) {
  const L = Math.hypot(x2 - x1, z2 - z1);
  const grp = new THREE.Group();
  const out = -t / 2;
  const ext = t / 2 - 0.005; // the start runs past the corner so walls close without a notch
  const box = (u0, y0, w0, u1, y1, w1, mat, cast = true) => {
    const g = new THREE.BoxGeometry(u1 - u0, y1 - y0, w1 - w0);
    g.translate((u0 + u1) / 2, (y0 + y1) / 2, (w0 + w1) / 2);
    const m = mesh(worldUV(g), mat, cast, true);
    grp.add(m);
    return m;
  };
  const ops = [...openings].sort((p, q) => p.a - q.a);
  let cur = -ext;
  for (const o of ops) {
    if (o.a > cur) box(cur, 0, -t / 2, o.a, h, t / 2, mats.wall);
    if (o.y0 > 0) box(o.a, 0, -t / 2, o.b, o.y0, t / 2, mats.wall);
    if (o.y1 < h) box(o.a, o.y1, -t / 2, o.b, h, t / 2, mats.wall);
    cur = o.b;
  }
  if (cur < L) box(cur, 0, -t / 2, L, h, t / 2, mats.wall);

  // Openings: glass set back toward the inside (a deep reveal outside), a profiled frame with a
  // sash inside it, a projecting sill, and a dressed head or a render surround.
  const fw = mats.frameWidth || 0.07, gw = t * 0.18;
  for (const o of ops) {
    if (mats.glass) {
      const m = box(o.a, o.y0, gw - 0.015, o.b, o.y1, gw + 0.015, mats.glass, false);
      m.receiveShadow = false;
      m.userData.glass = true;
    }
    if (mats.frame) {
      const f = fw, d0 = gw - 0.05, d1 = gw + 0.05;
      box(o.a, o.y0, d0, o.b, o.y0 + f, d1, mats.frame); box(o.a, o.y1 - f, d0, o.b, o.y1, d1, mats.frame);
      box(o.a, o.y0, d0, o.a + f, o.y1, d1, mats.frame); box(o.b - f, o.y0, d0, o.b, o.y1, d1, mats.frame);
      const s = f * 0.5, e0 = gw - 0.035, e1 = gw - 0.012; // sash bead, a step proud of the glass
      const n = o.mullion ? Math.max(1, Math.round((o.b - o.a) / o.mullion)) : 1;
      for (let k = 0; k < n; k++) {
        const a = o.a + ((o.b - o.a) * k) / n + (k ? f / 2 : f), b = o.a + ((o.b - o.a) * (k + 1)) / n - (k < n - 1 ? f / 2 : f);
        if (b - a < 4 * s) continue;
        const yb = o.y0 + f, yt = o.transom ? o.transom - f / 2 : o.y1 - f;
        box(a, yb, e0, b, yb + s, e1, mats.frame, false); box(a, yt - s, e0, b, yt, e1, mats.frame, false);
        box(a, yb, e0, a + s, yt, e1, mats.frame, false); box(b - s, yb, e0, b, yt, e1, mats.frame, false);
        if (k < n - 1) { const xm = o.a + ((o.b - o.a) * (k + 1)) / n; box(xm - f / 2, o.y0, d0, xm + f / 2, o.y1, d1, mats.frame); }
      }
      if (o.transom) box(o.a, o.transom - f / 2, d0, o.b, o.transom + f / 2, d1, mats.frame);
    }
    if (mats.sill) {
      if (o.y0 > 0.05) {
        box(o.a - 0.06, o.y0 - 0.06, out - 0.07, o.b + 0.06, o.y0 + 0.004, gw - 0.04, mats.sill);
        box(o.a - 0.02, o.y0 - 0.1, out - 0.05, o.b + 0.02, o.y0 - 0.06, out + 0.02, mats.sill, false); // drip
      } else box(o.a, 0, out - 0.02, o.b, 0.035, gw - 0.04, mats.sill, false); // threshold
    }
    if (mats.lintel && o.y1 < h - 0.24) box(o.a - 0.14, o.y1, out - 0.025, o.b + 0.14, o.y1 + 0.22, out + 0.06, mats.lintel);
    if (mats.surround) {
      const sw = 0.13, top = Math.min(h - 0.02, o.y1 + sw);
      box(o.a - sw, Math.max(0, o.y0 - (o.y0 > 0.05 ? 0.06 : 0)), out - 0.015, o.a, top, out + 0.02, mats.surround, false);
      box(o.b, Math.max(0, o.y0 - (o.y0 > 0.05 ? 0.06 : 0)), out - 0.015, o.b + sw, top, out + 0.02, mats.surround, false);
      if (o.y1 < h - 0.02) box(o.a, o.y1, out - 0.015, o.b, top, out + 0.02, mats.surround, false);
    }
  }

  // Base course: a plinth that steps out, broken by doors and full-height glazing.
  const ph = 0.42;
  if (mats.plinth) {
    let u = -t / 2 - 0.046;
    for (const o of ops) {
      if (o.y0 >= ph) continue;
      if (o.a > u) box(u, 0, out - 0.04, o.a, ph, out + 0.05, mats.plinth);
      u = o.b;
    }
    if (u < L + t / 2 - 0.02) box(u, 0, out - 0.04, L + t / 2 - 0.02, ph, out + 0.05, mats.plinth);
    box(-t / 2 - 0.046, ph, out - 0.055, L + t / 2 - 0.02, ph + 0.045, out + 0.05, mats.plinth, false); // weathered top
  }
  // Moulded cornice: a band and a deeper coping, wrapping the corner at the start.
  if (mats.cornice) {
    box(-t / 2 - 0.066, h - 0.34, out - 0.06, L + t / 2 - 0.02, h - 0.2, out + 0.05, mats.cornice);
    box(-t / 2 - 0.126, h - 0.2, out - 0.12, L + t / 2 - 0.02, h - 0.03, out + 0.05, mats.cornice);
    box(-t / 2 - 0.046, h - 0.4, out - 0.035, L + t / 2 - 0.02, h - 0.34, out + 0.05, mats.cornice, false);
  }
  // Quoins: alternating long and short dressed stones at the corners.
  if (mats.quoin) {
    const [qs = true, qe = true] = mats.quoins || [];
    const y0 = mats.plinth ? ph + 0.05 : 0.02, y1 = h - (mats.cornice ? 0.42 : 0.02);
    for (let i = 0, y = y0; y + 0.18 < y1; i++, y += 0.33) {
      const yt = Math.min(y1, y + 0.3);
      if (qs) { const len = i % 2 ? 0.28 : 0.5; box(-t / 2 - 0.03, y, out - 0.03, -t / 2 - 0.03 + len, yt, out + 0.02, mats.quoin); }
      if (qe) { const len = i % 2 ? 0.5 : 0.28; box(L + t / 2 + 0.025 - len, y, out - 0.03, L + t / 2 + 0.025, yt, out + 0.02, mats.quoin); }
    }
  }
  grp.position.set(x1, 0, z1);
  grp.rotation.y = Math.atan2(-(z2 - z1), x2 - x1);
  return grp;
}

// Instanced half-round (or round) sections laid along segments: canal roof tiles, ridge caps,
// gutters, génoise courses. segs: [[a, b, up]] with a,b Vector3 ends and up the side the curve faces.
const _m4 = new THREE.Matrix4(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3(), _mid = new THREE.Vector3();
export function channels(segs, mat, { r = 0.07, full = false, tint = null } = {}) {
  const geo = new THREE.CylinderGeometry(r, r, 1, full ? 10 : 7, 1, !full, 0, full ? Math.PI * 2 : Math.PI);
  const im = new THREE.InstancedMesh(geo, mat, segs.length);
  const c = new THREE.Color();
  segs.forEach(([a, b, up], i) => {
    _by.subVectors(b, a);
    const len = _by.length();
    _by.normalize();
    _bx.copy(up).addScaledVector(_by, -up.dot(_by)).normalize();
    _bz.crossVectors(_bx, _by);
    _m4.makeBasis(_bx, _by.multiplyScalar(len), _bz);
    _m4.setPosition(_mid.addVectors(a, b).multiplyScalar(0.5));
    im.setMatrixAt(i, _m4);
    if (tint) { tint(c, i); im.setColorAt(i, c); }
  });
  im.castShadow = true; im.receiveShadow = true;
  return im;
}

// A pipe through a list of points: straight cylinders with a collar at each joint.
export function pipe(points, mat, r = 0.045) {
  const g = new THREE.Group();
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const len = a.distanceTo(b);
    const c = mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
    c.position.addVectors(a, b).multiplyScalar(0.5);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _by.subVectors(b, a).normalize());
    g.add(c);
    if (i < points.length - 1) { const k = mesh(new THREE.SphereGeometry(r * 1.05, 10, 8), mat); k.position.copy(b); g.add(k); }
  }
  for (let y = 0.9; y < points[0].y - 0.3; y += 1.6) { // fixing collars on the vertical run
    const bot = points.reduce((p, q) => (q.y < p.y ? q : p));
    const k = mesh(new THREE.CylinderGeometry(r * 1.35, r * 1.35, 0.05, 10), mat);
    k.position.set(bot.x, y, bot.z);
    g.add(k);
  }
  return g;
}

// Canal tiles carry the roof map (materials.tileMaterial): the tint only nudges each tile
// lighter, darker, redder or more weathered than its neighbours.
const tileTint = (c, i) => {
  const k = Math.sin(i * 12.9898) * 43758.5453, f = k - Math.floor(k);
  const g = Math.sin(i * 78.233) * 12345.678, h = g - Math.floor(g);
  const v = 0.86 + 0.2 * f;
  c.setRGB(v * (1.0 + 0.05 * h), v * (0.99 - 0.02 * h), v * (0.97 - 0.05 * h));
};

// Hip roof dressing: canal tile courses down every slope, ridge and hip caps, a fascia,
// a half-round gutter and an optional Provençal génoise (rows of tile ends under the eave).
export function hipDetail(x0, z0, x1, z1, y, h, mats, { genoise = null } = {}) {
  const g = new THREE.Group();
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, k = Math.min(w, d) / 2, slope = h / k;
  const V = (a, b, c) => new THREE.Vector3(a, b, c), UP = V(0, 1, 0);
  const edges = [
    [V(x0, y, z0), V(x1, y, z0), V(0, 0, 1)],
    [V(x1, y, z0), V(x1, y, z1), V(-1, 0, 0)],
    [V(x1, y, z1), V(x0, y, z1), V(0, 0, -1)],
    [V(x0, y, z1), V(x0, y, z0), V(1, 0, 0)],
  ];
  const tiles = [], gut = [];
  for (const [P, Q, nin] of edges) {
    const Le = P.distanceTo(Q), u = V().subVectors(Q, P).normalize();
    const n = V().copy(UP).addScaledVector(nin, -slope).normalize();
    for (let s = 0.13; s < Le - 0.05; s += 0.235) {
      const run = Math.min(s, Le - s, k) - 0.05;
      if (run < 0.12) continue;
      const E = V().copy(P).addScaledVector(u, s);
      const a = V().copy(E).addScaledVector(nin, -0.05).addScaledVector(UP, -0.05 * slope);
      const b = V().copy(E).addScaledVector(nin, run).addScaledVector(UP, run * slope);
      tiles.push([a, b, n]);
    }
    const o = V().copy(nin).multiplyScalar(-0.1);
    gut.push([V().copy(P).add(o).setY(y - 0.07), V().copy(Q).add(o).setY(y - 0.07), V(0, -1, 0)]);
  }
  g.add(channels(tiles, mats.tile, { r: 0.075, tint: tileTint }));
  // ridge and hips
  let r0, r1;
  if (w >= d) { r0 = V(x0 + k, y + h, cz); r1 = V(x1 - k, y + h, cz); } else { r0 = V(cx, y + h, z0 + k); r1 = V(cx, y + h, z1 - k); }
  const [A, B, C, D] = [V(x0, y, z0), V(x1, y, z0), V(x1, y, z1), V(x0, y, z1)];
  const caps = w >= d ? [[A, r0], [D, r0], [B, r1], [C, r1], [r0, r1]] : [[A, r0], [B, r0], [C, r1], [D, r1], [r0, r1]];
  g.add(channels(caps.map(([a, b]) => [V().copy(a).setY(a.y + 0.04), V().copy(b).setY(b.y + 0.04), UP]), mats.tile, { r: 0.1, tint: tileTint }));
  // fascia + gutter
  for (const [P, Q, nin] of edges) {
    const lo = V().copy(P).min(Q), hi = V().copy(P).max(Q);
    const f0 = V().copy(lo).addScaledVector(nin, -0.035), f1 = V().copy(hi).addScaledVector(nin, 0);
    const bx = boxMM(Math.min(f0.x, f1.x), y - 0.2, Math.min(f0.z, f1.z), Math.max(f0.x, f1.x) + (nin.x ? 0 : 0), y + 0.02, Math.max(f0.z, f1.z), mats.fascia);
    g.add(bx);
  }
  g.add(channels(gut, mats.zinc, { r: 0.075 }));
  // génoise: three stepped courses of tile ends bedded in render, from the wall face to the eave
  if (genoise) {
    const { x0: wx0, z0: wz0, x1: wx1, z1: wz1 } = genoise;
    const rows = [[0.33, 0.07], [0.23, 0.18], [0.13, 0.29]];
    const segs = [];
    const sides = [
      [V(wx0, 0, wz0), V(wx1, 0, wz0), V(0, 0, -1)], [V(wx1, 0, wz0), V(wx1, 0, wz1), V(1, 0, 0)],
      [V(wx1, 0, wz1), V(wx0, 0, wz1), V(0, 0, 1)], [V(wx0, 0, wz1), V(wx0, 0, wz0), V(-1, 0, 0)],
    ];
    rows.forEach(([len, dy], ri) => {
      const yy = y - dy;
      for (const [P, Q, no] of sides) {
        const Le = P.distanceTo(Q), u = V().subVectors(Q, P).normalize();
        for (let s = ri % 2 ? 0.1 : 0.0; s <= Le + 0.001; s += 0.2) {
          const a = V().copy(P).addScaledVector(u, s).setY(yy);
          segs.push([V().copy(a).addScaledVector(no, -0.02), V().copy(a).addScaledVector(no, len), UP]);
        }
        const lo = V().copy(P).min(Q), hi = V().copy(P).max(Q);
        const e = V().copy(no).multiplyScalar(len - 0.03);
        const ax = [lo.x + Math.min(0, e.x) - (no.z ? len : 0), hi.x + Math.max(0, e.x) + (no.z ? len : 0)];
        const az = [lo.z + Math.min(0, e.z) - (no.x ? len : 0), hi.z + Math.max(0, e.z) + (no.x ? len : 0)];
        g.add(boxMM(ax[0], yy - 0.075, az[0], ax[1], yy + 0.005, az[1], mats.render));
      }
    });
    g.add(channels(segs, mats.tile, { r: 0.06, tint: tileTint }));
  }
  return g;
}

// Mono-pitch roof dressing: canal tiles down the slope, a fascia and a gutter on the low edge.
export function monoDetail(x0, z0, x1, z1, yHigh, yLow, mats, axis = 'z', { gutter = true } = {}) {
  // slope runs from the high edge (z0 or x0) to the low edge (z1 or x1), in either direction
  const g = new THREE.Group();
  const V = (a, b, c) => new THREE.Vector3(a, b, c);
  const tiles = [];
  let n, lowA, lowB, nout;
  if (axis === 'z') {
    const sz = Math.sign(z1 - z0) || 1;
    n = V(0, Math.abs(z1 - z0), -(yLow - yHigh) * sz).normalize();
    for (let x = Math.min(x0, x1) + 0.13; x < Math.max(x0, x1) - 0.05; x += 0.235)
      tiles.push([V(x, yHigh, z0 + 0.06 * sz).addScaledVector(n, 0.07), V(x, yLow, z1).addScaledVector(n, 0.07), n]);
    const y = Math.min(yHigh, yLow), lowZ = yLow < yHigh ? z1 : z0;
    nout = V(0, 0, Math.sign(lowZ - (lowZ === z1 ? z0 : z1)));
    lowA = V(x0, y, lowZ); lowB = V(x1, y, lowZ);
  } else {
    const sx = Math.sign(x1 - x0) || 1;
    n = V(-(yLow - yHigh) * sx, Math.abs(x1 - x0), 0).normalize();
    for (let z = Math.min(z0, z1) + 0.13; z < Math.max(z0, z1) - 0.05; z += 0.235)
      tiles.push([V(x0, yHigh, z).addScaledVector(n, 0.07), V(x1 - 0.06 * sx, yLow, z).addScaledVector(n, 0.07), n]);
    const y = Math.min(yHigh, yLow), lowX = yLow < yHigh ? x1 : x0;
    nout = V(Math.sign(lowX - (lowX === x1 ? x0 : x1)), 0, 0);
    lowA = V(lowX, y, z0); lowB = V(lowX, y, z1);
  }
  g.add(channels(tiles, mats.tile, { r: 0.075, tint: tileTint }));
  const lo = V().copy(lowA).min(lowB), hi = V().copy(lowA).max(lowB);
  const fa = V().copy(lo).addScaledVector(nout, 0.04), fb = V().copy(hi).addScaledVector(nout, 0.07);
  g.add(boxMM(Math.min(fa.x, fb.x), lo.y - 0.2, Math.min(fa.z, fb.z), Math.max(fa.x, fb.x), lo.y + 0.08, Math.max(fa.z, fb.z), mats.fascia));
  if (gutter) {
    const o = V().copy(nout).multiplyScalar(0.16);
    g.add(channels([[V().copy(lowA).add(o).setY(lo.y - 0.04), V().copy(lowB).add(o).setY(lo.y - 0.04), V(0, -1, 0)]], mats.zinc, { r: 0.08 }));
  }
  return g;
}

// Gable roof over [x0,x1]x[z0,z1] (eave outline), eaves at y, ridge h higher, ridge along x or z.
// Two tiled slabs, dressed with canal tiles, fascias and gutters, and a ridge of round tiles.
export function gableRoof(x0, z0, x1, z1, y, h, mats, ridge = 'x') {
  const g = new THREE.Group();
  if (ridge === 'x') {
    const zr = (z0 + z1) / 2;
    for (const ze of [z0, z1]) { g.add(monoRoof(x0, zr, x1, ze, y + h, y, mats.roof)); g.add(monoDetail(x0, zr, x1, ze, y + h, y, mats)); }
    g.add(channels([[new THREE.Vector3(x0 - 0.05, y + h + 0.1, zr), new THREE.Vector3(x1 + 0.05, y + h + 0.1, zr), new THREE.Vector3(0, 1, 0)]], mats.tile, { r: 0.11, tint: tileTint }));
  } else {
    const xr = (x0 + x1) / 2;
    for (const xe of [x0, x1]) { g.add(monoRoof(xr, z0, xe, z1, y + h, y, mats.roof, 'x')); g.add(monoDetail(xr, z0, xe, z1, y + h, y, mats, 'x')); }
    g.add(channels([[new THREE.Vector3(xr, y + h + 0.1, z0 - 0.05), new THREE.Vector3(xr, y + h + 0.1, z1 + 0.05), new THREE.Vector3(0, 1, 0)]], mats.tile, { r: 0.11, tint: tileTint }));
  }
  return g;
}

// Hip roof over [x0,x1]x[z0,z1] starting at y, rising h. Ridge along the longer side.
export function hipRoof(x0, z0, x1, z1, y, h, mat) {
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  let r0, r1;
  if (w >= d) { const k = d / 2; r0 = [x0 + k, y + h, cz]; r1 = [x1 - k, y + h, cz]; }
  else { const k = w / 2; r0 = [cx, y + h, z0 + k]; r1 = [cx, y + h, z1 - k]; }
  const A = [x0, y, z0], B = [x1, y, z0], C = [x1, y, z1], D = [x0, y, z1];
  const tris = w >= d
    ? [[A, r0, r1], [A, r1, B], [B, r1, C], [C, r1, r0], [C, r0, D], [D, r0, A]]
    : [[A, r0, B], [B, r0, r1], [B, r1, C], [C, r1, D], [D, r1, r0], [D, r0, A]];
  const pos = [];
  tris.forEach((t) => t.forEach((p) => pos.push(...p)));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // UV per face, in metres: u along the eave measured from the same corner and offset as the canal
  // tiles of hipDetail (one map column per tile pitch, centred between two tiles), v up the slope.
  const eaves = [[A, [1, 0]], [B, [0, 1]], [C, [-1, 0]], [D, [0, -1]]]; // P and direction, per side (-z, +x, +z, -x)
  const uv = [];
  const n = g.attributes.normal;
  for (let i = 0; i < pos.length / 3; i++) {
    const nx = n.getX(i), ny = Math.max(0.2, n.getY(i)), nz = n.getZ(i);
    const hl = Math.hypot(nx, nz) || 1, dx = nx / hl, dz = nz / hl;
    const side = Math.abs(dz) >= Math.abs(dx) ? (dz < 0 ? 0 : 2) : (dx > 0 ? 1 : 3);
    const [P, [ux, uz]] = eaves[side];
    const x = pos[i * 3], z = pos[i * 3 + 2];
    uv.push((x - P[0]) * ux + (z - P[2]) * uz - 0.13, -(x * dx + z * dz) / ny);
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = mesh(g, mat);
  m.material.side = THREE.DoubleSide;
  return m;
}

// Mono-pitch roof slab: high edge at z0 (yHigh), low edge at z1 (yLow).
export function monoRoof(x0, z0, x1, z1, yHigh, yLow, mat, axis = 'z') {
  const g = new THREE.BoxGeometry(1, 0.14, 1);
  const m = mesh(g, mat);
  if (axis === 'z') {
    const len = Math.hypot(z1 - z0, yHigh - yLow);
    g.scale(x1 - x0, 1, len);
    m.rotation.x = Math.atan2(yHigh - yLow, z1 - z0);
  } else {
    const len = Math.hypot(x1 - x0, yHigh - yLow);
    g.scale(len, 1, z1 - z0);
    m.rotation.z = -Math.atan2(yHigh - yLow, x1 - x0);
  }
  m.position.set((x0 + x1) / 2, (yHigh + yLow) / 2, (z0 + z1) / 2);
  // UVs in metres from the placed slab: u along the eave from the first canal tile of monoDetail
  // (min edge + 0.13, so map columns fall between tiles), v up the slope from the low edge.
  m.updateMatrix();
  const p = g.attributes.position, uv = new Float32Array(p.count * 2), w = new THREE.Vector3();
  const lowIsEnd = yLow <= yHigh, span = axis === 'z' ? Math.abs(z1 - z0) : Math.abs(x1 - x0);
  const len = Math.hypot(span, yHigh - yLow) || 1, lowC = axis === 'z' ? (lowIsEnd ? z1 : z0) : (lowIsEnd ? x1 : x0);
  for (let i = 0; i < p.count; i++) {
    w.fromBufferAttribute(p, i).applyMatrix4(m.matrix);
    const along = axis === 'z' ? w.x - Math.min(x0, x1) : w.z - Math.min(z0, z1);
    const across = axis === 'z' ? w.z : w.x;
    uv[i * 2] = along - 0.13;
    uv[i * 2 + 1] = (Math.abs(across - lowC) * len) / (span || 1);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return m;
}

// --- Furniture & props (simple, architect's-model level of detail) ---

export function roundTable(mats, x, z, y = 0, { r = 0.45, h = 0.75, chairs = 3, high = false } = {}) {
  const g = new THREE.Group();
  const H = high ? 1.1 : h;
  const top = mesh(new THREE.CylinderGeometry(r, r, 0.04, 24), mats.tableTop);
  top.position.y = H;
  const leg = mesh(new THREE.CylinderGeometry(0.04, 0.04, H, 8), mats.metal);
  leg.position.y = H / 2;
  const foot = mesh(new THREE.CylinderGeometry(0.25, 0.28, 0.03, 16), mats.metal);
  foot.position.y = 0.015;
  g.add(top, leg, foot);
  const n = chairs;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.4;
    const c = high ? stool(mats) : chair(mats);
    const d = r + (high ? 0.3 : 0.35);
    c.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    c.rotation.y = -a - Math.PI / 2;
    g.add(c);
  }
  g.position.set(x, y, z);
  return g;
}

export function chair(mats) {
  const g = new THREE.Group();
  const seat = mesh(new THREE.BoxGeometry(0.44, 0.05, 0.42), mats.rattan);
  seat.position.y = 0.45;
  const back = mesh(new THREE.BoxGeometry(0.44, 0.42, 0.05), mats.rattan);
  back.position.set(0, 0.68, -0.19);
  g.add(seat, back);
  for (const [sx, sz] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) {
    const l = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.45, 6), mats.metal, false);
    l.position.set(sx, 0.225, sz); g.add(l);
  }
  return g;
}

export function stool(mats) {
  const g = new THREE.Group();
  const seat = mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 16), mats.rattan);
  seat.position.y = 0.76;
  const leg = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.76, 6), mats.metal, false);
  leg.position.y = 0.38;
  g.add(seat, leg);
  return g;
}

export function parasol(mats, x, z, y = 0) {
  const g = new THREE.Group();
  const pole = mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.5, 8), mats.metal);
  pole.position.y = 1.25;
  const cone = mesh(new THREE.ConeGeometry(1.6, 0.5, 4, 1, true), mats.fabric);
  cone.position.y = 2.45; cone.rotation.y = Math.PI / 4;
  cone.material.side = THREE.DoubleSide;
  g.add(pole, cone);
  g.position.set(x, y, z);
  return g;
}

export function plasticChair(mats) {
  const g = chair({ ...mats, rattan: mats.plastic, metal: mats.plastic });
  return g;
}

// Vespa-style scooter, ~1.75 m long, front toward -z: monocoque with a bulbous rear cowl,
// a curved leg shield, a flat floorboard, small wheels with a rounded front fender, a long seat,
// handlebar with headlamp and mirrors. Glossy paint like a model kit.
const SCOOTER_MATS = {};
function scooterMats(mats) {
  if (!SCOOTER_MATS.chrome) {
    SCOOTER_MATS.chrome = new THREE.MeshStandardMaterial({ color: 0xd9dbdd, metalness: 1, roughness: 0.22 });
    SCOOTER_MATS.tyre = new THREE.MeshStandardMaterial({ color: 0x1c1b1a, roughness: 0.85 });
    SCOOTER_MATS.seat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.55 });
    SCOOTER_MATS.lamp = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff1d0, emissiveIntensity: 0.4, roughness: 0.1 });
    SCOOTER_MATS.red = new THREE.MeshStandardMaterial({ color: 0xb3221c, emissive: 0x5a0d0a, roughness: 0.3 });
  }
  return SCOOTER_MATS;
}
const paintCache = {};
export function scooter(color, mats) {
  const S = scooterMats(mats);
  const paint = paintCache[color] ||= new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.12 });
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
    g.add(m);
    return m;
  };
  // wheels: small tyres on chrome hubs
  for (const z of [-0.58, 0.5]) {
    add(new THREE.TorusGeometry(0.165, 0.062, 10, 24), S.tyre, 0, 0.227, z, 0, Math.PI / 2, 0);
    add(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 18), S.chrome, 0, 0.227, z, 0, 0, Math.PI / 2);
  }
  // rear cowl: two lobes over the engine and the rear wheel, tapering to a rounded tail
  add(new THREE.SphereGeometry(0.5, 24, 16), paint, 0, 0.47, 0.38, 0, 0, 0, 0.42, 0.42, 0.9);
  add(new THREE.SphereGeometry(0.5, 20, 12), paint, 0, 0.36, 0.3, 0, 0, 0, 0.36, 0.3, 0.62);
  // floorboard with rubber runners
  add(new THREE.BoxGeometry(0.34, 0.05, 0.62), paint, 0, 0.27, -0.2);
  for (const x of [-0.11, -0.04, 0.04, 0.11]) add(new THREE.BoxGeometry(0.025, 0.012, 0.56), S.tyre, x, 0.3, -0.2);
  // leg shield: a curved shell rising from the floorboard, leaning back
  const shield = add(new THREE.CylinderGeometry(0.21, 0.19, 0.7, 24, 1, true, -1.05, 2.1), paint, 0, 0.62, -0.45, -0.22, Math.PI, 0);
  shield.material = paint; paint.side = THREE.DoubleSide;
  add(new THREE.BoxGeometry(0.3, 0.06, 0.12), paint, 0, 0.3, -0.48); // shield foot
  // front fender hugging the wheel
  add(new THREE.TorusGeometry(0.2, 0.075, 10, 20, Math.PI * 0.8), paint, 0, 0.24, -0.58, 0, Math.PI / 2, Math.PI * 0.1);
  // steering column, headset with lamp, handlebar and grips, mirrors
  add(new THREE.CylinderGeometry(0.035, 0.04, 0.5, 12), paint, 0, 0.78, -0.5, -0.22, 0, 0);
  add(new THREE.CapsuleGeometry(0.075, 0.24, 6, 14), paint, 0, 1.03, -0.55, 0, 0, Math.PI / 2, 1, 1, 0.9);
  add(new THREE.SphereGeometry(0.065, 16, 12), S.lamp, 0, 1.04, -0.62, 0, 0, 0, 1, 1, 0.55);
  add(new THREE.TorusGeometry(0.066, 0.012, 8, 20), S.chrome, 0, 1.04, -0.625);
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.016, 0.016, 0.2, 8), S.chrome, s * 0.25, 1.04, -0.55, 0, 0, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.11, 10), S.tyre, s * 0.38, 1.04, -0.55, 0, 0, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.007, 0.007, 0.2, 6), S.chrome, s * 0.2, 1.14, -0.55, 0, 0, -s * 0.35);
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 14), S.chrome, s * 0.24, 1.24, -0.55, Math.PI / 2, 0, 0);
  }
  // seat, tail lamp, side stand
  add(new THREE.CapsuleGeometry(0.12, 0.46, 6, 14), S.seat, 0, 0.73, 0.27, Math.PI / 2, 0, 0, 1, 1, 0.55);
  add(new THREE.BoxGeometry(0.1, 0.05, 0.03), S.red, 0, 0.6, 0.82, -0.3);
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), S.chrome, 0.2, 0.13, 0.0, 0, 0, 0.5);
  return g;
}

export function person(mats) {
  const g = new THREE.Group();
  const body = mesh(new THREE.CapsuleGeometry(0.2, 0.75, 4, 10), mats.figure);
  body.position.y = 0.95;
  const head = mesh(new THREE.SphereGeometry(0.12, 16, 12), mats.figure);
  head.position.y = 1.62;
  g.add(body, head);
  return g;
}

export function racket(color, mats) {
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.035, 20), new THREE.MeshStandardMaterial({ color, roughness: 0.4 }));
  face.scale.set(1, 1, 1.15);
  face.rotation.x = Math.PI / 2;
  face.position.y = 0.12;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.03), mats.dark);
  handle.position.y = -0.08;
  g.add(face, handle);
  return g;
}
