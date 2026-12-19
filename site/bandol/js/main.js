import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { CLUB, COLORS, HOTSPOTS, GEO, PADEL, TENNIS_SURFACE, NOT_TENNIS } from './config.js';
import { buildTerrain } from './terrain.js';
import { buildClubhouse, setProps } from './clubhouse.js';
import { createUI } from './ui.js';
import { loadPBR, GROUND } from './materials.js';
import { reveal, patchScene, revealDots } from './reveal.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { HorizontalTiltShiftShader } from 'three/addons/shaders/HorizontalTiltShiftShader.js';
import { VerticalTiltShiftShader } from 'three/addons/shaders/VerticalTiltShiftShader.js';
import { tennisCourt, padelCourt, courtFrame, inFrame, footing } from './courts.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { loadPeople, faceCamera, figure, FIG } from './people.js';
import { startupSound, ambience, clickSound } from './sound.js';
import { createPhotoMode } from './photo.js';
import { mergeStatic } from './merge.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = innerWidth <= 720;
const $ = (s) => document.querySelector(s);

// --- Renderer, scene, camera --------------------------------------------------
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // the site is static: redraw the 4K shadow map only when something changes
let shadowDirty = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
// Backdrop: warm paper in both looks, like a model photographed on a studio sweep.
const bgCanvas = Object.assign(document.createElement('canvas'), { width: 4, height: 512 });
const bgTex = new THREE.CanvasTexture(bgCanvas); bgTex.colorSpace = THREE.SRGBColorSpace;
const BG = { dark: ['#f6f3ee', '#efebe4', '#e4dfd7'], light: ['#f4f2ee', '#ebe8e2', '#dedad3'] };
const mixHex = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
function drawBackdrop(t) {
  const x = bgCanvas.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512);
  [0, 0.55, 1].forEach((o, i) => g.addColorStop(o, mixHex(BG.dark[i], BG.light[i], t)));
  x.fillStyle = g; x.fillRect(0, 0, 4, 512); bgTex.needsUpdate = true;
}
drawBackdrop(0);
scene.background = bgTex;
scene.fog = new THREE.Fog(0xece8e1, 520, 1300);

// Long lens: a flatter, near-axonometric view (less perspective skew), like a model shot from afar.
const FOV = mobile ? 30 : 21;
const LENS = Math.tan((32 * Math.PI) / 360) / Math.tan((FOV * Math.PI) / 360); // distance factor vs. the old 32° lens
const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.5, 4000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 6 * LENS;
controls.maxDistance = 650 * LENS;
controls.zoomSpeed = 0.8;

// Morning sun over the sea (south-east): lights the east front and the south terraces. HDRI for fill.
const sun = new THREE.DirectionalLight(0xfff1e4, 2.5);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(4096);
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.05;
sun.shadow.intensity = 0;
const sc = sun.shadow.camera;
sc.left = sc.bottom = -165; sc.right = sc.top = 165; sc.near = 1; sc.far = 700;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xd6e2f0, 0x4a3a2a, 0.35);
scene.add(hemi);

// --- Load ---------------------------------------------------------------------
const pct = $('#loader-pct');
let loaded = 0; const TOTAL = 17; // every download counts (the big plant model used not to, so phones sat at 92%); the last step is the GPU warm-up below
const step = (p) => p.then((v) => { const f = ++loaded / TOTAL; pct.textContent = String(Math.round(f * 100)).padStart(2, '0'); document.body.style.setProperty('--p', f.toFixed(3)); return v; });
const json = (url) => fetch(url).then((r) => r.json());
const gltf = new GLTFLoader();
// Models ship as glTF JSON + base64 buffer text (the host serves neither .gltf/.bin nor .glb);
// they are reassembled into a GLB in memory, so only the JPEG textures are fetched by the loader.
async function model(name) {
  try {
    const base = `assets/models/${name}/`;
    const [doc, b64] = await Promise.all([json(base + name + '.json'), fetch(base + name + '.bin.txt').then((r) => r.text())]);
    const raw = atob(b64.trim()), bin = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
    const enc = new TextEncoder().encode(JSON.stringify(doc));
    const jl = Math.ceil(enc.length / 4) * 4, bl = Math.ceil(bin.length / 4) * 4;
    const glb = new Uint8Array(12 + 8 + jl + 8 + bl), dv = new DataView(glb.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, glb.length, true);
    dv.setUint32(12, jl, true); dv.setUint32(16, 0x4e4f534a, true);
    glb.fill(0x20, 20, 20 + jl); glb.set(enc, 20);
    dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004e4942, true);
    glb.set(bin, 28 + jl);
    const root = (await gltf.parseAsync(glb.buffer, base)).scene;
    return root;
  } catch (e) { console.warn('model', name, e); return null; }
}

