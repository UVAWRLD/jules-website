// The tarmac walks between the courts (Jules, 22 Dec), carried on from the drive.
// They are painted into the ground itself, so there is no slab and no edge to hide.
import * as THREE from 'three';

// Centre lines in world metres, with half the width.
const ROUTES = [
  // out of the drive, behind the first courts, past the cabanon and down to the padel by the sea
  { half: 1.75, line: [[-50.6, -9], [-50, -4], [-47.2, -.4], [-42.5, .5], [-36, .3], [-28, .2], [-20, .4], [-10, .8], [-3, 1.4], [.4, 4.4], [.8, 10], [.4, 17], [.6, 24], [3.4, 30.8], [9.2, 36.6], [14.6, 41.4], [21, 47.6], [26.2, 52.8]] },
  // up between the two groups of tennis courts
  { half: 1.75, line: [[.7, 9], [.7, 3], [.8, -3], [1, -11], [1.4, -20], [1.7, -30], [2.1, -40.5]] },
  // along the end of the tennis courts and round the padel by the houses
  { half: 1.35, line: [[1.2, 27.2], [5.4, 30], [14, 30.2], [21.6, 29.9], [25.9, 31.3], [33, 38], [39.6, 44.4]] },
];
// The drive in front of the club house (project.js lays it), pulled in a little: the walks join it in one surface.
export const DRIVE = [[-53, -35.75], [-44, -36.2], [-44, -20], [-46.5, -11], [-49, 1.3], [-54.6, 1.3], [-53.1, -6.2], [-53.1, -19.3]];
const X0 = -60, Z0 = -48, SIZE = 112, REACH = 2, CELL = .125, MOUTH = 3.2;

function inDrive(x, z) {
  let d = Infinity, inside = false;
  for (let i = 0, j = DRIVE.length - 1; i < DRIVE.length; j = i++) {
    const [ax, az] = DRIVE[j], [bx, bz] = DRIVE[i], u = bx - ax, v = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * u + (z - az) * v) / (u * u + v * v)));
    d = Math.min(d, Math.hypot(x - ax - u * t, z - az - v * t));
    if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside ? d : -d;
}
// Two surfaces that meet open into each other with a rounded mouth.
const join = (a, b) => { const h = Math.max(MOUTH - Math.abs(a - b), 0) / MOUTH, m = Math.max(a, b); return m > -MOUTH ? m + h * h * MOUTH * .25 * Math.min(1, (Math.min(a, b) + MOUTH) / MOUTH) : m; };

