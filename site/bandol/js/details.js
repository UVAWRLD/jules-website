import * as THREE from 'three';
import { turned, cushion } from './profiles.js';

// The small things that make the club look used: tables laid, desks at work, stock on the shelves.
// Decoration only, none of it is in the project description. Positions follow the furniture in
// project.js; every shape is made once and shared, so merge.js draws each kind in one go.

const PI = Math.PI, turn = PI / 2;
const lathe = (pts, n = 14) => turned(pts, n);
const shapes = {
  plate: lathe([[0, .004], [.07, .004], [.082, .008], [.125, .018], [.128, .021], [.122, .021], [.08, .012], [0, .009]], 22),
  saucer: lathe([[0, .003], [.045, .003], [.073, .012], [.074, .015], [.045, .008], [0, .007]], 18),
  cup: lathe([[0, .01], [.02, .01], [.028, .018], [.037, .045], [.04, .066], [.037, .066], [.034, .045], [.028, .054], [0, .054]]),
  glass: lathe([[0, 0], [.028, 0], [.031, .006], [.036, .118], [.034, .118], [.03, .012], [0, .012]]),
  drink: lathe([[0, .013], [.029, .013], [.0325, .086], [0, .086]]),
  carafe: lathe([[0, 0], [.044, 0], [.049, .008], [.05, .12], [.043, .165], [.024, .205], [.024, .232], [.033, .252], [.03, .252], [.021, .23], [.021, .206], [.04, .165], [.046, .12], [.045, .012], [0, .012]], 18),
  water: lathe([[0, .013], [.044, .013], [.045, .12], [.04, .155], [0, .155]], 16),
  bowl: lathe([[0, .004], [.045, .004], [.05, .012], [.1, .05], [.122, .085], [.117, .086], [.094, .054], [.04, .02], [0, .018]], 22),
  ball: new THREE.SphereGeometry(.0335, 10, 7),
  fruit: new THREE.SphereGeometry(.036, 10, 7),
  bulb: new THREE.SphereGeometry(.024, 8, 6),
  bin: lathe([[0, 0], [.105, 0], [.11, .006], [.137, .33], [.142, .338], [.132, .338], [.104, .02], [0, .02]], 20),
  towel: cushion(.3, .24, .07, .03, 1),
  bag: cushion(.56, .27, .29, .1, 2),
};

const kit = ({ add, box, disc, line, group }, m) => {
  const at = (g, shape, mat, x, y, z, a = 0) => add(g, shapes[shape], mat, x, y, z, a);
  const coffee = (g, x, y, z) => { at(g, 'saucer', m.porcelain, x, y, z); at(g, 'cup', m.porcelain, x, y, z); disc(g, m.wood, x + .055, y + .013, z, .005, .003, .005, 6); };
  const glass = (g, x, y, z, fill) => { if (fill) at(g, 'drink', fill, x, y, z); at(g, 'glass', m.glass, x, y, z); };
  const carafe = (g, x, y, z) => { at(g, 'carafe', m.glass, x, y, z); at(g, 'water', m.edge, x, y, z); };
  const menu = (g, x, y, z, a) => { const c = group(g, x, y, z, a); box(c, m.oak, 0, 0, 0, .1, .02, .05); box(c, m.paper, 0, .018, 0, .1, .15, .004); for (let i = 0; i < 5; i++) box(c, m.trim, 0, .045 + i * .02, .003, .066, .004, .001); };
  const paper = (g, x, y, z, a = 0, n = 1) => { const c = group(g, x, y, z, a); for (let i = 0; i < n; i++) box(c, m.paper, (i % 2) * .004, i * .003, 0, .21, .0025, .297).rotation.y = (i % 3 - 1) * .03; };
  const pen = (g, mat, x, y, z, a) => line(g, mat, [x - .07 * Math.cos(a), y + .005, z - .07 * Math.sin(a)], [x + .07 * Math.cos(a), y + .005, z + .07 * Math.sin(a)], .004);
  const books = (g, x, y, z, a, list) => { const c = group(g, x, y, z, a); let h = 0; list.forEach((mat, i) => { const w = .27 - i * .025; box(c, mat, 0, h, 0, w, .026, w * .74).rotation.y = (i % 2 ? -1 : 1) * .07; h += .026; }); };
  const bowl = (g, x, y, z, mats) => { at(g, 'bowl', m.porcelain, x, y, z); [[0, 0], [.05, .02], [-.045, .025], [.005, -.05], [.01, .055]].forEach(([u, v], i) => at(g, 'fruit', mats[i % mats.length], x + u, y + (i ? .066 : .1), z + v)); };
  const tube = (g, mat, x, y, z) => { disc(g, mat, x, y, z, .038, .19, .038, 12); disc(g, m.black, x, y + .19, z, .039, .012, .039, 12); };
  const place = (g, x, y, z, a) => { const c = group(g, x, y, z, a); at(c, 'plate', m.porcelain, 0, 0, 0); box(c, m.linen, -.18, .001, 0, .07, .008, .17); line(c, m.steel, [-.18, .012, -.085], [-.18, .012, .085], .005); line(c, m.steel, [.165, .005, -.09], [.165, .005, .09], .005); glass(c, .12, 0, -.15); };
  return { at, coffee, glass, carafe, menu, paper, pen, books, bowl, tube, place };
};

