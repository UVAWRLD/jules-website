import * as THREE from 'three';
import * as T from './textures.js';
import { pbr, tileMaterial } from './materials.js';
import { figure, FIG } from './people.js';
import { worldUV, boxMM, wall, hipRoof, hipDetail, monoRoof, monoDetail, gableRoof, pipe, roundTable, parasol, scooter, person, racket, mesh, plasticChair, stool } from './geo.js';

// Club-local plan (metres, x = east, z = south), fitted to the OSM footprint:
//  W  west wing   x[-8.6,-3.6] z[-8.8,-3.2]  1 storey
//  M  main hall   x[-3.6, 4.5] z[-8.8, 7.6], ground floor (+ x[4.5, XT] under T)
//  T  two-storey  x[-0.4, XT]  z[-5.4, 2.0], gable to the east with the sign
//  P  porch       x[ 4.5, 7.0] z[ 2.0, 7.9], under the deep eave of the south wing
const H_M = 3.1, H_W = 2.9, H_U = 2.8;
const XT = 6.0; // east face of the two-storey block: it stands forward, flush with the porch eave

function materials(v) {
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
  const m = {
    roof: pbr('roof', { color: 0xd6c9c1 }), // the pans between the canal tiles, a shade darker
    glass: new THREE.MeshStandardMaterial({ color: 0x24343a, metalness: 0.9, roughness: 0.04, transparent: true, opacity: 0.42, envMapIntensity: 2.2 }),
    dark: std({ color: 0x1d1c1b, roughness: 0.6 }),
    metal: std({ color: 0x8b8f93, metalness: 0.7, roughness: 0.35 }),
    figure: std({ color: 0xe9e3d8, roughness: 0.9 }),
    fabric: std({ color: 0xeee4d2, roughness: 1, side: THREE.DoubleSide }),
    plastic: std({ color: 0xf2f2ee, roughness: 0.5 }),
    rattan: std({ color: 0xb48a5a, roughness: 0.95 }),
    tableTop: std({ color: 0xe6d6bb, roughness: 0.6 }),
    teak: pbr('teak'), // beige teak boards
    skirt: pbr('teak', { color: 0xcbbca9 }), // deck skirting boards, out of the sun so a little darker
    oak: pbr('oak'),
    asphalt: pbr('asphalt'),
    paint: std({ color: 0xf5f3ee, roughness: 0.7 }),
    steel: std({ color: 0xc9ccce, metalness: 0.85, roughness: 0.25 }),
    plinth: pbr('concrete', { color: 0xa39c92 }),
    zinc: std({ color: 0x9a9da0, metalness: 0.75, roughness: 0.4 }),
    tile: tileMaterial(), // canal tiles: the roof map wrapped round each tile, tinted per instance
    pot: std({ color: 0xb5694a, roughness: 0.9 }),
  };
  if (v === 'before') {
    Object.assign(m, {
      wallA: pbr('crepi'), wallB: pbr('crepi'),
      frame: std({ color: 0xf1efe9, roughness: 0.5 }),
      floor: pbr('tiles'),
      terrace: pbr('tiles'),
      paving: pbr('paving'),
      sill: std({ color: 0xe9e1d3, roughness: 0.8 }),
      surround: pbr('render', { color: 0xfffbf4 }),     // painted render band round the windows
      cornice: pbr('crepi', { color: 0xfff8ee }),
      render: pbr('render'),
      fascia: std({ color: 0xefe7da, roughness: 0.8 }),
    });
  } else {
    Object.assign(m, {
      wallA: pbr('concrete'),
      wallB: pbr('stone'),
      frame: pbr('alu', { color: 0xd9d9d9, metalness: 0.65 }),  // alu gris
      floor: m.oak,
      terrace: m.teak,
      sill: pbr('alu', { color: 0xd9d9d9, metalness: 0.65 }),
      cornice: pbr('concrete', { color: 0xf3eee6 }),
      quoin: pbr('concrete', { color: 0xf7f2ea }),             // dressed limestone corners and heads
      lintel: pbr('concrete', { color: 0xf7f2ea }),
      render: pbr('render', { color: 0xfaf7f2 }),
      fascia: pbr('alu', { color: 0xd9d9d9, metalness: 0.65 }),
    });
  }
  return m;
}

// Raised terrace: the floor finish on top with a 2.5 cm nosing all round, a skirting set back under
// it and a shadow line between the two, so it reads as a built deck and not a solid block.
// Teak decks are skirted in horizontal boards; the old tiled porches in render with a band of tile slips.
function deck(m, x0, y0, z0, x1, y1, z1, teak = true) {
  const g = new THREE.Group(), t = 0.045, n = 0.025, gap = 0.016, ys = y1 - t - gap;
  g.add(boxMM(x0, y1 - t, z0, x1, y1, z1, teak ? m.teak : m.terrace));
  g.add(boxMM(x0 + n + 0.01, ys, z0 + n + 0.01, x1 - n - 0.01, y1 - t, z1 - n - 0.01, m.dark));
  g.add(boxMM(x0 + n, y0, z0 + n, x1 - n, ys, z1 - n, teak ? m.skirt : m.render));
  if (!teak) g.add(boxMM(x0 + n - 0.008, ys - 0.1, z0 + n - 0.008, x1 - n + 0.008, ys, z1 - n + 0.008, m.terrace));
  return g;
}