const [ortho, terrain, site, buildings, hdr, , bistro, stool, plant, succulent, gilera, vespa, padelRacket, tennisRacket] = await Promise.all([
  step(new THREE.TextureLoader().loadAsync('assets/ortho.jpg')),
  step(json('data/terrain.json')),
  step(json('data/site.json')),
  step(json('data/buildings.json')),
  // the real high-dynamic-range sky (not an 8-bit copy): bright sun glints on glass, alu and zinc; also lights the photo render
  step(new RGBELoader().setDataType(THREE.FloatType).loadAsync('assets/hdri/lenong_2_1k.hdr').then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; return t; })
    .catch(() => new THREE.TextureLoader().loadAsync('assets/hdri/lenong_2_1k.jpg').then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t; })).catch(() => null)),
  step(loadPBR(renderer, { hi: !mobile })),
  step(model('outdoor_table_chair_set_01')),
  step(model('bar_chair_round_01')),
  step(model('potted_plant_02')),
  step(model('potted_plant_04')),
  step(model('gilera_runner')),
  step(model('vespa')),
  step(model('padel_racket')),
  step(model('tennis_racket')),
  step(loadPeople().catch((e) => console.warn('people', e))),
  step(Promise.all([
    document.fonts.load('400 16px Geist'), document.fonts.load('400 16px "Geist Mono"'), document.fonts.load('400 32px "Instrument Serif"'),
  ]).catch(() => {})),
]);
ortho.colorSpace = THREE.SRGBColorSpace;
ortho.anisotropy = renderer.capabilities.getMaxAnisotropy();
if (hdr) {
  const pm = new THREE.PMREMGenerator(renderer);
  // The sun in this sky reaches ~113,000, past the largest half float (65,504) that the environment
  // map is stored in. iPhone GPUs turn that overflow into infinity, the blur turns it into NaN, and
  // every lit surface renders black. So the environment is built from a copy capped just below it.
  let src = hdr;
  if (hdr.type === THREE.FloatType) {
    const d = hdr.image.data, h = new Uint16Array(d.length);
    for (let i = 0; i < d.length; i++) h[i] = THREE.DataUtils.toHalfFloat(Math.min(d[i], 65000));
    src = new THREE.DataTexture(h, hdr.image.width, hdr.image.height, hdr.format, THREE.HalfFloatType);
    Object.assign(src, { mapping: hdr.mapping, colorSpace: hdr.colorSpace, flipY: hdr.flipY, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    src.needsUpdate = true;
  }
  scene.environment = pm.fromEquirectangular(src).texture;
  if (src !== hdr) src.dispose();
  scene.environmentIntensity = 0.7;
  scene.environmentRotation.y = 2.2;
  pm.dispose(); // hdr itself is kept: the path tracer samples it directly
}
setProps({ bistro, stool, plant, succulent, gilera, vespa, padel: padelRacket, tennis: tennisRacket });

// Courts first, so the pines keep clear of them.
const tennis = site.pitches.filter((p) => !NOT_TENNIS.includes(p.id)).map((p) => ({ p, f: courtFrame(p.pts) }));
const padelFrames = PADEL.map((d) => ({ c: new THREE.Vector2(d.x, d.z), ang: d.ang, W: 11, L: 21 }));
const frames = [...tennis.map((t) => t.f), ...padelFrames];
const avoid = (x, z) => frames.some((f) => inFrame(f, x, z, 3));

const world = await buildTerrain(scene, { ortho, terrain, buildings, avoid });
const Y0 = world.clubY;
GROUND.value = Y0;
const clubOrigin = new THREE.Vector3(CLUB.x, Y0, CLUB.z);
const local = (x, y, z) => new THREE.Vector3(CLUB.x + x, Y0 + y, CLUB.z + z);

const courts = new THREE.Group();
courts.name = 'courts';
tennis.forEach(({ p, f }) => {
  const others = frames.filter((o) => o !== f);
  courts.add(tennisCourt(p.pts, TENNIS_SURFACE[p.id] || 'hard', world.heightAt, {
    fenceSkip: (mid) => others.some((o) => inFrame(o, mid.x, mid.y, 1.5)),
  }));
});
PADEL.forEach((d) => courts.add(padelCourt(d, world.heightAt)));
scene.add(courts);

// Court ambience: very soft tennis serves. Silent from afar; once zoomed in, a barely-there layer
// (the courts are 30 m from the club), rising to full when the view centres on a court.
// Zoom is the camera-to-target distance divided by LENS, so it reads the same with any lens.
const courtSpots = frames.map((f) => new THREE.Vector3(f.c.x, Y0, f.c.y));
const courtSound = ambience({ src: 'assets/sound/courts.mp3', gain: 0.12 });
clickSound();
let courtCheck = 0;
function updateCourtSound(now) {
  if (now - courtCheck < 150) return;
  courtCheck = now;
  const ss = THREE.MathUtils.smoothstep, t = controls.target;
  let d = Infinity;
  for (const c of courtSpots) d = Math.min(d, Math.hypot(c.x - t.x, c.z - t.z));
  const zoom = 1 - ss(camera.position.distanceTo(t) / LENS, 50, 150);
  const onCourt = 1 - ss(d, 10, 28);
  courtSound.set(zoom * (interior ? 0 : 0.1 + 0.9 * onCourt));
}

// A few players on the courts, for scale.
{
  const players = new THREE.Group();
  players.name = 'players';
  const put = (f, list) => {
    const { y } = footing(f, world.heightAt), co = Math.cos(f.ang), si = Math.sin(f.ang);
    list.forEach(([lx, lz, i]) => { const m = figure(i, f.c.x + lx * co + lz * si, y, f.c.y - lx * si + lz * co); if (m) players.add(m); });
  };
  tennis.forEach(({ f }, k) => { if (k % 2 === 0) put(f, [[1.3, 10.8, FIG.tennis], [-2.1, -10.4, k % 4 ? FIG.junior : FIG.padel]]); });
  PADEL.slice(0, 2).forEach((d) => put({ c: new THREE.Vector2(d.x, d.z), ang: d.ang, W: 11, L: 21 }, [[2.2, 6.5, FIG.padel], [-2.5, -6.2, FIG.tennis]]));
  scene.add(players);
}

sun.position.set(CLUB.x + 130, Y0 + 150, CLUB.z + 150);
sun.target.position.set(CLUB.x + 40, Y0, CLUB.z + 35);

// --- Club house: existing vs project, revealed by a scan plane ---------------
const planes = {
  after: new THREE.Plane(new THREE.Vector3(-1, 0, 0), -1e4),  // keeps x <= s
  before: new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e4),   // keeps x >= s
};
const clubs = { before: buildClubhouse('before'), after: buildClubhouse('after') };
for (const v of ['before', 'after']) {
  const c = clubs[v];
  c.root.position.copy(clubOrigin);
  c.root.traverse((o) => {
    if (!o.material) return;
    if (o.userData.figure) o.material = o.material.clone();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((mt) => { mt.clippingPlanes = [planes[v]]; mt.clipShadows = true; });
  });
  scene.add(c.root);
}
clubs.after.root.visible = false;
// The interior lamp: showing or hiding a light rebuilds every shader (a long stall on a phone at each
// Existant/Projet switch), so it stays in the scene for good and is just dimmed to 0 with its club house.
const lamps = [];
for (const c of Object.values(clubs)) c.root.traverse((o) => { if (o.isPointLight) lamps.push([o, o.intensity, c.root]); });
for (const [l] of lamps) scene.attach(l);
const syncLamps = () => { for (const [l, on, root] of lamps) l.intensity = root.visible ? on : 0; };
syncLamps();
// Fewer, larger meshes: the same image for a fraction of the draw calls (see merge.js).
if (!/[?&]off=[^&]*merge/.test(location.search)) {
  const st = [mergeStatic(courts), ...Object.values(clubs).map((c) => mergeStatic(c.root, [c.roofs, c.upper, c.upRoof, c.upperInterior, c.interior]))];
  console.info('merged meshes', st.map((x) => `${x.before}→${x.after}`).join(' · '));
}
const settleVariants = () => { clubs.before.root.visible = mode === 'before'; clubs.after.root.visible = mode === 'after'; shadowDirty = true; };
const SCAN_FROM = CLUB.x - 37, SCAN_TO = CLUB.x + 15;
let mode = 'before';
let scan = null; // { from, to, t0, dur }
let clayTimer = 0; // 10 s after Existant has turned into Projet, the view settles back into the white model
function setClip(s) { planes.after.constant = s; planes.before.constant = -s; }
setClip(SCAN_FROM - 1e4);

function setMode(next, animate = true) {
  if (next === mode) return;
  clearTimeout(clayTimer);
  mode = next;
  ui.setMode(mode);
  const to = mode === 'after' ? SCAN_TO : SCAN_FROM;
  const from = mode === 'after' ? SCAN_FROM : SCAN_TO;
  if (!animate || reduced) { setClip(mode === 'after' ? 1e4 : -1e4); settleVariants(); return; }
  clubs.before.root.visible = clubs.after.root.visible = true;
  scan = { from, to, t0: performance.now(), dur: 7200, dir: to > from ? 1 : -1 };
  reveal.uCut.value.set(from, CLUB.z, 0, 0);
}

// --- Interior cut-away ---------------------------------------------------------
// level 0: the ground floor, roofs and upper storey lifted off; level 1: the R+1, only its gable roof lifted.
let interior = false, level = 0;
function setInterior(on, lv = 0) {
  interior = on; level = on ? lv : 0;
  const up = on && level === 1;
  for (const c of Object.values(clubs)) { c.roofs.visible = !on || up; c.upper.visible = !on || up; c.upRoof.visible = !up; c.upperInterior.visible = up; }
  clubs.after.interior.visible = true;
  shadowDirty = true;
  ui.setInterior(on);
}

// --- Camera choreography ---------------------------------------------------------
// Phones: lower and further back, the sea in front and the whole headland in frame.
const OVERVIEW_T = mobile ? local(4, 0, 40) : local(4, 0, 26);
const OVERVIEW_OFF = mobile
  ? new THREE.Vector3(Math.sin(0.524) * Math.cos(0.314), Math.sin(0.314), Math.cos(0.524) * Math.cos(0.314)).multiplyScalar(420)
  : new THREE.Vector3(80, 132, 158).multiplyScalar(LENS);
const OVERVIEW = { pos: OVERVIEW_T.clone().add(OVERVIEW_OFF), target: OVERVIEW_T };
let fly = null;
const easeOut = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
function flyTo(pos, target, dur = 1700) {
  if (reduced) dur = 1;
  fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos.clone(), t1: target.clone(), s: performance.now(), dur };
  controls.enabled = false;
}