// Rooms, in the drawing's axes. `interior` is the ground floor, `upper` the rooms upstairs.
export function rooms(interior, upper, m, h) {
  const { box, disc, line, group } = h, k = kit(h, m), g = interior, u = upper;
  // Lounge table and a standing lamp behind the sofa.
  k.books(g, 3.02, .38, 11.07, .3, [m.navy, m.paper, m.clay]);
  k.bowl(g, 3.72, .38, 10.96, [m.lime]);
  k.coffee(g, 3.38, .38, 11.19);
  disc(g, m.trim, 4.84, .003, 12.38, .15, .018, .155, 24); line(g, m.trim, [4.84, .02, 12.38], [4.84, 1.42, 12.38], .011);
  disc(g, m.linen, 4.84, 1.38, 12.38, .15, .27, .2, 24);
  // Counter: menus, a tray of clean glasses, coffee machine and cups on the return.
  k.menu(g, 10.36, 1.04, 10.12, -turn); k.menu(g, 10.36, 1.04, 11.2, -turn);
  box(g, m.black, 10.64, 1.04, 10.93, .24, .012, .3, .005);
  for (let i = 0; i < 6; i++) k.glass(g, 10.6 + (i % 2) * .085, 1.052, 10.84 + (i >> 1) * .09);
  const press = group(g, 11.42, 1.04, 11.55, PI);
  box(press, m.steel, 0, .035, 0, .46, .3, .36, .02); box(press, m.black, 0, .035, .19, .4, .035, .1, .008); box(press, m.black, 0, .22, .185, .42, .09, .03, .008);
  for (const x of [-.1, .1]) { disc(press, m.trim, x, .175, .2, .032, .045, .028, 14); line(press, m.black, [x, .19, .22], [x, .185, .34], .012); }
  for (const x of [-.18, .18]) for (const z of [-.13, .13]) disc(press, m.black, x, 0, z, .018, .036);
  for (let i = 0; i < 8; i++) k.at(press, 'cup', m.porcelain, -.165 + (i % 4) * .11, .33, -.09 + (i >> 2) * .1);
  k.bowl(g, 10.98, 1.04, 11.62, [m.lime, m.clay]);
  // Kitchen: something being prepared on the island, pan on the hob, jars on the units.
  box(g, m.oak, 13.36, .91, 10.52, .42, .025, .28, .006);
  for (const [x, z, mat] of [[13.27, 10.47, m.clay], [13.36, 10.6, m.clay], [13.43, 10.46, m.lime]]) k.at(g, 'fruit', mat, x, .967, z);
  box(g, m.steel, 13.53, .936, 10.55, .025, .003, .19); box(g, m.black, 13.53, .936, 10.41, .022, .016, .11, .005);
  for (let i = 0; i < 9; i++) k.at(g, 'plate', m.porcelain, 14.02, .91 + i * .011, 10.42);
  k.bowl(g, 13.98, .91, 10.74, [m.clay, m.lime, m.clay]);
  disc(g, m.black, 13.62, .922, 8.84, .125, .05, .108, 24); line(g, m.black, [13.62, .96, 8.95], [13.62, .985, 9.17], .011);
  disc(g, m.steel, 13.89, .922, 9.08, .1, .125, .1, 24); disc(g, m.steel, 13.89, 1.047, 9.08, .104, .01); disc(g, m.black, 13.89, 1.057, 9.08, .015, .02);
  disc(g, m.porcelain, 14.75, .91, 8.86, .055, .15, .05);
  for (const [a, mat] of [[-.05, m.wood], [.02, m.steel], [.07, m.wood]]) line(g, mat, [14.75, .95, 8.86], [14.75 + a, 1.21, 8.85 + a * .4], .008);
  for (let i = 0; i < 6; i++) { disc(g, [m.clay, m.lime, m.linen, m.green, m.wood, m.porcelain][i], 11.85 + i * .11, .91, 7.88, .036, .11, .036, 12); disc(g, m.trim, 11.85 + i * .11, 1.02, 7.88, .038, .018, .038, 12); }
  box(g, m.steel, 12.65, .91, 8.06, .32, .19, .26, .02); // toaster
  // Store: boxes under, balls and grips on top.
  for (const [z, w, y, mat] of [[6.42, .4, .22, m.batten2], [6.92, .44, .26, m.batten], [7.42, .36, .2, m.batten2], [7.9, .42, .25, m.batten]]) { box(g, mat, 7.138, .19, z, .34, y, w); box(g, m.paper, 7.138, .19 + y, z, .345, .001, .05); }
  for (let i = 0; i < 9; i++) for (const x of [7.05, 7.16]) k.tube(g, i % 3 ? m.lime : m.navy, x, 1.766, 6.2 + i * .09);
  for (const [z, y] of [[7.35, .2], [7.85, .26]]) box(g, m.batten2, 7.138, 1.766, z, .32, y, .42);
  // Changing rooms: towels, sports bags, shoes left under the bench.
  for (const [x, s] of [[12.61, 1], [13.28, -1]]) {
    k.at(g, 'towel', m.cloth.white, x, .478, 3.72, turn); k.at(g, 'towel', s > 0 ? m.cloth.lime : m.cloth.navy, x, .545, 3.72, turn + .1);
    k.at(g, 'bag', s > 0 ? m.cloth.navy : m.cloth.clay, x, .478, 5.05, turn + .12);
    line(g, m.trim, [x, .74, 4.92], [x, .83, 5.05], .012); line(g, m.trim, [x, .83, 5.05], [x, .74, 5.18], .012);
    for (const [z, c] of [[4.25, m.lime], [5.55, m.clay]]) for (const q of [-.055, .055]) { const shoe = group(g, x - s * .02, 0, z + q, -s * turn); h.add(shoe, m.sole, m.paper); h.add(shoe, m.trainer, c); }
    const hook = x + s * .17;
    box(g, m.cloth.linen, hook, .86, 4.28, .035, .64, .3, .014); box(g, s > 0 ? m.cloth.white : m.cloth.navy, hook, .98, 5.42, .035, .5, .26, .014);
    disc(g, m.steel, x, .478, 4.6, .033, .2, .035, 12); disc(g, m.black, x, .678, 4.6, .02, .03, .02, 10);
  }
  // Accessible WC: bin, soap, spare rolls.
  k.at(g, 'bin', m.steel, 10.36, .015, 7.02); disc(g, m.porcelain, 7.86, .84, 6.05, .026, .12, .03, 12);
  for (const y of [.015, .112]) disc(g, m.paper, 10.44, y, 8.32, .052, .095, .052, 14);

  // Upstairs, meeting table: a place for everyone, carafes down the middle.
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
    const x = 8.737 + i * .69, z = 11.112 + s * .33;
    k.paper(u, x, .751, z, (i % 3 - 1) * .04, 2); k.pen(u, i % 2 ? m.navy : m.black, x + .13, .752, z, turn + .1);
    k.glass(u, x - .16, .751, z - s * .12);
  }
  for (const x of [9.4, 11.5, 13.6]) k.carafe(u, x, .751, 11.112);
  k.at(u, 'bin', m.trim, 15.7, .003, 12.45);
  // Desks at work.
  for (const [i, x] of [12.691, 14.016, 15.346].entries()) {
    h.monitor(u, m, x - .06, .751, .4, 0, .5);
    k.paper(u, x - .36, .751, .66, .12, 3); box(u, m.black, x + .2, .752, .66, .06, .02, .1, .008);
    if (i !== 1) k.coffee(u, x + .38, .751, .74); else k.books(u, x + .37, .751, .66, 1.4, [m.navy, m.lime]);
    k.at(u, 'bin', m.trim, x + .39, .003, .55);
  }
  k.tube(u, m.lime, 13.12, .751, .33); k.tube(u, m.navy, 13.04, .751, .3);
  k.paper(u, 11.36, .751, 5.5, .1, 4); k.coffee(u, 11.4, .751, 5.72); k.at(u, 'bin', m.trim, 11.35, .003, 5.62);
  // Ring binders and boxes along the top of the cupboards.
  for (let i = 0; i < 12; i++) box(u, [m.navy, m.navy, m.paper, m.clay, m.green, m.paper][i % 6], 12.2 + i * .062, 1.493, 3.2, .055, .3, .27);
  box(u, m.batten, 13.3, 1.493, 3.2, .36, .22, .3);
  k.at(u, 'towel', m.cloth.white, 11.75, .478, 6.965); disc(u, m.porcelain, 10.92, .84, 7.62, .026, .12, .03, 12); k.at(u, 'bin', m.steel, 12.72, .012, 8.25);
}

