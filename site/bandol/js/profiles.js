import * as THREE from 'three';

// Each ring specifies height, width, depth, corner radius and optional
// fore/aft offset in metres. Turn back down inside a rim to make a hollow.
export function profile(rings, steps = 4, caps = true) {
  const xyz = [], uv = [], index = [], count = 4 * (steps + 1);
  for (const [y, w, d, radius, shift = 0] of rings) {
    const start = xyz.length / 3;
    const r = Math.min(radius, w * .499, d * .499);
    for (let corner = 0; corner < 4; corner++) {
      const cx = (w / 2 - r) * (corner === 0 || corner === 3 ? 1 : -1);
      const cz = (d / 2 - r) * (corner < 2 ? 1 : -1);
      for (let j = 0; j <= steps; j++) {
        const angle = (corner + j / steps) * Math.PI / 2;
        const x = cx + r * Math.cos(angle), z = cz + r * Math.sin(angle) + shift;
        const i = xyz.length / 3, next = start + (i - start + 1) % count;
        xyz.push(x, y, z);
        uv.push(x, z + y * .18);
        if (start) index.push(i - count, i, next, i - count, next, next - count);
      }
    }
  }
  for (const top of caps ? [false, true] : []) {
    const [y, , , , z = 0] = top ? rings[rings.length - 1] : rings[0];
    const centre = xyz.length / 3, base = top ? (rings.length - 1) * count : 0;
    xyz.push(0, y, z);
    uv.push(0, z + y * .18);
    for (let j = 0; j < count; j++) {
      const a = base + j, b = base + (j + 1) % count;
      index.push(centre, top ? b : a, top ? a : b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// A full centre, rolled shoulder and pinched seam around the boxing.
export function cushion(w, d, h, corner) {
  const ring = (height, inset, radius = corner) =>
    [height * h, w - inset * h, d - inset * h, radius];
  return profile([
    ring(0, .63), ring(.17, .13), ring(.41, .01), ring(.49, .062),
    ring(.535, 0), ring(.78, .12), ring(.91, .43), ring(1, 1.27, corner * .66)
  ], h < .1 ? 2 : 3);
}

// Lathe in a vertical plane. Multiple shoulders catch light on rolled metal.
export function turned(points, segments = 24) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}