// GLTF props (Poly Haven CC0), cloned; falls back silently when a model is missing.
let PROPS = {};
export function setProps(p) { PROPS = p || {}; }
function prop(key, x, y, z, ry = 0, s = 1) {
  const src = PROPS[key];
  if (!src) return null;
  const o = src.clone(true);
  o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s);
  o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; c.material = c.material.clone(); } });
  return o;
}
// Scanned scooters (Sketchfab): a black Gilera Runner and a mint Vespa, alternating, each turned so
// its front faces -z like the coded scooter it replaces (the fallback while loading fails).
const SCOOTER_MODELS = [['gilera', Math.PI / 2], ['vespa', Math.PI]];
function scooterAt(m, k, color) {
  const [key, yaw] = SCOOTER_MODELS[k % SCOOTER_MODELS.length];
  const o = prop(key, 0, 0, 0, yaw);
  if (!o) return scooter(color, m);
  const g = new THREE.Group();
  g.add(o);
  return g;
}
// Rackets for the pro shop wall: a padel racket (ARTEL_3D, CC BY 4.0) or a tennis racket (shakira.clancy),
// standing head up and centred on the hook, face in the wall's plane.
function racketAt(m, kind, color) {
  const o = kind === 'tennis' ? prop('tennis', 0, 0, 0) : prop('padel', 0, -0.23, 0);
  if (!o) return racket(color, m);
  // the tennis model lies along x with its face width running 0..0.265 m up y: stand it head up, centred on the hook
  if (kind === 'tennis') { o.rotation.set(0, 0, Math.PI / 2); o.position.set(0.1325, 0, 0); }
  const g = new THREE.Group();
  g.add(o);
  return g;
}
function bistro(m, x, y, z, ry = 0) { return prop('bistro', x, y, z, ry) || roundTable(m, x, z, y, { chairs: 2 }); }
// Stools on the side away from `away` (radians, the direction of a railing or wall), so none is
// pushed into it: three seats spread over the opposite 240 degrees.
function highTable(m, x, y, z, away = null) {
  const g = roundTable(m, x, z, y, { r: 0.35, chairs: 0, high: true });
  for (let i = 0; i < 3; i++) {
    const a = away === null ? (i / 3) * Math.PI * 2 + 0.3 : away + Math.PI + (i - 1) * 1.05;
    const st = prop('stool', Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62, -a);
    if (st) g.add(st);
  }
  return g;
}
// Potted plants (Poly Haven CC0): a leafy plant in a terracotta pot, or a succulent in a white
// concrete pot. Each is turned at random so the row doesn't read as copies.
function planter(m, x, y, z, s = 1, kind = 'plant') {
  const g = new THREE.Group();
  const p = kind === 'succulent'
    ? prop('succulent', 0, 0, 0, Math.random() * 6, 4.2 * s)
    : prop('plant', 0, 0, 0, Math.random() * 6, 1.55 * s);
  if (p) g.add(p);
  else { // fallback: a plain pot with a ball of foliage
    const pot = mesh(new THREE.CylinderGeometry(0.3 * s, 0.22 * s, 0.5 * s, 16), m.pot);
    pot.position.y = 0.25 * s;
    const leaf = mesh(new THREE.SphereGeometry(0.38 * s, 12, 10), m.hedge || m.pot);
    leaf.position.y = 0.75 * s;
    g.add(pot, leaf);
  }
  g.position.set(x, y, z);
  return g;
}