// Terraces, forecourt and pergola. `roof` lifts away with the pergola in the plan view.
export function outside(plan, roof, upper, m, h, drive = plan) {
  const { box, disc, line, group } = h, k = kit(h, m), top = .752;
  // Café terrace.
  k.coffee(plan, 7.59, top, 13.86); k.coffee(plan, 7.87, top, 14.12); k.menu(plan, 7.74, top, 14.22, .3);
  k.glass(plan, 10.3, top, 14.0, m.clay); k.glass(plan, 10.6, top, 14.2, m.lime); k.carafe(plan, 10.46, top, 13.94);
  k.menu(plan, 14, top, 14.2, -.2); k.coffee(plan, 14.12, top, 13.95);
  for (const [x, fills] of [[7.35, [m.clay, m.lime]], [9.85, [m.clay]], [14.85, [m.clay, m.clay, m.lime]]]) {
    fills.forEach((f, i) => k.glass(plan, x + .17 * Math.cos(i * 2.2 + x), 1.09, 16.05 + .17 * Math.sin(i * 2.2 + x), f));
    disc(plan, m.porcelain, x, 1.09, 16.05, .05, .07, .04, 14); disc(plan, m.leaf, x, 1.15, 16.05, .075, .06, .05, 8);
  }
  k.books(plan, 3.3, .361, 14.42, .2, [m.clay, m.paper]); k.glass(plan, 2.92, .361, 14.32, m.lime);
  // Chalkboard by the café doors.
  const board = group(plan, 10.35, 0, 13.3, -.35);
  for (const s of [-1, 1]) { const leaf = group(board, 0, 0, s * .13); leaf.rotation.x = -s * .15; box(leaf, m.oak, 0, .02, 0, .56, .92, .028, .006); box(leaf, m.black, 0, .1, s * .016, .47, .75, .006); if (s > 0) for (let i = 0; i < 6; i++) box(leaf, m.paper, (i % 2 ? -.03 : 0), .22 + i * .085, .0205, i === 5 ? .24 : .34 - (i % 3) * .05, i === 5 ? .035 : .012, .001); }
  // Side terrace: table laid for six, trays, and a string of lights under the pergola.
  const side = group(plan, 0, -.2, 0);
  for (let j = -1; j <= 1; j++) for (const s of [-1, 1]) k.place(side, -3.75 + j * .66, .741, 12.55 + s * .3, s > 0 ? 0 : PI);
  k.carafe(side, -4.05, .741, 12.55); k.bowl(side, -3.42, .741, 12.55, [m.clay, m.lime]);
  box(side, m.wood, -4.32, .371, 9.05, .4, .02, .27, .008); k.glass(side, -4.4, .391, 9.0, m.clay); k.glass(side, -4.24, .391, 9.1, m.lime);
  k.books(side, -3.82, .371, 9.06, .5, [m.navy, m.paper]);
  for (const [x, z, n] of [[-7.75, 9.45, 0], [-9.8, 12.85, 1], [-11.85, 9.45, 2], [-7.75, 12.85, 1]]) {
    if (n !== 1) k.coffee(side, x + .1, top, z - .16);
    if (n) { k.glass(side, x - .1, top, z + .14, m.clay); k.glass(side, x + .13, top, z + .08); k.carafe(side, x - .02, top, z - .05); } else k.menu(side, x - .1, top, z + .1, .6);
  }
  const lights = group(roof, 0, -.2, 0);
  const swag = (a, b, n) => { let prev; for (let i = 0; i <= n; i++) { const t = i / n, p = a.map((v, j) => v + (b[j] - v) * t); p[1] -= .34 * 4 * t * (1 - t); if (prev) line(lights, m.black, prev, p, .005); if (i && i < n) h.add(lights, shapes.bulb, m.glow, p[0], p[1] - .03, p[2]); prev = p; } };
  const hooks = [[-6.36, 2.52, 6.85], [-2.28, 2.52, 8.7], [-6.36, 2.52, 10.55], [-2.28, 2.52, 12.4], [-6.36, 2.52, 14.25]];
  for (let i = 1; i < hooks.length; i++) swag(hooks[i - 1], hooks[i], 11);
  // Upper terrace.
  k.coffee(upper, 8.78, top, 5.46); k.coffee(upper, 8.98, top, 5.64); k.glass(upper, 6.3, top, 6.76, m.clay); k.carafe(upper, 6.46, top, 6.92);
  // Forecourt: a slotted drain along the café deck, two covers and a bin by the gate.
  const y = -.2445;
  box(drive, m.black, 5.6, y - .02, 18.02, 21, .022, .17);
  for (let i = 0; i < 168; i++) box(drive, m.trim, -4.84 + i * .125, y - .012, 18.02, .085, .02, .15);
  for (const [x, z] of [[1.9, 19.7], [11.6, 20.2]]) { disc(drive, m.trim, x, y - .01, z, .33, .016, .33, 32); disc(drive, m.black, x, y - .008, z, .3, .0155, .3, 32); disc(drive, m.trim, x, y - .006, z, .285, .0155, .285, 32); for (let i = -3; i <= 3; i++) box(drive, m.black, x, y + .0095, z + i * .07, .4 - Math.abs(i) * .05, .001, .018); }
}