function goHotspot(h) {
  if (h.interior) { setInterior(true, h.level || 0); if (mode !== 'after') setMode('after'); }
  else if (interior) setInterior(false);
  const a = local(...h.anchor);
  flyTo(a.clone().add(new THREE.Vector3(...h.cam).multiplyScalar(h.interior ? Math.min(LENS, 1.25) : LENS)), a);
  controls.autoRotate = false;
}
function goOverview() {
  if (interior) setInterior(false);
  flyTo(OVERVIEW.pos, OVERVIEW.target, 1900);
  controls.autoRotate = !reduced;
}

// --- UI ---------------------------------------------------------------------------
const anchors = HOTSPOTS.map((h) => local(...h.anchor));
// leader lines from the ground to each pin
const leadMat = new THREE.LineBasicMaterial({ color: 0x2a2520, transparent: true, opacity: 0.28, depthTest: false });
HOTSPOTS.forEach((h, k) => {
  const a = anchors[k];
  const base = h.interior ? a.clone().setY(Y0 + (h.level ? 3.12 : 0.05)) : new THREE.Vector3(a.x, world.heightAt(a.x, a.z), a.z);
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([base, a]), leadMat);
  l.renderOrder = 10;
  l.userData.hotspot = h;
  scene.add(l);
  h._line = l;
});