export function buildClubhouse(v) {
  const m = materials(v);
  const root = new THREE.Group();
  root.name = `club-${v}`;
  const roofs = new THREE.Group(), upper = new THREE.Group(), interior = new THREE.Group(), outside = new THREE.Group();
  root.add(roofs, upper, interior, outside);

  const after = v === 'after';
  const base = { glass: m.glass, frame: m.frame, frameWidth: after ? 0.05 : 0.09, sill: m.sill, plinth: m.plinth };
  const wA = { ...base, wall: m.wallA, cornice: m.cornice, surround: m.surround };
  const wB = { ...base, wall: m.wallB, quoin: m.quoin, lintel: m.lintel, surround: m.surround };
  const q = (s, e) => ({ ...wB, quoins: [s, e] });

  // --- Massing, read from the site photos and the orthophoto ---------------------
  //  The club house faces EAST, onto the paved square: a two-storey block T with a gable
  //  (sign on its east gable, glazed bays and awnings below), a single-storey north strip,
  //  the west wing, and a hip-roofed south wing whose deep eave covers a raised tiled porch.
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const glazing = { ...wA, cornice: null };

  // W wing (kitchen in the project)
  root.add(wall(-8.6, -8.8, -3.6, -8.8, H_W, q(true, false), [{ a: 1.4, b: 3.4, y0: 1.1, y1: 2.3 }]));
  root.add(wall(-8.6, -3.2, -8.6, -8.8, H_W, q(true, true), [{ a: 1.2, b: 4.4, y0: 0.9, y1: 2.4, mullion: after ? 0 : 1.6 }]));
  root.add(wall(-3.6, -3.2, -8.6, -3.2, H_W, q(false, true), [{ a: 0.8, b: 4.2, y0: 0.9, y1: 2.4, mullion: after ? 0 : 1.7 }]));
  // hall / kitchen partition: glazed in the project (the kitchen is seen behind glass)
  root.add(wall(-3.6, -8.8, -3.6, -3.2, H_W, { ...base, wall: m.wallA, plinth: null }, after ? [{ a: 0.3, b: 5.3, y0: 0.9, y1: 2.6, mullion: 1.25 }] : [{ a: 2.0, b: 3.0, y0: 0, y1: 2.2 }]));

  // M hall, ground floor
  root.add(wall(-3.6, -8.8, 4.5, -8.8, H_M, wA, [{ a: 4.6, b: 6.4, y0: 1.0, y1: 2.3 }]));
  // east: the north strip, then the two-storey block standing forward to XT, then the recessed porch wall
  root.add(wall(4.5, -8.8, 4.5, -5.4, H_M, { ...glazing }, [after ? { a: 0.4, b: 3.0, y0: 0, y1: 2.6, mullion: 1.3 } : { a: 0.4, b: 3.0, y0: 0, y1: 2.45, mullion: 0.87, transom: 2.05 }]));
  root.add(wall(4.5, -5.4, XT, -5.4, H_M, { ...glazing }), wall(XT, 2.0, 4.5, 2.0, H_M, { ...glazing }));
  root.add(wall(XT, -5.4, XT, 2.0, H_M, { ...glazing }, after ? [
    { a: 0.4, b: 7.0, y0: 0, y1: 2.6, mullion: 2.2 },                    // large glazed bays, entrance in the middle
  ] : [
    { a: 0.9, b: 1.9, y0: 0, y1: 2.2 },                                  // door under the small awning (IMG_0988)
    { a: 3.6, b: 4.6, y0: 1.0, y1: 1.9 },
  ]));
  root.add(wall(4.5, 2.0, 4.5, 7.6, H_M, { ...glazing }, after ? [
    { a: 0.6, b: 2.4, y0: 0, y1: 2.45, mullion: 0.9 }, { a: 3.2, b: 5.2, y0: 0.9, y1: 2.2 },
  ] : [
    { a: 0.6, b: 2.0, y0: 0, y1: 2.45, mullion: 0.7 }, { a: 2.6, b: 3.6, y0: 1.0, y1: 1.9 }, { a: 4.2, b: 5.4, y0: 0, y1: 2.3, mullion: 0.6 },
  ]));
  root.add(wall(4.5, 7.6, -3.6, 7.6, H_M, wA, after ? [{ a: 0.5, b: 7.7, y0: 1.95, y1: 2.55, mullion: 1.8 }] : [{ a: 1.0, b: 3.4, y0: 0, y1: 2.5, mullion: 1.2 }, { a: 4.4, b: 7.4, y0: 0.9, y1: 2.4, mullion: 1.0 }]));
  root.add(wall(-3.6, 7.6, -3.6, -3.2, H_M, wA, after ? [{ a: 4.4, b: 8.4, y0: 0.45, y1: 2.6, mullion: 1.33 }] : [{ a: 1.4, b: 3.6, y0: 0.9, y1: 2.4 }, { a: 5.6, b: 7.8, y0: 0.9, y1: 2.4 }]));

  // Floor slabs
  root.add(boxMM(-8.6, -0.25, -8.8, -3.6, 0.05, -3.2, m.floor));
  root.add(boxMM(-3.6, -0.25, -8.8, 4.5, 0.05, 7.6, m.floor), boxMM(4.5, -0.25, -5.4, XT, 0.05, 2.0, m.floor));

  // Gable infills (wedges between flat wall heads and sloping roofs)
  const wedge = (pts, mat, place, grp = root) => {
    const sh = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false });
    const w = mesh(worldUV(g), mat);
    place(w);
    grp.add(w);
  };

  // --- Roofs of the single-storey parts ----------------------------------------
  // west wing: hip roof
  roofs.add(hipRoof(-9.1, -9.3, -3.6, -2.7, H_W, 1.1, m.roof));
  roofs.add(hipDetail(-9.1, -9.3, -3.6, -2.7, H_W, 1.1, m, { genoise: { x0: -8.75, z0: -8.95, x1: -3.6, z1: -3.05 } }));
  // north strip: a lean-to falling north from the two-storey block
  roofs.add(monoRoof(-3.6, -5.4, 5.0, -9.3, H_M + 0.75, H_M, m.roof));
  roofs.add(monoDetail(-3.6, -5.4, 5.0, -9.3, H_M + 0.75, H_M, m));
  for (const x of [-3.6, 4.5]) wedge([[-8.8, H_M], [-5.4, H_M], [-5.4, H_M + 0.62]], m.wallA, (w) => { w.rotation.y = -Math.PI / 2; w.position.set(x + 0.15, 0, 0); });
  // west middle: flat roof terrace behind a parapet, reached from the upper floor
  roofs.add(boxMM(-3.6, H_M - 0.2, -5.4, -0.4, H_M + 0.05, 2.0, m.render));
  roofs.add(boxMM(-3.75, H_M, -5.4, -3.45, H_M + 1.0, 2.15, m.wallA), boxMM(-3.75, H_M + 1.0, -5.4, -3.4, H_M + 1.07, 2.15, m.cornice || m.render));
  // south wing: hip roof whose deep east eave covers the porch
  roofs.add(hipRoof(-4.1, 2.0, 7.1, 8.1, H_M, 1.45, m.roof));
  roofs.add(hipDetail(-4.1, 2.0, 7.1, 8.1, H_M, 1.45, m, { genoise: { x0: -3.75, z0: 2.0, x1: 4.65, z1: 7.75 } }));
  // porch: boarded timber soffit, eave beam, a thick rendered pier, raised terracotta floor and steps
  const soffit = new THREE.MeshStandardMaterial({ color: after ? 0xcfb58f : 0x8a5a36, roughness: 0.7 });
  roofs.add(boxMM(4.65, H_M - 0.12, 2.0, 7.0, H_M - 0.04, 7.95, soffit));
  for (let z = 2.12; z < 7.9; z += 0.16) roofs.add(boxMM(4.65, H_M - 0.135, z, 7.0, H_M - 0.12, z + 0.012, m.dark));
  roofs.add(boxMM(6.7, H_M - 0.42, 2.0, 7.0, H_M - 0.04, 7.95, m.wallA), boxMM(4.65, H_M - 0.42, 7.65, 7.0, H_M - 0.04, 7.95, m.wallA));
  outside.add(boxMM(6.35, 0.35, 7.25, 7.0, H_M - 0.4, 7.9, m.wallA));
  outside.add(deck(m, 4.5, -0.2, 2.0, 7.0, 0.35, 7.9, after));
  outside.add(boxMM(7.0, -0.2, 2.0, 7.45, 0.18, 7.9, m.plinth), boxMM(4.5, -0.2, 7.9, 7.45, 0.18, 8.35, m.plinth));

  // --- Two-storey block T: upper floor and gable (hidden in the interior cut-away) ---
  const uA = { ...(after ? wB : wA), plinth: null, cornice: null }; // project: stone upstairs over concrete = the "mix"
  const up = new THREE.Group();
  const TY = H_M + H_U, TR = 1.35;
  up.add(boxMM(-0.4, H_M - 0.25, -5.4, XT, H_M, 2.0, m.dark));
  const upWalls = [
    wall(-0.4, -5.4, XT, -5.4, H_U, { ...uA, quoins: [true, false] }, [{ a: 1.6, b: 3.0, y0: 0.9, y1: 2.1 }]),
    wall(XT, -5.4, XT, 2.0, H_U, { ...uA, quoins: [true, false] }, [{ a: 0.15, b: 0.75, y0: 0.15, y1: 2.2 }, { a: 5.2, b: 7.1, y0: 0.7, y1: 2.35, mullion: after ? 0 : 0.95 }]),
    wall(XT, 2.0, -0.4, 2.0, H_U, { ...uA, quoins: [true, false] }, [{ a: 2.1, b: 5.3, y0: 0, y1: 2.3, mullion: after ? 1.6 : 1.07 }]),
    wall(-0.4, 2.0, -0.4, -5.4, H_U, { ...uA, quoins: [true, false] }, [{ a: 1.2, b: 2.2, y0: 0, y1: 2.2 }, { a: 4.2, b: 5.6, y0: 0.9, y1: 2.1 }]),
  ];
  upWalls.forEach((w) => { w.position.y += H_M; up.add(w); });
  for (const x of [-0.4, XT]) wedge([[-5.4, TY], [2.0, TY], [-1.7, TY + TR - 0.12]], uA.wall, (w) => { w.rotation.y = -Math.PI / 2; w.position.set(x + 0.15, 0, 0); }, up);
  up.add(gableRoof(-0.85, -5.85, XT + 0.45, 2.45, TY, TR, m, 'x'));
  // juliet balcony on the east gable
  for (let z = -5.22; z <= -4.7; z += 0.09) up.add(boxMM(XT + 0.16, H_M + 0.15, z, XT + 0.19, H_M + 1.05, z + 0.025, after ? m.frame : m.paint));
  up.add(boxMM(XT + 0.13, H_M + 1.02, -5.3, XT + 0.24, H_M + 1.08, -4.6, after ? m.frame : m.paint));
  // chimney at the west end of the ridge
  up.add(boxMM(0.25, TY + 0.6, -2.05, 0.9, TY + TR + 0.9, -1.35, m.wallA));
  up.add(boxMM(0.17, TY + TR + 0.9, -2.13, 0.98, TY + TR + 0.98, -1.27, m.render));
  for (const z of [-1.88, -1.52]) { const pot = mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.28, 12), m.pot); pot.position.set(0.57, TY + TR + 1.12, z); up.add(pot); }
  // TV aerial
  up.add(pipe([V3(1.6, TY + TR, -1.7), V3(1.6, TY + TR + 1.6, -1.7)], m.steel, 0.015));
  up.add(pipe([V3(1.6, TY + TR + 1.3, -2.3), V3(1.6, TY + TR + 1.3, -1.1)], m.steel, 0.01));
  // downpipes off the T gutters
  for (const x of [-0.6, XT + 0.2]) up.add(pipe([V3(x, TY - 0.1, 2.6), V3(x, TY - 0.4, 2.2), V3(x, H_M + 1.0, 2.2)], m.zinc));
  upper.add(up);

  // rainwater: downpipes from the lower gutters
  const dp = (pts) => roofs.add(pipe(pts.map(([x, y, z]) => V3(x, y, z)), m.zinc));
  for (const x of [-3.25, 4.15]) dp([[x, H_M - 0.12, -9.46], [x, H_M - 0.45, -9.0], [x, 0.18, -9.0], [x, 0.06, -9.16]]);
  dp([[-3.3, H_M - 0.12, 8.26], [-3.3, H_M - 0.45, 7.82], [-3.3, 0.18, 7.82], [-3.3, 0.06, 8.0]]);

  // --- Awnings over the east glazed bays (stores bannes) ----------------------
  const awnTex = T.stripeTexture ? T.stripeTexture(after) : null;
  const awnMat = new THREE.MeshStandardMaterial({ color: after ? 0xd9d6cf : 0xffffff, map: awnTex, roughness: 0.95, side: THREE.DoubleSide });
  const awnings = after ? [[-8.4, -5.6, 2.6, 4.5], [-5.1, 1.7, 2.6, XT]] : [[-8.5, -5.5, 2.3, 4.5], [-4.6, -3.4, 1.1, XT]];
  for (const [z0, z1, d, xw] of awnings) {
    const x0 = xw + 0.15, y = 2.8;
    roofs.add(monoRoof(x0, z0, x0 + d, z1, y, y - d * 0.2, awnMat, 'x'));
    outside.add(boxMM(x0, y - 0.1, z0, x0 + 0.15, y + 0.07, z1, after ? m.frame : m.metal));
    for (let z = z0 + 0.05; z < z1 - 0.1; z += 0.35) outside.add(boxMM(x0 - 0.02 + d, y - d * 0.2 - 0.25, z, x0 + 0.02 + d, y - d * 0.2, Math.min(z + 0.3, z1), awnMat)); // scalloped valance
  }
  { // wall lamp by the door
    const lamp = mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.26, 12), m.dark); lamp.position.set(XT + 0.18, 2.15, -3.1); outside.add(lamp); }

  // --- Sign on the east gable ------------------------------------------------------
  {
    const tex = after
      ? T.signTexture([['TC BANDOL PADEL HORIZON', 118, 96, 22], ['PADEL & TENNIS', 50, 196, 26]])
      : T.signTexture([['Tennis Club', 120, 100, 0], ['de Bandol', 120, 210, 0]], { width: 1024, height: 320, color: '#f2efe8', bg: '#5f6366', logo: '#a5c838' });
    const w = after ? 3.6 : 3.2, hgt = after ? 0.5 : 1.0;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(w, hgt),
      after
        ? new THREE.MeshStandardMaterial({ map: tex, transparent: true, emissive: 0xffe2c2, emissiveMap: tex, emissiveIntensity: 0.9, roughness: 0.4, metalness: 0.3, depthWrite: false })
        : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })
    );
    sign.position.set(XT + 0.17, H_M + (after ? 0.75 : 0.5), after ? -2.4 : -2.8);
    sign.rotation.y = Math.PI / 2;
    sign.name = 'sign';
    up.add(sign);
  }

  // --- West covered porch (IMG_0993): tiled lean-to on a timber soffit, terracotta floor ---
  roofs.add(monoRoof(-8.9, -3.2, -3.6, 1.9, H_W - 0.12, 2.3, m.roof));
  roofs.add(monoDetail(-8.9, -3.2, -3.6, 1.9, H_W - 0.12, 2.3, m));
  roofs.add(boxMM(-8.6, 2.15, -3.2, -3.6, 2.22, 1.6, soffit));
  outside.add(deck(m, -8.6, -0.2, -3.2, -3.6, 0.12, 1.6, after));
  for (const x of [-8.45, -3.85]) outside.add(boxMM(x - 0.17, 0.12, 1.25, x + 0.17, 2.18, 1.6, m.wallA));
  { const ac = new THREE.Group(); // outdoor AC unit on the wing wall
    ac.add(boxMM(-0.45, 0, 0, 0.45, 0.62, 0.3, m.paint));
    const fan = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 24), m.dark); fan.rotation.x = Math.PI / 2; fan.position.set(-0.08, 0.31, 0.31); ac.add(fan);
    ac.position.set(-5.2, 1.4, -3.05); outside.add(ac); }

  // --- Terraces --------------------------------------------------------------
  const FLOOR_SIDE = [-3.6, 8.0, 8.6, 14.6]; // south side terrace, along the south wing
  if (after) {
    const glassRail = new THREE.MeshStandardMaterial({ color: 0xbfd6d8, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.2 });
    const rail = (x0, z0, x1, z1, y) => { outside.add(boxMM(x0, y, z0, x1, y + 1.0, z1, glassRail)); outside.add(boxMM(x0 - 0.03, y + 0.98, z0 - 0.03, x1 + 0.03, y + 1.04, z1 + 0.03, m.frame)); };
    // Front: a wider teak deck on the square, in front of the glazed bays, restaurant tables + mange-debout
    outside.add(deck(m, 4.6, -0.3, -8.6, 13.2, 0.3, -5.4), deck(m, XT, -0.3, -5.4, 13.2, 0.3, 1.95));
    rail(13.15, -8.6, 13.2, -3.2, 0.3); rail(13.15, -0.2, 13.2, 1.95, 0.3); rail(4.6, -8.65, 13.2, -8.6, 0.3);
    outside.add(boxMM(13.2, -0.2, -3.2, 14.2, 0.15, -0.2, m.plinth)); // steps up from the square
    for (const [x, z, r] of [[8.3, -6.9, 0.2], [8.3, 0.4, -0.3], [10.6, -5.0, 0.6], [10.6, -1.2, 0], [8.3, -3.3, 0.9]])
      outside.add(bistro(m, x, 0.3, z, r));
    for (const z of [-7.6, -5.6, 0.8]) outside.add(highTable(m, 12.45, 0.3, z, 0)); // stools turned away from the glass rail (east, +x)
    outside.add(parasol(m, 10.6, -7.4, 0.3), parasol(m, 10.6, 1.0, 0.3));
    for (const [x, z] of [[12.65, -8.25], [12.6, -2.6], [12.7, 1.62]]) outside.add(planter(m, x, 0.3, z, 0.8));
    for (const [x, z] of [[6.55, -5.0], [6.55, 1.55]]) outside.add(planter(m, x, 0.3, z, 0.9, 'succulent')); // either side of the glazing

    // Side (south): teak deck under a long louvred aluminium pergola
    const [sx0, sz0, sx1, sz1] = FLOOR_SIDE;
    outside.add(deck(m, sx0, -0.3, sz0, sx1, 0.28, sz1));
    for (const x of [sx0 + 0.15, (sx0 + sx1) / 2, sx1 - 0.15]) outside.add(boxMM(x - 0.1, 0.28, sz1 - 0.4, x + 0.1, 2.75, sz1 - 0.2, m.frame));
    outside.add(boxMM(sx0, 2.62, sz1 - 0.42, sx1, 2.82, sz1 - 0.2, m.frame));
    outside.add(boxMM(sx0, 2.62, sz0, sx1, 2.82, sz0 + 0.2, m.frame));
    for (const x of [sx0, sx1 - 0.2]) outside.add(boxMM(x, 2.62, sz0, x + 0.2, 2.82, sz1 - 0.2, m.frame));
    for (let x = sx0 + 0.3; x < sx1 - 0.2; x += 0.28) { const s = boxMM(x, 2.68, sz0 + 0.2, x + 0.18, 2.72, sz1 - 0.42, m.frame); s.castShadow = true; outside.add(s); }
    for (const [x, z, r] of [[-1.6, 10.2, 0], [1.4, 10.2, 0.5], [4.4, 10.2, -0.4], [-1.6, 12.8, 0.2], [1.4, 12.8, -0.2], [4.4, 12.8, 0.7], [7.2, 11.5, 0.3]])
      outside.add(bistro(m, x, 0.28, z, r));
    for (const x of [sx0 + 0.5, sx1 - 0.5]) {
      outside.add(boxMM(x - 0.35, 0.28, sz1 - 1.3, x + 0.35, 0.9, sz1 - 0.6, m.wallB));
      const crown = mesh(new THREE.IcosahedronGeometry(0.6, 1), new THREE.MeshStandardMaterial({ color: 0x7d8a5a, roughness: 1, flatShading: true }));
      crown.position.set(x, 1.8, sz1 - 0.95); crown.scale.set(1, 0.8, 1);
      outside.add(crown, boxMM(x - 0.04, 0.9, sz1 - 0.99, x + 0.04, 1.5, sz1 - 0.91, m.dark));
    }

    // Terrace under the pines (IMG_0991), placed by the client: 10 x 9.6 m against the side
    // terrace, square to the building, tables looking south into the pines.
    const PINS = { x: 3.58, z: 19.48, w: 10, d: 9.6 };
    const px0 = PINS.x - PINS.w / 2, pz0 = PINS.z - PINS.d / 2, px1 = PINS.x + PINS.w / 2, pz1 = PINS.z + PINS.d / 2;
    outside.add(deck(m, px0, -0.3, pz0, px1, 0.3, pz1));
    for (const [u, v, r] of [[-2.8, -2.6, 0], [0.4, -2.6, 0.6], [3.4, -2.6, -0.4], [-2.8, 0.8, -0.5], [0.4, 0.8, 0.2], [3.4, 0.8, 0.9], [-1.2, 3.5, -0.3], [2.0, 3.5, 0.4]])
      outside.add(bistro(m, PINS.x + u, 0.3, PINS.z + v, r));
    for (const [x, z] of [[px0 + 0.5, pz0 + 0.5], [px1 - 0.5, pz0 + 0.5], [px0 + 0.5, pz1 - 0.5], [px1 - 0.5, pz1 - 0.5]]) outside.add(planter(m, x, 0.3, z, 0.9));

    // Scooter parking (IMG_0990), placed by the client: 11.2 x 5.2 m turned a quarter, so the
    // 10 bays run north-south with the aisle on the east side.
    const LOT = { x: 1.19, z: 31.46, w: 11.2, d: 5.2 };
    const lx0 = LOT.x - LOT.d / 2, lx1 = LOT.x + LOT.d / 2, lz0 = LOT.z - LOT.w / 2, lz1 = LOT.z + LOT.w / 2;
    outside.add(boxMM(lx0, -0.2, lz0, lx1, 0.03, lz1, m.asphalt));
    const bayX0 = lx0 + 0.4, bayX1 = lx1 - 2.2; // bay depth, then a 2.2 m aisle
    for (let k = 0; k <= 10; k++) { const z = lz0 + 0.6 + k * 1.0; outside.add(boxMM(bayX0, 0.03, z - 0.04, bayX1, 0.045, z + 0.04, m.paint)); }
    outside.add(boxMM(bayX0 - 0.08, 0.03, lz0 + 0.56, bayX0, 0.045, lz1 - 0.56, m.paint));
    const colors = [0xf2f2f2, 0x222222, 0xc8262a, 0xf2f2f2, 0x1f3a5a, 0x222222, 0xd8d2c4, 0xf2f2f2];
    [0, 1, 2, 4, 5, 6, 8, 9].forEach((b, k) => {
      const s = scooterAt(m, k, colors[k]);
      s.position.set((bayX0 + bayX1) / 2, 0.03, lz0 + 1.1 + b * 1.0);
      s.rotation.y = Math.PI / 2;
      outside.add(s);
    });

    people(outside, [
      [FIG.waiter, 9.4, 0.3, -2.2], [FIG.couple, 8.4, 0.3, -5.7], [FIG.dress, 12.2, 0.3, -6.6],
      [FIG.coffee, 12.0, 0.3, 0.0], [FIG.padel, 2.8, 0.28, 11.4], [FIG.dress, 2.4, 0.3, 18.5],
      [FIG.waiter, 5.6, 0.3, 21.7], [FIG.tennis, 2.7, 0.03, 30.5], [FIG.junior, 14.4, 0.0, -1.6],
    ]);
  } else {
    // Existing front (IMG_0988): sofas in the porch, artificial turf terrace with black high tables to the north
    outside.add(boxMM(4.7, 0, -9.0, 12.4, 0.05, -5.4, new THREE.MeshStandardMaterial({ color: 0x4f7d3c, roughness: 1 })), boxMM(XT + 0.2, 0, -5.4, 12.4, 0.05, -5.0, new THREE.MeshStandardMaterial({ color: 0x4f7d3c, roughness: 1 })));
    const black = { ...m, rattan: m.dark, tableTop: m.dark };
    for (const [x, z] of [[6.4, -7.6], [8.8, -7.6], [11.2, -7.2], [9.0, -5.6], [11.4, -5.2]]) outside.add(roundTable(black, x, z, 0.05, { r: 0.4, chairs: 3, high: true }));
    for (const [z0, z1] of [[2.6, 4.2], [5.0, 6.6]]) { // two white sofas
      outside.add(boxMM(4.75, 0.35, z0, 5.45, 0.75, z1, m.paint), boxMM(4.6, 0.35, z0, 4.78, 1.1, z1, m.paint));
    }
    outside.add(parasol(m, 12.6, -1.8, 0));
    // Existing side terrace (IMG_0989): crazy paving under a fabric awning
    const [sx0, sz0, sx1, sz1] = FLOOR_SIDE;
    outside.add(boxMM(sx0, -0.3, sz0, sx1 - 1.5, 0.08, sz1 - 1.2, m.paving));
    outside.add(monoRoof(sx0, sz0, sx1 - 1.5, sz1 - 1.4, 2.75, 2.35, m.fabric));
    for (const x of [sx0 + 0.2, 2.2, sx1 - 1.8]) outside.add(boxMM(x - 0.05, 0.08, sz1 - 1.55, x + 0.05, 2.4, sz1 - 1.45, m.plastic));
    for (const [x, z] of [[-1.2, 10.4], [2.0, 10.6], [5.0, 10.4]]) outside.add(roundTable({ ...m, rattan: m.metal, tableTop: m.metal }, x, z, 0.08, { chairs: 2 }));
    // Scooters left anywhere under the pines (IMG_0990, IMG_0991, IMG_0995)
    const colors = [0xf2f2f2, 0x222222, 0xc8262a, 0x222222, 0xf2f2f2, 0x1f3a5a, 0xd8d2c4];
    const spots = [[-4.6, 18.4, 0.4], [-2.2, 19.6, 1.9], [0.6, 17.6, -0.7], [2.4, 21.6, 2.8], [5.6, 24.4, 1.2], [8.8, 27.2, 0.1], [4.0, 30.5, -1.1]];
    spots.forEach(([x, z, r], k) => { const s = scooterAt(m, k + 1, colors[k]); s.position.set(x, 0, z); s.rotation.y = r; outside.add(s); });
    people(outside, [[FIG.coffee, 6.0, 0.35, 3.2], [FIG.couple, 9.6, 0.05, -5.8], [FIG.couple, 1.5, 0.08, 11.6], [FIG.tennis, 1.2, 0, 22.5]]);
  }

  // --- Interior (project only) -----------------------------------------------
  if (after) buildInterior(interior, m);
  interior.visible = after;

  root.traverse((o) => { if (o.isMesh && o.userData.glass) { o.castShadow = false; o.receiveShadow = false; } });
  return { root, roofs, upper, interior, materials: m };
}