// Padel gear beside the cabanon, in its own axes.
export function gear(s, m, h, front) {
  const { box, disc, line, group } = h, k = kit(h, m);
  const cart = group(s, 3.7, -.02, front + .5, .4);
  for (const a of [-.2, .2]) for (const b of [-.2, .2]) line(cart, m.black, [a, .04, b], [a, .84, b], .012);
  for (const y of [.42, .6, .78]) for (const q of [-.2, .2]) { line(cart, m.steel, [-.2, y, q], [.2, y, q], .006); line(cart, m.steel, [q, y, -.2], [q, y, .2], .006); }
  box(cart, m.trim, 0, .4, 0, .4, .012, .4);
  for (let i = 0; i < 90; i++) k.at(cart, 'ball', m.lime, -.16 + (i % 6) * .064, .446 + Math.floor(i / 30) * .058, -.13 + (Math.floor(i / 6) % 5) * .065);
  // The carpet brush for the padel courts, parked against the end wall.
  const brush = group(s, 3.55, 0, -.45, .1);
  box(brush, m.green, 0, .2, 0, .42, .3, .62, .04); box(brush, m.black, 0, .02, 0, .2, .18, .8, .03);
  line(brush, m.black, [.1, .45, -.2], [.55, .98, -.2], .014); line(brush, m.black, [.1, .45, .2], [.55, .98, .2], .014); line(brush, m.black, [.55, .98, -.2], [.55, .98, .2], .016);
  k.coffee(s, -1.7, 1.117, front + .28); k.glass(s, -1.1, 1.117, front + .26, m.clay); k.glass(s, 1.25, 1.117, front + .26, m.lime); k.menu(s, 1.8, 1.117, front + .25, .2);
}