const paths = ROUTES.map(({ half, line }) => {
  const curve = new THREE.CatmullRomCurve3(line.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  return { half, pts: curve.getSpacedPoints(Math.ceil(curve.getLength() / .5)) };
});

/** Each walk near a point: metres inside its edge (negative outside) and where along it. */
function near(x, z, visit) {
  for (const p of paths) {
    let best = -Infinity, at = 0;
    for (let i = 1; i < p.pts.length; i++) {
      const a = p.pts[i - 1], b = p.pts[i];
      if (Math.abs(x - a.x) > p.half + 4.4 || Math.abs(z - a.z) > p.half + 4.4) continue;
      const u = b.x - a.x, v = b.z - a.z, t = Math.min(1, Math.max(0, ((x - a.x) * u + (z - a.z) * v) / (u * u + v * v)));
      const d = p.half - Math.hypot(x - a.x - u * t, z - a.z - v * t);
      if (d > best) { best = d; at = i - 1 + t; }
    }
    if (best > -4) visit(best, p, at);
  }
}
export function tarmacAt(x, z) {
  let best = -9;
  near(x, z, (d) => { best = best === -9 ? d : join(best, d); });
  return best === -9 ? -REACH : Math.max(-REACH, join(best, inDrive(x, z)));
}

/** Give each walk an even fall of its own, from the ground it crosses. */
export function gradeWalks(heightAt) {
  for (const p of paths) {
    const raw = p.pts.map((q) => heightAt(q.x, q.z)), n = raw.length;
    p.level = raw.map((_, i) => { let s = 0, w = 0; for (let k = -12; k <= 12; k++) { const g = 13 - Math.abs(k); s += g * raw[Math.min(n - 1, Math.max(0, i + k))]; w += g; } return s / w; });
  }
}
/** The ground across a walk is level from side to side, then eases into what is there. */
export function walkHeight(x, z, h) {
  let sum = 0, level = 0, most = 0;
  near(x, z, (d, p, at) => {
    if (!p.level) return;
    const w = THREE.MathUtils.smoothstep(d, -2.6, -.3), i = Math.min(p.level.length - 2, Math.floor(at)), g = w / (1.02 - w);
    sum += g; level += g * THREE.MathUtils.lerp(p.level[i], p.level[i + 1], at - i); most = Math.max(most, w);
  });
  return most ? THREE.MathUtils.lerp(h, level / sum, most) : h;
}

export function tarmacMap() {
  const n = SIZE / CELL, data = new Uint8Array(n * n), seen = new Uint8Array(n * n), r = 4.4;
  // Only the cells around the walks need measuring.
  for (const { half, pts } of paths) for (let i = 0; i < pts.length; i += 2) {
    const at = (w, o) => Math.min(n - 1, Math.max(0, Math.round((w - o) / CELL))), k = half + r;
    for (let z = at(pts[i].z - k, Z0); z <= at(pts[i].z + k, Z0); z++) seen.fill(1, z * n + at(pts[i].x - k, X0), z * n + at(pts[i].x + k, X0) + 1);
  }
  for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) if (seen[j * n + k])
    data[j * n + k] = Math.round((Math.min(REACH, tarmacAt(X0 + (k + .5) * CELL, Z0 + (j + .5) * CELL)) / REACH * .5 + .5) * 255);
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Where the drive was once dug up and sealed again: on the forecourt, in the patch's own turned axes.
const MEND = (() => { const x = -49.5, z = -10.5; return `vec2(${(.95 * x - .31 * z).toFixed(2)}, ${(.31 * x + .95 * z).toFixed(2)})`; })();

// `lane` is how much of this pixel is tarmac. Edges crumble a little and gather sand.
export const TARMAC_PAINT = `
        vec2 laneUv = (vW.xz - vec2(${X0}., ${Z0}.)) / ${SIZE}.;
        float laneIn = (texture2D(uTarmac, laneUv).r - .5) * ${(REACH * 2).toFixed(1)};
        if (min(min(laneUv.x, laneUv.y), 1. - max(laneUv.x, laneUv.y)) < 0.) laneIn = -${REACH}.;
        // The edge wanders a hand's width and is nibbled at the scale of the stones, like the drive's.
        float laneRag = (tNoise(vW.xz * .9 + 2.) - .5) * .2 + ((tNoise(vW.xz * 7.3 + 4.) - .5) * .09 + (tNoise(vW.xz * 34.) - .5) * .07) * near_w;
        float lane = smoothstep(-aa, aa, laneIn + laneRag) * uGrade;
        if (lane > .001) {
          vec2 ta = vW.xz / 1.6, tb = mat2(.788, .616, -.616, .788) * ta + .31;
          vec2 tax = dFdx(ta), tay = dFdy(ta), tbx = dFdx(tb), tby = dFdy(tb);
          float turnover = smoothstep(.35, .65, tNoise(vW.xz * .31 + 3.));
          vec3 pitch = mix(textureGrad(uAsphalt, ta, tax, tay).rgb, textureGrad(uAsphalt, tb, tbx, tby).rgb, turnover) * vec3(1.02, .985, .965);
          pitch *= (.84 + .2 * tNoise(vW.xz * .4 + 7.) + .12 * tNoise(vW.xz * 1.3 + 1.)) * (1. - .16 * smoothstep(.3, .0, laneIn));
          // Years of cars: tyre lines either side of the crown, hairline cracks, a sealed repair, drips of oil.
          pitch *= 1. - .06 * smoothstep(.16, .0, abs(abs(laneIn - 1.75) - .55)) * tNoise(vW.xz * .5 + 5.);
          vec2 mend = abs((mat2(.95, .31, -.31, .95) * (vW.xz + (tNoise(vW.xz * 5.) - .5) * .05)) - ${MEND}) - vec2(1.15, .62);
          float seal = max(mend.x, mend.y);
          pitch *= 1. - .1 * (1. - smoothstep(-aa, aa, seal)) - .14 * (1. - smoothstep(.02, .02 + aa, abs(seal))) * near_w;
          pitch *= 1. - .22 * wCrack(vW.xz, 2., .48, .004) - .17 * wSpot(vW.xz, 2.3, .64, .07) * near_w;
          float sand = (1. - smoothstep(.0, .2, laneIn + laneRag)) * .4 + .07 * smoothstep(.6, .9, tNoise(vW.xz * .9 + 11.));
          tex = mix(tex, mix(pitch, vec3(.36, .285, .205) * (.6 + dot(pitch, vec3(1.))), sand), lane);
        }`;