const ui = createUI({
  hotspots: HOTSPOTS,
  onSelect: goHotspot,
  onOverview: goOverview,
  onMode: (m) => { autoProject = false; setMode(m); },
  onClose: () => goOverview(),
});

// --- Loop ---------------------------------------------------------------------------
const v3 = new THREE.Vector3();
const view = { x: 0, y: 0 };
const clock = new THREE.Clock();
let tiltIn = 0, introShadow = 0, lastSig = 0, still = 0, galK = 0, galRest = 0;
const lastM = new Float64Array(16), lastP = new Float64Array(16);
const readout = $('#coords');
let lastReadout = '';
// Keep the frame rate up: step the resolution down when frames run long, back up when there is room.
const PR_MAX = Math.min(devicePixelRatio, 1.75), PR_MIN = Math.min(PR_MAX, 1);
let pr = PR_MAX, frameAvg = 1 / 60, prCheck = 0, prDown = 0;
function adaptResolution(dt, now) {
  if (intro || dt > 0.25 || document.hidden) return;
  frameAvg += (dt - frameAvg) * 0.05;
  if (now - prCheck < 1500) return;
  prCheck = now;
  let next = pr;
  if (frameAvg > 1 / 42 && pr > PR_MIN) { next = Math.max(PR_MIN, pr - 0.25); prDown = now; }
  else if (frameAvg < 1 / 57 && pr < PR_MAX && now - prDown > 12000) next = Math.min(PR_MAX, pr + 0.25);
  if (next === pr) return;
  pr = next;
  renderer.setPixelRatio(pr); composer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
}
function tick() {
  const dt = clock.getDelta();
  const now = performance.now();
  if (!match) updateCourtSound(now);

  if (fly) {
    const t = Math.min(1, (now - fly.s) / fly.dur), e = easeOut(t);
    camera.position.lerpVectors(fly.p0, fly.p1, e);
    // arc the path a little for a "drone" feel
    camera.position.y += Math.sin(Math.PI * e) * fly.p0.distanceTo(fly.p1) * 0.08;
    controls.target.lerpVectors(fly.t0, fly.t1, e);
    if (t >= 1) { fly = null; controls.enabled = true; shadowDirty = true; }
  }
  if (scan) {
    const t = Math.min(1, (now - scan.t0) / scan.dur);
    // the pen line first draws out along the building (0-14 %), then walks across it slowly,
    // then draws back in (88-100 %); the cut only moves while the line is fully out
    const cl = (x) => Math.min(1, Math.max(0, x)), sine = (x) => 0.5 - 0.5 * Math.cos(Math.PI * cl(x));
    const e = sine((t - 0.1) / 0.8);
    const s = scan.from + (scan.to - scan.from) * e;
    setClip(s);
    const reach = 48 * (1 - Math.pow(1 - cl(t / 0.14), 3)) * (1 - sine((t - 0.88) / 0.12));
    reveal.uCut.value.set(s, CLUB.z, scan.dir * Math.min(1, t * 20, (1 - t) * 20), reach);
    ui.setScan(e, mode);
    if (t >= 1) {
      setClip(mode === 'after' ? 1e4 : -1e4); reveal.uCut.value.z = 0; scan = null; ui.setScan(null); settleVariants();
      if (mode === 'after' && !match) clayTimer = setTimeout(() => { if (mode === 'after' && !scan && clayTarget === 0) setLook('clay'); }, 10000);
    }
  }
  if (intro) {
    const t = (now - intro) / 1000;
    const cl = (x) => Math.min(1, Math.max(0, x));
    const out = (x) => 1 - Math.pow(1 - cl(x), 3), inOut = (x) => 0.5 - 0.5 * Math.cos(Math.PI * cl(x));
    reveal.uWire.value = 4 + 340 * out(t / 3.2);
    reveal.uSolid.value = 335 * inOut((t - 2.6) / 4.6);
    sun.shadow.intensity = inOut((t - 3.2) / 4.0);
    if (t > 7.4) {
      intro = 0;
      sweep = now + 900;
      reveal.uSolid.value = 1e5; reveal.uWire.value = 0;
      wires.forEach((w) => { w.visible = false; });
      sun.shadow.intensity = 1; shadowDirty = true;
      document.body.classList.remove('revealing');
    }
  }
  if (gtao) gtao.enabled = !intro && !scan;

  // After the white model has formed, real materials spread out from the club house.
  if (sweep && now > sweep) {
    const p = Math.min(1, (now - sweep) / 5200), e = 0.5 - 0.5 * Math.cos(Math.PI * p);
    reveal.uReal.value = -30 + 470 * e;
    applyLook(1 - e);
    if (p >= 1) endSweep();
  }

  // Look: Réel <-> Maquette
  const cv = reveal.uClay.value;
  if (Math.abs(clayTarget - cv) > 0.001) {
    const c = cv + (clayTarget - cv) * Math.min(1, dt * 3.2);
    reveal.uClay.value = Math.abs(clayTarget - c) < 0.002 ? clayTarget : c;
    applyLook(reveal.uClay.value);
  }
  // Diorama blur by distance
  {
    const d = camera.position.distanceTo(controls.target);
    tiltIn += ((intro ? 0 : 1) - tiltIn) * Math.min(1, dt * 0.8); // keep the dot survey sharp, then ease the diorama blur in
    const k = THREE.MathUtils.smoothstep(d, 50 * LENS, 260 * LENS) * (reduced || match ? 0 : 1) * tiltIn;
    tiltH.enabled = tiltV.enabled = k > 0.02;
    tiltH.uniforms.h.value = (2.6 * k) / innerWidth;
    tiltV.uniforms.v.value = (2.6 * k) / innerHeight;
  }

  // Avant / Après open: the scene behind the card fades to grey and goes soft, more so towards the edges.
  {
    const open = document.body.classList.contains('gallery-open');
    const g = galK + ((open ? 1 : 0) - galK) * Math.min(1, dt * 6);
    galK = Math.abs((open ? 1 : 0) - g) < 0.002 ? (open ? 1 : 0) : g;
    galRest = open && galK === 1 ? galRest + 1 : 0;
    renderer.getDrawingBufferSize(galSize);
    const px = galK * 3.2 * renderer.getPixelRatio(); // px between taps at the corners
    galPasses.forEach((p, i) => {
      p.enabled = galK > 0;
      const k = px * (i < 2 ? 1 : 0.5);
      p.uniforms.dir.value.set(i % 2 ? 0 : k / galSize.x, i % 2 ? k / galSize.y : 0);
      p.uniforms.aspect.value = galSize.x / galSize.y;
      p.uniforms.grey.value = i === 3 ? galK : 0;
      p.uniforms.tone.value.copy(document.body.classList.contains('clay') ? GAL_TONE.clay : GAL_TONE.real);
    });
  }

  world.water.material.userData.uTime.value = now / 1000;

  controls.update();
  if (match) match.apply();
  faceCamera(camera);
  camera.updateMatrixWorld(); // project the pins with this frame's camera, not last frame's

  // Keep the subject clear of the panel: shift the projection, not the camera.
  {
    const open = document.body.classList.contains('panel-open');
    const mobile = innerWidth <= 720;
    const full = document.body.classList.contains('panel-full'); // phones: the sheet's tucked or pulled up
    const tx = open && !mobile ? 212 : 0, ty = open && mobile ? innerHeight * (full ? 0.27 : 0.1) : 0;
    view.x += (tx - view.x) * Math.min(1, dt * 5);
    view.y += (ty - view.y) * Math.min(1, dt * 5);
    if (Math.abs(view.x) + Math.abs(view.y) > 0.5) camera.setViewOffset(innerWidth, innerHeight, view.x, view.y, innerWidth, innerHeight);
    else if (camera.view) camera.clearViewOffset();
  }

  // pins
  const w = innerWidth, h = innerHeight;
  HOTSPOTS.forEach((hs, k) => {
    const show = hs.interior ? interior && (hs.level || 0) === level : !interior;
    hs._line.visible = show;
    v3.copy(anchors[k]).project(camera);
    const vis = show && v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1;
    ui.placePin(k, (v3.x * 0.5 + 0.5) * w, (-v3.y * 0.5 + 0.5) * h, vis, camera.position.distanceTo(anchors[k]) / LENS);
  });

  // material callouts follow their anchors
  ui.callouts.forEach((c) => {
    v3.copy(local(...c.at)).project(camera);
    c.el.style.transform = `translate3d(${((v3.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-v3.y * 0.5 + 0.5) * h).toFixed(1)}px, 0)`;
    c.el.classList.toggle('off', v3.z > 1 || Math.abs(v3.x) > 1 || Math.abs(v3.y) > 1);
  });

  // live coordinates of what the camera looks at (mission-control readout)
  const t = controls.target;
  const lat = GEO.lat - (t.z / 6378137) * (180 / Math.PI);
  const lon = GEO.lon + (t.x / (6378137 * Math.cos((GEO.lat * Math.PI) / 180))) * (180 / Math.PI);
  const ro = `${lat.toFixed(5)}° N  ${lon.toFixed(5)}° E  ·  ALT ${camera.position.y.toFixed(0)} M`;
  if (ro !== lastReadout) readout.textContent = lastReadout = ro;

  // The scene doesn't move during the intro, only the camera (and with it the little billboard
  // figures): their shadows are refreshed every 4th frame there instead of every frame.
  syncLamps();
  if (scan || shadowDirty || (intro && ++introShadow % 4 === 0)) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
  // Once the view has been still for half a second, only the water is moving: draw every other
  // frame then, which halves the heat a phone builds up while someone reads a card.
  const me = camera.matrixWorld.elements, pe = camera.projectionMatrix.elements, ru = reveal;
  const sig = ru.uClay.value + ru.uReal.value * 3 + ru.uSolid.value * 5 + ru.uWire.value * 7 + ru.uCut.value.x * 11 + ru.uCut.value.w * 13
    + renderer.toneMappingExposure * 17 + tiltH.uniforms.h.value * 1e4 + (tiltH.enabled ? 29 : 0) + galK * 31;
  // the orbit's ease-out never quite reaches 0: moves under a tenth of a pixel count as still
  let moved = Math.abs(sig - lastSig) > 1e-4; // the diorama blur eases in forever too
  const tol = 1e-4 * camera.position.distanceTo(controls.target); // ~1/20 px of movement at that distance
  for (let i = 0; i < 16 && !moved; i++) moved = Math.abs(me[i] - lastM[i]) > (i >= 12 ? tol : 1e-4) || Math.abs(pe[i] - lastP[i]) > 1e-5;
  still = moved ? 0 : still + 1; lastSig = sig; lastM.set(me); lastP.set(pe);
  const rest = still > 30 && (still & 1) === 1 && !intro && !scan && !fly && !sweep;
  // Behind the open Avant / Après card the blurred frame is held as it is: nothing is drawn at all.
  const held = galRest > 3;
  if (!rest && !held && still <= 30) adaptResolution(dt, now);
  if (!photo.render() && !rest && !held) composer.render();
  requestAnimationFrame(tick);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  photo.resize();
  galRest = 0;
});