function people(g, list) {
  for (const [i, x, y, z] of list) { const f = figure(i, x, y, z); if (f) g.add(f); }
}

function buildInterior(g, m) {
  // Entering through the middle of the east glazing (under the sign), facing west:
  // curved reception bar on the left (south), pro shop on the south wall,
  // restaurant at the back on the right (north-west), kitchen behind glass in the west wing.
  const R = 1.8, r = 1.25;
  const a0 = (3 * Math.PI) / 4, a1 = (3 * Math.PI) / 2;
  const ring = (ro, ri) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, ro, a0, a1, false);
    s.absarc(0, 0, ri, a1, a0, true);
    return s;
  };
  const bg = new THREE.Group();
  const body = new THREE.ExtrudeGeometry(ring(R, r), { depth: 1.02, bevelEnabled: false, curveSegments: 40 });
  body.rotateX(-Math.PI / 2);
  const bar = mesh(body, new THREE.MeshStandardMaterial({ color: 0xd8c09a, roughness: 0.55 }));
  bar.position.y = 0.05;
  const topG = new THREE.ExtrudeGeometry(ring(R + 0.08, r - 0.05), { depth: 0.05, bevelEnabled: false, curveSegments: 40 });
  topG.rotateX(-Math.PI / 2);
  const top = mesh(topG, new THREE.MeshStandardMaterial({ color: 0xefe6d6, roughness: 0.35 }));
  top.position.y = 1.07;
  const label = T.signTexture([['TC BANDOL', 150, 128, 30]], { width: 2048, height: 256, color: '#3b2f22' });
  label.wrapS = THREE.ClampToEdgeWrapping;
  const lab = new THREE.Mesh(
    new THREE.CylinderGeometry(R + 0.012, R + 0.012, 0.32, 48, 1, true, (5 * Math.PI) / 4, (3 * Math.PI) / 4),
    new THREE.MeshStandardMaterial({ map: label, transparent: true, roughness: 0.5, depthWrite: false })
  );
  lab.position.y = 0.62;
  const screen = boxMM(-0.04, 0, -0.27, 0.04, 0.34, 0.27, m.dark);
  screen.position.set(-1.25, 1.14, -0.2);
  screen.rotation.y = -0.5;
  bg.add(bar, top, lab, screen);
  bg.position.set(2.3, 0, 5.5);
  bg.rotation.y = -Math.PI / 2; // convex face to the north, towards whoever walks in
  g.add(bg);
  people(g, [[FIG.coffee, 2.9, 0.05, 6.1]]);

  // Pro shop: the south wall, oak slats under the clerestory, rackets, apparel rail, stringing machine
  g.add(boxMM(-3.35, 0.05, 7.36, 0.2, 1.9, 7.44, m.oak));
  for (let x = -3.3; x < 0.16; x += 0.08) g.add(boxMM(x, 0.05, 7.3, x + 0.045, 1.9, 7.36, m.rattan)); // thin oak battens, 3.5 cm apart
  const rc = [0xff6a2b, 0x1e1e1e, 0x2b6cb0, 0xe8e2d6, 0x1f8a5b, 0xd8b23a];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) {
    const rk = racketAt(m, j ? 'padel' : 'tennis', rc[(i + j * 2) % rc.length]);
    rk.position.set(-2.4 + i * 0.6, j ? 1.56 : 0.9, 7.24);
    rk.rotation.y = Math.PI;
    g.add(rk);
  }
  g.add(boxMM(-3.36, 1.75, 3.6, -3.3, 1.78, 6.6, m.metal));
  const shirt = [0xf4f1ea, 0x1f2b3a, 0xff6a2b, 0x8aa39b, 0xf4f1ea, 0x2b2b2b, 0xd8c7a6];
  for (let k = 0; k < 8; k++) {
    const s = boxMM(-0.03, -0.62, -0.24, 0.03, 0, 0.24, new THREE.MeshStandardMaterial({ color: shirt[k % shirt.length], roughness: 1 }));
    s.position.set(-3.2, 1.72, 3.85 + k * 0.36);
    s.rotation.y = 0.5;
    g.add(s);
  }
  const sm = new THREE.Group();
  sm.add(boxMM(-0.25, 0, -0.25, 0.25, 0.08, 0.25, m.metal));
  sm.add(boxMM(-0.05, 0.08, -0.05, 0.05, 0.95, 0.05, m.metal));
  const turntable = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 28), m.steel);
  turntable.position.y = 0.98;
  const arm = boxMM(-0.45, 1.0, -0.03, 0.45, 1.06, 0.03, m.dark);
  sm.add(turntable, arm);
  sm.position.set(-2.8, 0.05, 6.7);
  g.add(sm);

  // Restaurant, at the back on the right
  for (const x of [-2.5, -0.2]) for (const z of [-7.5, -5.3, -3.1, -0.9]) g.add(bistro(m, x, 0.05, z, (x + z) % 1.2));
  // Kitchen in the west wing, seen through the glazed partition
  g.add(boxMM(-8.3, 0.05, -8.55, -4.1, 0.92, -7.9, m.steel));
  g.add(boxMM(-8.3, 2.1, -8.55, -5.6, 2.45, -7.7, m.steel));
  g.add(boxMM(-7.2, 0.05, -6.3, -4.9, 0.92, -5.4, m.steel));
  people(g, [[FIG.waiter, -6.1, 0.05, -4.6], [FIG.dress, -1.3, 0.05, -4.2], [FIG.couple, 1.2, 0.05, -6.8]]);

  const lamp = new THREE.PointLight(0xffc89a, 6, 9, 1.6);
  lamp.position.set(-0.2, 2.6, -2.0);
  g.add(lamp);
}
