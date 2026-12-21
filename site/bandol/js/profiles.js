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
export function cushion(w, d, h, corner, phase = 0) {
  const ring = (height, inset, radius = corner) =>
    [height * h, w - inset * h, d - inset * h, radius];
  const geo = profile([
    ring(0, .63), ring(.17, .13), ring(.41, .01), ring(.47, .062),
    ring(.495, -.012), ring(.521, -.015), ring(.547, .054),
    ring(.78, .12), ring(.91, .43), ring(.985, 1.1, corner * .7),
    ring(1, 1.46, corner * .62)
  ], h < .1 ? 2 : 4);
  // Ease the filling below the welt and sink the centre of the top panel.
  // Use the same seed on every load so the baked contact stays registered.
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), t = p.getY(i) / h;
    const ease = Math.sin(phase + x*21 + z*15) * .016 + Math.sin(phase + x*47 - z*38) * .008;
    const sink = Math.exp(-11 * ((x/w)**2 + (z/d)**2)) * (.09 + .023*Math.sin(phase));
    p.setY(i, h * (t + ease*t - sink*t**3));
    uv.setXY(i, x + .137*phase, z + .173*phase + .48*h*Math.sin(Math.PI*t));
  }
  geo.computeVertexNormals();
  return geo;
}

// Lathe in a vertical plane. Multiple shoulders catch light on rolled metal.
export function turned(points, segments = 24) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}