// --- Post: MSAA buffer, ground-contact AO, tone mapping -----------------------------
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
let gtao = null;
if (!mobile) {
  gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  gtao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 });
  gtao.blendIntensity = 0.85;
  gtao.enabled = false;
  composer.addPass(gtao);
}
// Bloom: only what is brighter than white in the HDR buffer (sun glints on glass, alu, water) gets a soft halo.
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.18, 0.5, 1.1);
composer.addPass(bloom);
// Tilt-shift: a gentle diorama blur above and below the focus band, stronger the further out we are.
const tiltH = new ShaderPass(HorizontalTiltShiftShader), tiltV = new ShaderPass(VerticalTiltShiftShader);
tiltH.uniforms.r.value = tiltV.uniforms.r.value = 0.52;
composer.addPass(tiltH); composer.addPass(tiltV);
// Avant / Après: a soft grey backdrop. Two rounds of a separable blur whose radius grows from the
// centre to the corners; the last pass also takes the colour out and eases the edges toward the page tone.
const RadialSoft = {
  uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() }, aspect: { value: 1 }, grey: { value: 0 }, tone: { value: new THREE.Color() } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 dir; uniform float aspect, grey; uniform vec3 tone; varying vec2 vUv;
    void main() {
      float e = smoothstep(0.06, 0.8, length((vUv - 0.5) * vec2(aspect, 1.0)));
      vec2 d = dir * mix(0.15, 1.0, e);
      vec4 sum = vec4(0.0); float ws = 0.0;
      for (int i = -6; i <= 6; i++) { float w = exp(-float(i * i) / 18.0); sum += texture2D(tDiffuse, vUv + d * float(i)) * w; ws += w; }
      vec4 c = sum / ws;
      c.rgb = mix(c.rgb, vec3(dot(c.rgb, vec3(0.2126, 0.7152, 0.0722))), grey);
      c.rgb = mix(c.rgb, tone, grey * max(e * 0.24, smoothstep(0.8, 1.0, vUv.y) * 0.55)); // and behind the title
      gl_FragColor = c;
    }`,
};
const GAL_TONE = { real: new THREE.Color(0x0d0c0b), clay: new THREE.Color(0xf4f2ee) };
const galPasses = [0, 1, 2, 3].map(() => { const p = new ShaderPass(RadialSoft); p.enabled = false; composer.addPass(p); return p; });
const galSize = new THREE.Vector2();
composer.addPass(new OutputPass());

// --- Rendu photo: the same view, path traced (see photo.js) ---------------------------
const photo = createPhotoMode({
  renderer, scene, camera, sun,
  env: hdr?.isDataTexture ? hdr : null,
  isClay: () => reveal.uClay.value > 0.5,
  raster: () => composer.render(),
  onEnter() {
    clearTimeout(clayTimer);
    fly = null; controls.autoRotate = false; controls.enabled = false;
    if (scan) { setClip(mode === 'after' ? 1e4 : -1e4); reveal.uCut.value.z = 0; scan = null; ui.setScan(null); settleVariants(); }
  },
  onExit() { controls.enabled = true; },
});
$('#photo-btn').addEventListener('click', () => photo.enter());

// --- Look: real materials or white architectural model -------------------------------
let clayTarget = 0, sweep = 0;
let lookUI = 'clay';
function setLookUI(v, slide = true) {
  lookUI = v;
  const el = document.querySelector('#look');
  let on = null;
  el.querySelectorAll('button').forEach((x) => { x.classList.toggle('active', x.dataset.look === v); if (x.dataset.look === v) on = x; });
  el.classList.toggle('no-slide', !slide);
  el.style.setProperty('--tx', on.offsetLeft + 'px');
  el.style.setProperty('--tw', on.offsetWidth + 'px');
}
document.fonts.ready.then(() => setLookUI(lookUI, false));
addEventListener('resize', () => setLookUI(lookUI, false));
let autoProject = true; // the first time, Existant turns into Projet on its own; any choice of the user's cancels it
function endSweep() {
  sweep = 0; reveal.uReal.value = -100; reveal.uClay.value = clayTarget = 0; applyLook(0); setLookUI('real');
  setTimeout(() => { if (autoProject && mode === 'before' && !match) setMode('after'); autoProject = false; }, 1400);
}
const LOOK = {
  hemi: [new THREE.Color(0xd6e2f0), new THREE.Color(0xffffff)],
  sun: [new THREE.Color(0xfff1e4), new THREE.Color(0xfff4e8)],
  fog: [new THREE.Color(0xece8e1), new THREE.Color(0xe6e2db)],
};
function applyLook(t) {
  drawBackdrop(t);
  hemi.color.lerpColors(LOOK.hemi[0], LOOK.hemi[1], t);
  hemi.intensity = 0.45 + 0.65 * t;
  sun.color.lerpColors(LOOK.sun[0], LOOK.sun[1], t);
  scene.fog.color.lerpColors(LOOK.fog[0], LOOK.fog[1], t);
  renderer.toneMappingExposure = 0.9 + 0.22 * t;
  document.body.classList.add('clay');
  document.body.classList.toggle('look-real', t < 0.5);
}
function setLook(v) {
  if (sweep) { sweep = 0; reveal.uReal.value = -100; }
  clayTarget = v === 'clay' ? 1 : 0;
  setLookUI(v);
  if (reduced) { reveal.uClay.value = clayTarget; applyLook(clayTarget); }
}
document.querySelector('#look').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-look]');
  if (!b) return;
  clearTimeout(clayTimer); // the visitor's own choice wins
  setLook(b.dataset.look);
});

// --- Intro: the whole site draws as a wireframe, then fills in with its form ----------
reveal.uCenter.value.set(CLUB.x, CLUB.z + 8);
// Intro survey: a cloud of tiny dots sampled over every surface (ground, buildings, courts, club),
// drawn outward from the club house before the solid form fills in behind it.
scene.updateMatrixWorld(true);
function surfaceDots(roots, perM2, cap) {
  const out = [], p = new THREE.Vector3();
  const meshes = [];
  roots.forEach((r) => r.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.figure || o.userData.glass || o.userData.photoOnly || o.material?.transparent || !o.visible) return;
    meshes.push(o);
  }));
  const samplers = meshes.map((o) => {
    let g = o.geometry;
    if (!g.attributes.normal) { g = g.clone(); g.computeVertexNormals(); }
    const sm = new MeshSurfaceSampler(new THREE.Mesh(g)).build();
    return { o, sm, area: sm.distribution ? sm.distribution[sm.distribution.length - 1] : 0 };
  });
  const total = samplers.reduce((a, b) => a + b.area, 0) * perM2;
  const scale = total > cap ? cap / total : 1;
  for (const { o, sm, area } of samplers) {
    const n = Math.round(area * perM2 * scale);
    for (let i = 0; i < n; i++) { sm.sample(p); p.applyMatrix4(o.matrixWorld); out.push(p.x, p.y, p.z); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return g;
}
const wires = [];
if (!reduced) {
  const geo = (roots, d, cap) => surfaceDots(roots, d, cap);
  [[geo([clubs.before.root], 18, 120000), 0.34], [geo([courts], 1.8, 180000), 0.62], [geo([world.neighbours], 1.4, 320000), 0.66], [world.dotsGeo, 0.78]]
    .forEach(([g, size]) => { const d = revealDots(g, size); scene.add(d); wires.push(d); });
}
for (const c of Object.values(clubs)) c.root.traverse((o) => {
  if (o.userData.figure) return;
  (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []).forEach((m) => { m.userData.clay = { amt: 0 }; m.userData.fresh = true; });
});
leadMat.userData.clay = { amt: 0 };
patchScene(scene);
let intro = 0;
// Open as the white architectural model; the intro then turns it real (see the sweep in tick).
if (!reduced) { reveal.uClay.value = clayTarget = 1; applyLook(1); setLookUI('clay', false); } else { applyLook(0); setLookUI('real', false); }
if (reduced) { reveal.uSolid.value = 1e5; wires.forEach((w) => { w.visible = false; }); sun.shadow.intensity = 1; }

// Entrance: start high above the headland and settle on the overview while the model forms.
camera.position.copy(local(60, 560, 420).sub(OVERVIEW_T).multiplyScalar(LENS * 0.9).add(OVERVIEW_T));
controls.target.copy(OVERVIEW.target);
controls.autoRotateSpeed = 0.35;
// Warm-up, while the loader is still up: compile every shader (both club houses, the interior, the
// shadow and post passes) and send every mesh and texture to the GPU now, so nothing stalls the
// first time the visitor turns to it. Phones pay most for these first-use hitches.
async function warmUp() {
  const shown = [], culled = [];
  scene.traverse((o) => {
    if (!o.visible && !o.isLight) { o.visible = true; shown.push(o); }
    if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); }
  });
  const passes = [tiltH, tiltV, gtao, ...galPasses].filter(Boolean).map((p) => [p, p.enabled]);
  passes.forEach(([p]) => { p.enabled = true; });
  // compileAsync polls each shader until the GPU reports it ready, with no limit: on a phone whose
  // WebGL context is lost (memory pressure, the app sent to the background) that never happens and the
  // loader sat at 92%. The warm-up only saves first-use hitches, so it gets 8 s, then the site opens.
  const upTo = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);
  try {
    try { await upTo(renderer.compileAsync(scene, camera), mobile ? 5000 : 8000); } catch { renderer.compile(scene, camera); }
    renderer.shadowMap.needsUpdate = true;
    composer.render();
    await upTo(new Promise((r) => requestAnimationFrame(r)), 1000);
  } catch (e) {
    console.warn('warm-up', e); // a lost context or a failed pass must not keep the visitor on the loader
  } finally {
    shown.forEach((o) => { o.visible = false; });
    culled.forEach((o) => { o.frustumCulled = true; });
    passes.forEach(([p, on]) => { p.enabled = on; });
    shadowDirty = true;
  }
}
await step(Promise.race([warmUp(), new Promise((r) => setTimeout(r, 12000))]));
const match = setupMatch();
// Browsers only allow sound after a click, so the intro waits for Entrer: the chime then plays with it.
const begin = () => requestAnimationFrame(() => {
  document.body.classList.add('ready');
  if (match) { tick(); return; }
  if (!reduced) { intro = performance.now(); document.body.classList.add('revealing'); }
  startupSound();
  flyTo(OVERVIEW.pos, OVERVIEW.target, 6400);
  setTimeout(() => { if (!fly) controls.autoRotate = !reduced; }, 6500);
  tick();
});
if (match) begin();
else {
  const enter = $('#enter');
  document.body.classList.add('loaded');
  enter.hidden = false;
  enter.focus({ preventScroll: true });
  enter.addEventListener('click', begin, { once: true });
}
canvas.addEventListener('pointerdown', () => { if (photo.active) return; controls.autoRotate = false; fly = null; controls.enabled = true; });
controls.addEventListener('end', () => { shadowDirty = true; });

// --- Photo match: index.html?match=IMG_0988 puts the camera where the photo was taken (placed with
// placer.html), lays the photo over the model, and lets you fine-tune heading, tilt, height and lens.
function setupMatch() {
  const id = new URLSearchParams(location.search).get('match');
  if (!id) return null;
  const KEY = 'bandol-photos';
  const store = JSON.parse(localStorage.getItem(KEY) || '{}');
  const d = store[id] || { x: -20, z: 6, tx: 0, tz: 6, fov: 55, h: 1.6, pitch: 0 };
  d.h ??= 1.6; d.pitch ??= 0; d.fov ??= 55;
  let yaw = Math.atan2(d.tx - d.x, d.tz - d.z);
  // skip the intro: real materials, solid, shadows on, existing club house
  reveal.uSolid.value = 1e5; reveal.uWire.value = 0; wires.forEach((w) => { w.visible = false; });
  reveal.uClay.value = clayTarget = 0; applyLook(0); setLookUI('real');
  sun.shadow.intensity = 1;
  controls.enabled = false; controls.autoRotate = false;
  document.body.classList.add('matching');
  const ui = document.createElement('div');
  ui.id = 'match-ui';
  ui.innerHTML = `<img id="match-photo" src="assets/photos/${id}.jpg" alt="">
    <div class="match-panel">
      <div class="match-head"><span class="mono">${id}</span><span class="micro">Flèches : avancer, reculer, glisser · Glisser sur l’image : viser</span></div>
      <label>Photo <input type="range" data-k="op" min="0" max="100" value="50"></label>
      <label>Cap <input type="range" data-k="yaw" min="-180" max="180" step="0.2"></label>
      <label>Inclinaison <input type="range" data-k="pitch" min="-30" max="30" step="0.1"></label>
      <label>Hauteur <input type="range" data-k="h" min="0.3" max="14" step="0.05"></label>
      <label>Objectif <input type="range" data-k="fov" min="15" max="110" step="0.5"></label>
      <div class="match-actions"><button id="match-back">Retour</button><button id="match-save" class="cta">Enregistrer</button></div>
    </div>`;
  document.body.appendChild(ui);
  const photo = ui.querySelector('#match-photo');
  let aspect = 4 / 3; // photo height / width
  photo.onload = () => { aspect = photo.naturalHeight / photo.naturalWidth; };
  const inputs = Object.fromEntries([...ui.querySelectorAll('input')].map((i) => [i.dataset.k, i]));
  const sync = () => {
    inputs.yaw.value = THREE.MathUtils.radToDeg(yaw); inputs.pitch.value = d.pitch; inputs.h.value = d.h; inputs.fov.value = d.fov;
  };
  sync();
  photo.style.opacity = 0.5;
  ui.addEventListener('input', (e) => {
    const k = e.target.dataset.k, v = +e.target.value;
    if (k === 'op') photo.style.opacity = v / 100;
    else if (k === 'yaw') yaw = THREE.MathUtils.degToRad(v);
    else d[k] = v;
  });
  // drag on the picture to aim
  let drag = null;
  photo.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw, pitch: d.pitch }; photo.setPointerCapture(e.pointerId); });
  photo.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const k = d.fov / photo.clientWidth;
    yaw = drag.yaw + THREE.MathUtils.degToRad((e.clientX - drag.x) * k * 0.5);
    d.pitch = THREE.MathUtils.clamp(drag.pitch - (e.clientY - drag.y) * k * 0.5, -30, 30);
    sync();
  });
  photo.addEventListener('pointerup', () => { drag = null; });
  addEventListener('keydown', (e) => {
    const st = e.shiftKey ? 1 : 0.2, f = [Math.sin(yaw), Math.cos(yaw)], r = [Math.cos(yaw), -Math.sin(yaw)];
    const mv = { ArrowUp: [f, st], ArrowDown: [f, -st], ArrowLeft: [r, st], ArrowRight: [r, -st] }[e.key];
    if (!mv) return;
    e.preventDefault();
    d.x += mv[0][0] * mv[1]; d.z += mv[0][1] * mv[1];
  });
  ui.querySelector('#match-back').onclick = () => { location.href = `placer.html?photo=${id}`; };
  ui.querySelector('#match-save').onclick = () => {
    store[id] = { ...d, tx: d.x + Math.sin(yaw) * 20, tz: d.z + Math.cos(yaw) * 20 };
    localStorage.setItem(KEY, JSON.stringify(store));
    location.href = `placer.html?photo=${id}`;
  };
  const tgt = new THREE.Vector3();
  return {
    id, data: d,
    get yaw() { return yaw; }, set yaw(v) { yaw = v; sync(); },
    apply() {
      const p = local(d.x, 0, d.z);
      p.y = world.heightAt(p.x, p.z) + d.h;
      // photo shown at full viewport height: match the vertical field of view
      const hf = THREE.MathUtils.degToRad(d.fov);
      const vf = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hf / 2) * aspect));
      if (Math.abs(camera.fov - vf) > 1e-3) { camera.fov = vf; camera.updateProjectionMatrix(); }
      const pr = THREE.MathUtils.degToRad(d.pitch);
      tgt.set(p.x + Math.sin(yaw) * Math.cos(pr) * 20, p.y + Math.sin(pr) * 20, p.z + Math.cos(yaw) * Math.cos(pr) * 20);
      camera.position.copy(p);
      camera.lookAt(tgt);
      controls.target.copy(tgt);
    },
  };
}

// Debug hook for the browser console.
window.__bandol = { renderer, bloom, hdr, photo, get match() { return match; }, courtSound, heightAt: (x, z) => world.heightAt(x, z), camera, controls, scene, setMode, setInterior, goOverview, go: (id) => goHotspot(HOTSPOTS.find((h) => h.id === id)), local, reveal, composer, get gtao() { return gtao; } };
