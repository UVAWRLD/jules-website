import { buildProject } from './project.js';
import * as THREE from 'three';
import { coast } from './coast.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HighlightPass } from './glow.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { ACCESS, CLUB, COLORS, HOTSPOTS, GEO, PADEL, TENNIS_SURFACE, NOT_TENNIS } from './config.js';
import { siteVisibility } from './visibility.js';
import { buildTerrain } from './terrain.js';
import { buildClubhouse, setProps } from './clubhouse.js';
import { createUI } from './ui.js';
import { loadPBR, GROUND } from './materials.js';
import { reveal, probes, patchScene, revealDots } from './reveal.js';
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
const params = new URLSearchParams(location.search);
const measure = params.has('bench');
const fixedBench = measure && params.has('hd');
const mobile = !fixedBench && innerWidth <= 720;
const survey = !measure && !params.get('match') && !reduced;
const $ = (s) => document.querySelector(s);

// --- Renderer, scene, camera --------------------------------------------------
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const density = () => Math.min(devicePixelRatio, 1.75, Math.max(1, Math.sqrt(4e6 / (innerWidth * innerHeight))));
renderer.setPixelRatio(density());
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // the site is static: redraw the shadow map only when something changes
let shadowDirty = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
// Pale Mediterranean sky at eye level, warm paper for the scale model.
const bgCanvas = Object.assign(document.createElement('canvas'), { width: 4, height: 512 });
const bgTex = new THREE.CanvasTexture(bgCanvas); bgTex.colorSpace = THREE.SRGBColorSpace;
const BG = { dark: ['#a9c8d9', '#edece4', '#e4dfd7'], light: ['#f4f2ee', '#ebe8e2', '#dedad3'] };
const mixHex = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
function drawBackdrop(t) {
  const x = bgCanvas.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512);
  [0, 0.55, 1].forEach((o, i) => g.addColorStop(o, mixHex(BG.dark[i], BG.light[i], t)));
  x.fillStyle = g; x.fillRect(0, 0, 4, 512); bgTex.needsUpdate = true;
}
drawBackdrop(0);
scene.background = bgTex;
const horizon = coast(reveal.uClay);
scene.add(horizon);
scene.fog = new THREE.Fog(0xece8e1, 62, 268);

// Long lens: a flatter, near-axonometric view (less perspective skew), like a model shot from afar.
const FOV = mobile ? 30 : 21;
const LENS = Math.tan((32 * Math.PI) / 360) / Math.tan((FOV * Math.PI) / 360); // distance factor vs. the old 32° lens
const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.5, 4000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 2.4 * LENS;
controls.maxDistance = 650 * LENS;
controls.zoomSpeed = 0.8;

// Morning sun over the sea (south-east): lights the east front and the south terraces. HDRI for fill.
const sun = new THREE.DirectionalLight(0xfff1e4, 2.5);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(2048);
sun.shadow.bias = -.000031;
sun.shadow.normalBias = 0.05;
sun.shadow.intensity = 0;
const sc = sun.shadow.camera;
sc.left = sc.bottom = -165; sc.right = sc.top = 165; sc.near = 1; sc.far = 700;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xd6e2f0, 0xa88866, 0.35);
scene.add(hemi);

// --- Load ---------------------------------------------------------------------
const pct = $('#loader-pct');
let loaded = 0; const TOTAL = 13; // includes the first frame
const step = (p) => p.then((v) => { const f = ++loaded / TOTAL; pct.textContent = String(Math.round(f * 100)).padStart(2, '0'); document.body.style.setProperty('--p', f.toFixed(3)); return v; });
const json = (url) => fetch(url).then((r) => r.json());
const gltf = new GLTFLoader();
// Use the same pinned Three release as the import map. Keep the originals
// available for browsers or site policies without WebAssembly / blob workers.
const draco = typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined'
  ? import('three/addons/loaders/DRACOLoader.js').then(({ DRACOLoader }) => new DRACOLoader()
    .setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.171.0/examples/jsm/libs/draco/gltf/')
    .setWorkerLimit(2)).catch(() => null)
  : null;
let compressedModels = 0;
// Models ship as glTF JSON + base64 buffer text (the host serves neither .gltf/.bin nor .glb);
// GLTFLoader reads the decoded buffer via a temporary object URL.
async function model(name) {
  try {
    const base = `assets/models/${name}/`;
    if (name !== 'tennis_racket' && draco) {
      const decoder = await draco;
      if (decoder) {
        try {
          const asset = await new GLTFLoader().setDRACOLoader(decoder).loadAsync(base + name + '.draco.json');
          compressedModels++;
          return asset.scene;
        } catch (error) { console.warn('Draco fallback', name, error); }
      }
    }
    const [doc, b64] = await Promise.all([json(base + name + '.json'), fetch(base + name + '.bin.txt').then((r) => r.text())]);
    const raw = atob(b64.trim()), bin = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
    // GLTFLoader can consume a binary object URL directly, avoiding another large buffer copy.
    const url = URL.createObjectURL(new Blob([bin], { type: 'application/octet-stream' }));
    try {
      doc.buffers[0].uri = url;
      return (await gltf.parseAsync(doc, base)).scene;
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (e) { console.warn('model', name, e); return null; }
}

// Decode the Blender fields once, alongside the original site assets. Old
// browsers can use the HDR sky and contact pass alone if gzip is unavailable.
async function field(file, bytes) {
  const response = await fetch('assets/relief/' + file);
  if (!response.ok) throw new Error(file);
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength === bytes) return buffer;
  if (file.endsWith('.gz') && typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    const data = await new Response(stream).arrayBuffer();
    if (data.byteLength === bytes) return data;
  }
  throw new Error('Unsupported field ' + file);
}
async function loadRelief() {
  const optional = p => p.catch(e => { console.warn('Bandol relief', e); return null; });
  const [soil, banks, sky, lower, upper] = await Promise.all([
    optional(new THREE.TextureLoader().loadAsync('assets/relief/soil.jpg')),
    optional(field('banks.bin', 2 * 121 * 121)),
    optional(field('sky.gz', 96 * 36 * 160)),
    ...['parvis', 'etage'].map(id => optional(new THREE.TextureLoader().loadAsync(`assets/relief/${id}.jpg${id === 'parvis' ? '?v=studio1' : ''}`))),
  ]);
  if (lower && upper) {
    lower.colorSpace = upper.colorSpace = THREE.SRGBColorSpace;
    probes.lower.value = lower;
    probes.upper.value = upper;
  }
  if (soil) soil.colorSpace = THREE.SRGBColorSpace;
  if (sky) {
    const tex = new THREE.Data3DTexture(new Uint8Array(sky), 96, 36, 160);
    tex.format = THREE.RedFormat;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    probes.sky.value = tex;
  }
  return { soil, banks: banks && new Int16Array(banks) };
}

const [relief, ortho, terrain, site, buildings, hdr, textureSets, gilera, vespa, padelRacket, tennisRacket] = await Promise.all([
  loadRelief(),
  step(new THREE.TextureLoader().loadAsync('assets/ortho.jpg')),
  step(json('data/terrain.json')),
  step(json('data/site.json')),
  step(json('data/buildings.json')),
  // the real high-dynamic-range sky (not an 8-bit copy): bright sun glints on glass, alu and zinc; also lights the photo render
  step(new RGBELoader().setDataType(THREE.FloatType).loadAsync('assets/hdri/lenong_2_1k.hdr').then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; return t; })
    .catch(() => new THREE.TextureLoader().loadAsync('assets/hdri/lenong_2_1k.jpg').then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t; })).catch(() => null)),
  step(loadPBR(renderer, { hi: true, omit: ['teak', 'alu'] })),
  step(model('gilera_runner')),
  step(model('vespa')),
  step(model('padel_racket')),
  step(model('tennis_racket')),
  step(loadPeople().catch((e) => console.warn('people', e))),
  step(Promise.all([
    document.fonts.load('400 16px Geist'), document.fonts.load('400 16px "Geist Mono"'), document.fonts.load('400 32px "Instrument Serif"'),
  ]).catch(() => {})),
]);
(await draco)?.dispose();
if (measure) console.info('Draco models loaded', compressedModels);
ortho.colorSpace = THREE.SRGBColorSpace;
ortho.anisotropy = renderer.capabilities.getMaxAnisotropy();
let environment;
if (hdr) {
  const pm = new THREE.PMREMGenerator(renderer);
  // The photographic sky has a second, very low sun with radiance reaching
  // 113,000. Keep the highlights for metal and glass, but let the directional
  // source provide the shadow-casting daylight. This also avoids FP16 overflow.
  let src = hdr;
  if (hdr.type === THREE.FloatType) {
    const d = hdr.image.data, h = new Uint16Array(d.length);
    for (let i = 0; i < d.length; i++) h[i] = THREE.DataUtils.toHalfFloat(Math.min(d[i], 55));
    src = new THREE.DataTexture(h, hdr.image.width, hdr.image.height, hdr.format, THREE.HalfFloatType);
    Object.assign(src, { mapping: hdr.mapping, colorSpace: hdr.colorSpace, flipY: hdr.flipY, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    src.needsUpdate = true;
  }
  environment = pm.fromEquirectangular(src);
  scene.environment = environment.texture;
  if (src !== hdr) src.dispose();
  scene.environmentIntensity = 0.7;
  scene.environmentRotation.y = 2.2;
  pm.dispose(); // hdr itself is kept: the path tracer samples it directly
}
setProps({ gilera, vespa, padel: padelRacket, tennis: tennisRacket });

// Courts first, so the pines keep clear of them.
const tennis = site.pitches.filter((p) => !NOT_TENNIS.includes(p.id)).map((p) => ({ p, f: courtFrame(p.pts) }));
const padelFrames = PADEL.map((d) => ({ c: new THREE.Vector2(d.x, d.z), ang: d.ang, W: 11, L: 21 }));
const frames = [...tennis.map((t) => t.f), ...padelFrames];
const avoid = (x, z) => frames.some((f) => inFrame(f, x, z, 3));

const world = await buildTerrain(scene, { ortho, terrain, buildings, avoid, survey, relief });
const updateVisibility = siteVisibility(world);
const Y0 = world.clubY;
GROUND.value = Y0;
const clubOrigin = new THREE.Vector3(CLUB.x, Y0, CLUB.z);
probes.origin.value.copy(clubOrigin);
const local = (x, y, z) => new THREE.Vector3(CLUB.x + x, Y0 + y, CLUB.z + z);

const courts = new THREE.Group();
courts.name = 'courts';
let gate;
tennis.forEach(({ p, f }) => {
  const others = frames.filter((o) => o !== f);
  let wicket;
  if (p.id === ACCESS.pitch) {
    const co = Math.cos(f.ang), si = Math.sin(f.ang);
    wicket = (CLUB.z + ACCESS.z - f.c.y - f.W / 2 * si) / co;
    gate = { x: f.c.x - CLUB.x - f.W / 2 * co + wicket * si,
      y: footing(f, world.heightAt).y - Y0, skew: si / co };
  }
  courts.add(tennisCourt(p.pts, TENNIS_SURFACE[p.id] || 'hard', world.heightAt, {
    wicket, fenceSkip: (mid) => others.some((o) => inFrame(o, mid.x, mid.y, 1.5)),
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
const clubs = {
  before: buildClubhouse('before'),
  after: buildProject(
    { gilera, vespa, padel: padelRacket, tennis: tennisRacket },
    (x, z) => world.heightAt(CLUB.x + x, CLUB.z + z) - Y0, gate
  ),
};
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
clubs.before.root.visible = false;
// Fewer, larger meshes: the same image for a fraction of the draw calls (see merge.js).
if (!/[?&]off=[^&]*merge/.test(location.search)) {
  const st = [mergeStatic(courts), ...Object.values(clubs).map((c) =>
    mergeStatic(c.root, [c.roofs, c.upper, c.upRoof, c.upperInterior, c.interior]))];
  console.info('merged meshes', st.map((x) => `${x.before}→${x.after}`).join(' · '));
}
const settleVariants = () => { clubs.before.root.visible = mode === 'before'; clubs.after.root.visible = mode === 'after'; shadowDirty = true; };
const SCAN_FROM = CLUB.x - 54, SCAN_TO = CLUB.x + 39;
let mode = 'after';
let scan = null; // { from, to, t0, dur }

function setClip(s) { planes.after.constant = s; planes.before.constant = -s; }
setClip(1e4);

function setMode(next, animate = true) {
  if (next === mode && (animate || !scan)) return;
  wake();
  mode = next;
  ui.setMode(mode);
  const to = mode === 'after' ? SCAN_TO : SCAN_FROM;
  const from = scan ? planes.after.constant : mode === 'after' ? SCAN_FROM : SCAN_TO;
  if (!animate || reduced) {
    scan = null;
    reveal.uCut.value.z = 0;
    ui.setScan(null);
    setClip(mode === 'after' ? 1e4 : -1e4);
    settleVariants();
    return;
  }
  clubs.before.root.visible = clubs.after.root.visible = true;
  scan = { from, to, t0: performance.now(), dur: 2100, dir: to > from ? 1 : -1 };
  reveal.uCut.value.set(from, CLUB.z, 0, 0);
}

// --- Interior cut-away ---------------------------------------------------------
// level 0: the ground floor, roofs and upper storey lifted off; level 1: the R+1, only its gable roof lifted.
let interior = false, level = 0;
function setInterior(on, lv = 0) {
  wake();
  probes.strength.value = on ? .58 : 1; // the cutaway opens to the sky
  interior = on; level = on ? lv : 0;
  const up = on && level === 1;
  const c = clubs.after;
  c.roofs.visible = !on || up;
  c.upper.visible = !on || up;
  c.upRoof.visible = !up;
  shadowDirty = true;
  ui.setInterior(on);
}

// --- Camera choreography ---------------------------------------------------------
// Keep the renovated building and the pergola together on the opening screen.
const OVERVIEW = { pos: new THREE.Vector3(), target: local(2, 2.4, 3.8) };
function fitOverview() {
  if (params.has('aerial')) {
    OVERVIEW.target.copy(local(-7, 1, 6));
    OVERVIEW.pos.copy(local(27, 190, 22));
    return;
  }
  // The opening view of the live site: the whole Capelan from high up, the club house in the middle.
  const phone = innerWidth <= 720;
  OVERVIEW.target.copy(phone ? local(4, 0, 40) : local(4, 0, 26));
  OVERVIEW.pos.copy(OVERVIEW.target).add(phone
    ? new THREE.Vector3(Math.sin(0.524) * Math.cos(0.314), Math.sin(0.314), Math.cos(0.524) * Math.cos(0.314)).multiplyScalar(420)
    : new THREE.Vector3(80, 132, 158).multiplyScalar(LENS));
}
fitOverview();
let fly = null;
const easeOut = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
function flyTo(pos, target, dur = 1700, fov = FOV) {
  wake();
  if (reduced) dur = 1;
  fly = { f0: camera.fov, f1: fov, p0: camera.position.clone(), t0: controls.target.clone(), p1: pos.clone(), t1: target.clone(), s: performance.now(), dur };
  controls.enabled = false;
}

let currentStop = null;
function frameStop(h, duration) {
  const a = local(...h.anchor);
  const phone = innerWidth <= 720;
  const usable = phone ? innerWidth * .91 : Math.max(260, innerWidth - 508);
  const height = phone ? innerHeight * .6 : innerHeight * .76;
  const space = Math.min(usable, height * (h.interior ? 1.17 : 1.48));
  // At the long overview focal length the lens sits behind the court
  // fence or among the crowns. Fit a wider lens to the same plan anchor.
  const half = h.width * innerHeight / (2 * space);
  const reach = { terrasse2: 9.25, entree: 10.7, scooters: 8.4, extension: 10.2, cour: 13, acces: 12 };
  const fov = h.interior ? FOV : THREE.MathUtils.clamp(
    Math.atan(half / (reach[h.id] || 18)) * 360 / Math.PI, FOV, phone ? 82 : 53);
  // On portrait screens the FOV limit can push the eye into the hedge.
  const distance = Math.min(h.id === 'entree' ? 10.9 : Infinity, half / Math.tan(fov * Math.PI / 360));
  const eye = new THREE.Vector3(...h.cam).multiplyScalar(distance);
  flyTo(eye.add(a), a, duration, fov);
}
function goHotspot(h) {
  if (h.interior) {
    setMode('after', false);
    setInterior(true, h.level);
  } else if (interior) setInterior(false);
  currentStop = h;
  frameStop(h, 1080);
  controls.autoRotate = false;
}
function goOverview() {
  currentStop = null;
  if (interior) setInterior(false);
  flyTo(OVERVIEW.pos, OVERVIEW.target, 1900);
  controls.autoRotate = false;
}

// --- UI ---------------------------------------------------------------------------
const hut = HOTSPOTS.find((h) => h.id === 'cabanon');
hut.anchor[1] += world.heightAt(CLUB.x + hut.anchor[0], CLUB.z + hut.anchor[2]) - Y0;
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
  onMode: setMode,
  onClose: () => goOverview(),
});

// --- Loop ---------------------------------------------------------------------------
ui.setMode(mode);
const v3 = new THREE.Vector3();
const view = { x: 0, y: 0 };
const clock = new THREE.Clock();
let tiltIn = 0, introShadow = 0, lastSig = 0, still = 0, galK = 0, galRest = 0;
const lastM = new Float64Array(16), lastP = new Float64Array(16);
const readout = $('#coords');
let lastReadout = '';
// Keep the frame rate up: step the resolution down when frames run long, back up when there is room.
let PR_MAX = density();
let pr = PR_MAX, frameAvg = 1 / 60, prCheck = 0, prDown = 0;
function adaptResolution(dt, now) {
  if (innerWidth <= 720 || intro || dt > 0.25 || document.hidden || still > 5) return;
  frameAvg += (dt - frameAvg) * 0.05;
  if (now - prCheck < 1500) return;
  prCheck = now;
  const floor = Math.min(PR_MAX, 1.25);
  let next = pr;
  if (frameAvg > 1 / 42 && pr > floor) { next = Math.max(floor, pr - 0.25); prDown = now; }
  else if (frameAvg < 1 / 57 && pr < PR_MAX && now - prDown > 12000) next = Math.min(PR_MAX, pr + 0.25);
  if (next === pr) return;
  pr = next;
  renderer.setPixelRatio(pr); composer.setPixelRatio(pr);
}
// Sleep once the fitted view has settled. OrbitControls, the sheet, the
// gallery and scripted flights can all wake it without a polling loop.
let sleeping = false, stopped = false, showLast = null;
function wake() {
  if (!sleeping || stopped) return;
  sleeping = false;
  still = 0;
  clock.getDelta();
  requestAnimationFrame(tick);
}
controls.addEventListener('start', wake);
controls.addEventListener('change', wake);
const observeState = new MutationObserver(wake);
observeState.observe(document.body, { attributes: true, attributeFilter: ['class'] });
function tick() {
  if (stopped) return;
  if (bench && !bench.start(tick)) return;
  const dt = clock.getDelta();
  const now = performance.now();
  if (!match) updateCourtSound(now);

  if (fly) {
    const t = Math.min(1, (now - fly.s) / fly.dur), e = easeOut(t);
    if (fly.f0 !== fly.f1) {
      camera.fov = THREE.MathUtils.lerp(fly.f0, fly.f1, e);
      camera.updateProjectionMatrix();
    }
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
      if (!manualLook) sweep = now + 900;
      reveal.uSolid.value = 1e5; reveal.uWire.value = 0;
      for (const w of wires.splice(0)) {
        scene.remove(w);
        w.geometry.dispose();
        w.material.dispose();
      }
      world.dotsGeo = null;
      sun.shadow.intensity = 1; shadowDirty = true;
      document.body.classList.remove('revealing');
    }
  }
  // Contact shadows settle in once the camera stops, on every screen size.
  gtao.enabled = !intro && !scan && !fly && still >= 2;

  // After the white model has formed, real materials spread out from the club house.
  if (sweep && manualLook) {
    // A click during the wave continues or reverses it from its current
    // radius. Resetting the radius here would flash an all-white frame.
    const radius = reveal.uReal.value + (clayTarget ? -1 : 1) * 480 * Math.min(dt, .05);
    reveal.uReal.value = Math.max(-30, Math.min(440, radius));
    applyLook(1 - (reveal.uReal.value + 30) / 470);
    if (radius <= -30 && clayTarget) sweep = 0;
    if (radius >= 440) endSweep();
  } else if (sweep && now > sweep) {
    const p = Math.min(1, (now - sweep) / 5200), e = 0.5 - 0.5 * Math.cos(Math.PI * p);
    reveal.uReal.value = -30 + 470 * e;
    applyLook(1 - e);
    if (p >= 1) endSweep();
  }

  // Look: Réel <-> Maquette
  const cv = reveal.uClay.value;
  if (!sweep && Math.abs(clayTarget - cv) > 0.001) {
    const c = cv + (clayTarget - cv) * Math.min(1, dt * 3.2);
    reveal.uClay.value = Math.abs(clayTarget - c) < 0.002 ? clayTarget : c;
    applyLook(reveal.uClay.value);
  }
  // Keep enough depth precision for the 15 mm forecourt reveal at aerial
  // scale. GTAOPass reads the current camera projection on each render.
  const viewDistance = camera.position.distanceTo(controls.target);
  horizon.visible = reveal.uClay.value < .999 && viewDistance < 125 &&
    (camera.position.y - controls.target.y) / viewDistance < Math.sin(camera.fov * Math.PI / 360 + .18);
  scene.fog.near = viewDistance + 18;
  scene.fog.far = viewDistance + 224 + reveal.uClay.value * 320;
  const near = viewDistance < 42 ? .35 : viewDistance < 115 ? 1.5 : viewDistance < 300 ? 6 : 18;
  if (camera.near !== near) {
    camera.near = near;
    camera.updateProjectionMatrix();
  }
  // Diorama blur by distance
  {
    const d = camera.position.distanceTo(controls.target);
    if (measure) tiltIn = 1;
    tiltIn += ((intro ? 0 : 1) - tiltIn) * Math.min(1, dt * 0.8); // keep the dot survey sharp, then ease the diorama blur in
    const k = THREE.MathUtils.smoothstep(d, 96 * LENS, 320 * LENS) * (reduced || match ? 0 : 1) * tiltIn;
    tiltH.enabled = tiltV.enabled = k > 0.02;
    tiltH.uniforms.h.value = (1.2 * k) / (fixedBench ? 1280 : innerWidth);
    tiltV.uniforms.v.value = (1.2 * k) / (fixedBench ? 720 : innerHeight);
  }

  // Avant / Après open: the scene behind the card fades to grey and goes soft, more so towards the edges.
  {
    const open = document.body.classList.contains('gallery-open');
    if (open || galK) {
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
  }

  world.water.material.userData.uTime.value = measure || reduced ? 0 : now / 1000;

  controls.update();
  if (match) match.apply();
  faceCamera(camera);
  camera.updateMatrixWorld(); // project the pins with this frame's camera, not last frame's

  // Keep the subject clear of the panel: shift the projection, not the camera.
  {
    const open = document.body.classList.contains('panel-open');
    const mobile = innerWidth <= 720;
    const full = document.body.classList.contains('panel-full'); // phones: the sheet's tucked or pulled up
    const title = !open && !document.body.classList.contains('explored') && !match;
    const tx = open && !mobile ? Math.min(244, innerWidth * .32) : title && !mobile ? -innerWidth * .085 : 0;
    const ty = mobile ? innerHeight * (open ? (full ? .27 : .1) : title ? .065 : 0) : 0;
    view.x += (tx - view.x) * Math.min(1, dt * 5);
    view.y += (ty - view.y) * Math.min(1, dt * 5);
    if (Math.abs(view.x) + Math.abs(view.y) > 0.5) camera.setViewOffset(innerWidth, innerHeight, view.x, view.y, innerWidth, innerHeight);
    else if (camera.view?.enabled) camera.clearViewOffset();
  }

  // pins
  const w = innerWidth, h = innerHeight;
  // During inspection, clear the centre so labels don't cover the fitted room.
  const showPins = viewDistance < 86 * LENS && !currentStop && !match && document.body.classList.contains('explored');
  if (showPins || showLast !== showPins) HOTSPOTS.forEach((hs, k) => {
    const show = showPins && !hs.interior;
    hs._line.visible = show;
    if (!show) { ui.placePin(k, 0, 0, false); return; }
    v3.copy(anchors[k]).project(camera);
    const visible = v3.z > -1 && v3.z < 1 && Math.abs(v3.x) < 1 && Math.abs(v3.y) < 1;
    ui.placePin(k, (v3.x * .5 + .5) * w, (-v3.y * .5 + .5) * h, visible);
  });

  showLast = showPins;

  // material callouts follow their anchors
  ui.callouts.forEach((c) => {
    v3.copy(c.world ??= local(...c.at)).project(camera);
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
  // At room scale use the same shadow budget over a smaller patch of ground.
  const span = interior ? 11 : currentStop ? 18 : viewDistance < 94 ? 32 : viewDistance < 210 ? 69 : 165;
  if (sc.right !== span || shadowDirty) {
    sun.target.position.copy(controls.target);
    sun.position.set(90, 150, 115).add(controls.target);
    sc.left = sc.bottom = -span;
    sc.right = sc.top = span;
    sc.updateProjectionMatrix();
    sun.shadow.normalBias = Math.max(.009, span / 1750);
    sun.shadow.bias = -Math.min(.00016, span / 910000);
    shadowDirty = true;
  }
  if (scan || shadowDirty || (intro && ++introShadow % 4 === 0)) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
  // Measure camera motion to pause the renderer while the visitor reads a card.
  const me = camera.matrixWorld.elements, pe = camera.projectionMatrix.elements, ru = reveal;
  const sig = ru.uClay.value + ru.uReal.value * 3 + ru.uSolid.value * 5 + ru.uWire.value * 7 + ru.uCut.value.x * 11 + ru.uCut.value.w * 13
    + renderer.toneMappingExposure * 17 + tiltH.uniforms.h.value * 1e4 + (tiltH.enabled ? 29 : 0) + galK * 31;
  // the orbit's ease-out never quite reaches 0: moves under a tenth of a pixel count as still
  let moved = Math.abs(sig - lastSig) > 1e-4; // the diorama blur eases in forever too
  const tol = 1e-4 * camera.position.distanceTo(controls.target); // ~1/20 px of movement at that distance
  for (let i = 0; i < 16 && !moved; i++) moved = Math.abs(me[i] - lastM[i]) > (i >= 12 ? tol : 1e-4) || Math.abs(pe[i] - lastP[i]) > 1e-5;
  still = moved ? 0 : still + 1; lastSig = sig; lastM.set(me); lastP.set(pe);
  // Keep visible water moving at half rate, including exterior stops.
  const seaAnimating = !reduced && !interior && reveal.uClay.value < 1 &&
    world.water.geometry.drawRange.count > 0;
  const rest = still > 30 && !renderer.shadowMap.needsUpdate && !intro && !scan && !fly && !sweep
    && ((currentStop && !seaAnimating) || (still & 1) === 1);
  // Behind the open Avant / Après card the blurred frame is held as it is: nothing is drawn at all.
  const held = galRest > 3;
  if (!bench && !held && still <= 5) adaptResolution(dt, now);
  // Restore full pixel density as soon as the view settles, independent of device speed.
  if (still === 12 && !fly && !scan && pr < PR_MAX) {
    pr = PR_MAX;
    renderer.setPixelRatio(pr); composer.setPixelRatio(pr);
    frameAvg = 1 / 60; prCheck = now;
  }
  if (!photo.render() && !rest && !held) {
    updateVisibility(photo.active ? null : camera, renderer.shadowMap.needsUpdate);
    drawFrame();
  }
  bench?.finish();
  if (!measure && !match && !photo.active && !fly && !scan && !intro && !sweep &&
      (held || (still > 30 && !seaAnimating))) {
    sleeping = true;
    return;
  }
  requestAnimationFrame(tick);
}

addEventListener('resize', () => {
  if (fixedBench) return;
  wake();
  PR_MAX = density();
  if (!measure && pr !== PR_MAX) {
    pr = PR_MAX;
    renderer.setPixelRatio(pr);
    composer.setPixelRatio(pr);
  }
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  photo.resize();
  fitOverview();
  if (!photo.active && !match) {
    if (currentStop) frameStop(currentStop, 1);
    else if (!document.body.classList.contains('explored')) flyTo(OVERVIEW.pos, OVERVIEW.target, 1);
  }
  still = 0;
  galRest = 0;
});

// --- Post: MSAA buffer, ground-contact AO, tone mapping -----------------------------
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
// Preserve four samples on the scene. Fullscreen passes draw continuous
// triangles and never need multisampling or a second depth buffer.
const composer = new EffectComposer(renderer, rt);
composer.renderTarget1.samples = 0;
composer.renderTarget1.depthBuffer = false;
function drawFrame() {
  // The number of enabled post passes can change between frames.
  composer.readBuffer = composer.renderTarget2;
  composer.writeBuffer = composer.renderTarget1;
  composer.render();
}
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
gtao.updateGtaoMaterial({ radius: .83, distanceExponent: 1.4, thickness: .64, scale: 1.0, samples: 12 });
gtao.blendIntensity = .75;
// The normal prepass treats an entire needle card as a solid quad and
// glass as an opaque wall. Leave only the actual opaque volumes for GTAO.
const overrideVisibility = gtao.overrideVisibility.bind(gtao);
gtao.overrideVisibility = () => {
  overrideVisibility();
  scene.traverseVisible(o => {
    if (o === horizon || o.material?.transparent || o.material?.alphaTest > 0) o.visible = false;
  });
};
composer.addPass(gtao);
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
const output = new OutputPass(), bloom = new HighlightPass(output);
composer.addPass(bloom);
composer.addPass(output);

// --- Rendu photo: the same view, path traced (see photo.js) ---------------------------
const photo = createPhotoMode({
  renderer, scene, camera, sun,
  env: hdr?.isDataTexture ? hdr : null,
  isClay: () => reveal.uClay.value > 0.5,
  raster: drawFrame,
  onEnter() {
    wake();
    updateVisibility(null); // the tracer needs off-camera reflections and bounce light
    fly = null; controls.autoRotate = false; controls.enabled = false;
    if (scan) { setClip(mode === 'after' ? 1e4 : -1e4); reveal.uCut.value.z = 0; scan = null; ui.setScan(null); settleVariants(); }
  },
  onExit() { controls.enabled = true; still = 0; },
});
$('#photo-btn').addEventListener('click', () => photo.enter());

// --- Look: real materials or white architectural model -------------------------------
let clayTarget = 0, sweep = 0, manualLook = false;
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

function endSweep() {
  sweep = 0; reveal.uReal.value = -100; reveal.uClay.value = clayTarget = 0; applyLook(0); setLookUI('real');
}
const LOOK = {
  hemi: [new THREE.Color(0xd6e2f0), new THREE.Color(0xffffff)],
  sun: [new THREE.Color(0xfff1e4), new THREE.Color(0xfff4e8)],
  fog: [new THREE.Color(0xece8e1), new THREE.Color(0xe6e2db)],
};
function applyLook(t) {
  drawBackdrop(t);
  hemi.color.lerpColors(LOOK.hemi[0], LOOK.hemi[1], t);
  hemi.intensity = .78 + .32 * t;
  scene.environmentIntensity = .71 - .01 * t;
  sun.intensity = 3.25 - .75 * t;
  sun.color.lerpColors(LOOK.sun[0], LOOK.sun[1], t);
  scene.fog.color.lerpColors(LOOK.fog[0], LOOK.fog[1], t);
  renderer.toneMappingExposure = .9 + .22 * t;
  document.body.classList.add('clay');
  document.body.classList.toggle('look-real', t < 0.5);
}
function setLook(v) {
  wake();
  manualLook = true;
  clayTarget = v === 'clay' ? 1 : 0;
  setLookUI(v);
  if (reduced) { reveal.uClay.value = clayTarget; applyLook(clayTarget); }
}
document.querySelector('#look').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-look]');
  if (!b) return;
  setLook(b.dataset.look);
});

// --- Intro: the whole site draws as a wireframe, then fills in with its form ----------
reveal.uCenter.value.set(CLUB.x, CLUB.z + 8);
// Intro survey: a cloud of tiny dots sampled over every surface (ground, buildings, courts, club),
// drawn outward from the club house before the solid form fills in behind it.
scene.updateMatrixWorld(true);
// All model and terrain transforms are now baked. Cutaways toggle visibility,
// while player billboards and the sun are the only moving scene objects.
scene.traverse(o => {
  if (o === scene || o === sun || o === sun.target || o.userData.figure) return;
  o.matrixAutoUpdate = false;
  o.matrixWorldAutoUpdate = false;
});
function surfaceDots(roots, perM2, cap) {
  const out = [], p = new THREE.Vector3();
  const meshes = [];
  roots.forEach((r) => r.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.figure || o.userData.glass || o.material?.transparent || !o.visible) return;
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
if (survey) {
  const geo = (roots, d, cap) => surfaceDots(roots, d, cap);
  [[geo([clubs.after.root], 18, 120000), 0.34], [geo([courts], 1.8, 180000), 0.62], [geo([world.neighbours], 1.4, 320000), 0.66], [world.dotsGeo, 0.78]]
    .forEach(([g, size]) => { const d = revealDots(g, size); scene.add(d); wires.push(d); });
}
for (const c of Object.values(clubs)) c.root.traverse((o) => {
  if (o.userData.figure) return;
  (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []).forEach((m) => {
    m.userData.fresh = true;
    m.userData.probes = c === clubs.after && !m.transparent;
  });
});
leadMat.userData.clay = { amt: 0 };
const buildingMaterials = patchScene(scene, survey);
let intro = 0;
// Capture the same finished Réel scene before starting the paper reveal.
reveal.uSolid.value = 1e5;
sun.shadow.intensity = 1;
applyLook(0);
setLookUI('real', false);
camera.position.copy(OVERVIEW.pos);
if (!reduced) camera.position.sub(OVERVIEW.target).multiplyScalar(1.14).add(OVERVIEW.target);
controls.target.copy(OVERVIEW.target);
controls.update();

// Static surroundings seen from the terrace. Keep this out of the animation
// loop and out of the survey sweep, where the surroundings are still forming.
const courtView = new THREE.WebGLRenderTarget(512, 256, {
  type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
});
function captureCourt() {
  const glass = clubs.after.glass;
  const eye = new THREE.PerspectiveCamera(90, 2, .15, 450);
  eye.position.copy(local(7.1, 2.05, -.1));
  eye.lookAt(local(16, 2.05, -.1));
  glass.userData.probeEye.value.copy(eye.position);
  const target = renderer.getRenderTarget();
  const wasVisible = horizon.visible;
  horizon.visible = true;
  const glazing = buildingMaterials.get(glass) || glass;
  glazing.visible = glass.visible = false;
  try {
    renderer.setRenderTarget(courtView);
    renderer.render(scene, eye);
    glass.userData.capture.value = courtView.texture;
  } finally {
    renderer.setRenderTarget(target);
    glazing.visible = glass.visible = true;
    horizon.visible = wasVisible;
  }
}

// Only warm the opening view. Compiling hidden alternatives, the whole town
// and the blurred gallery before Entrer increases both memory use and latency.
async function warmUp() {
  if (renderer.compileAsync) {
    await Promise.race([renderer.compileAsync(scene, camera), new Promise(r => setTimeout(r, 2500))])
      .catch(e => console.warn('warm-up', e));
  }
  renderer.shadowMap.needsUpdate = true;
  captureCourt();
  if (survey) {
    reveal.uSolid.value = sun.shadow.intensity = 0;
    reveal.uClay.value = clayTarget = 1;
    applyLook(1);
    setLookUI('clay', false);
    camera.position.copy(local(60, 560, 420).sub(OVERVIEW.target).multiplyScalar(LENS * .9).add(OVERVIEW.target));
    controls.update();
  }
  drawFrame();
}
await step(warmUp());
const match = setupMatch();
const bench = measure ? (await import('./benchmark.js')).benchmark({
  renderer, composer, camera, controls, local, setInterior, fixedBench,
}) : null;
// Respect reduced motion after Entrer.
const begin = () => requestAnimationFrame(() => {
  document.body.classList.add('ready');
  $('#loader').inert = true;
  if (match || bench) { tick(); return; }
  if (survey) {
    intro = performance.now();
    document.body.classList.add('revealing');
    startupSound();
  }
  flyTo(OVERVIEW.pos, OVERVIEW.target, survey ? 6400 : 1250);
  tick();
});
document.body.classList.add('loaded');
if (match || bench) begin();
else {
  const enter = $('#enter');
  enter.hidden = false;
  enter.focus({ preventScroll: true });
  enter.addEventListener('click', begin, { once: true });
}
canvas.addEventListener('pointerdown', () => {
  if (photo.active || match) return;
  document.body.classList.add('explored');
  controls.autoRotate = false;
  fly = null;
  controls.enabled = true;
});
controls.addEventListener('end', () => { shadowDirty = true; });

// --- Photo match: index.html?match=IMG_0988 puts the camera where the photo was taken (placed with
// placer.html), lays the photo over the model, and lets you fine-tune heading, tilt, height and lens.
function setupMatch() {
  const id = new URLSearchParams(location.search).get('match');
  if (!id) return null;
  setMode('before', false);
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


// A persisted page may be revived by Back with its WebGL context intact.
// On a real exit release each shared GPU resource exactly once.
addEventListener('pagehide', event => {
  if (event.persisted || stopped) return;
  stopped = true;
  observeState.disconnect();
  controls.dispose();
  photo.exit();
  const assets = new Set([bgTex, hdr, environment, sun.shadow, courtView, probes.sky.value, probes.lower.value, probes.upper.value]);
  const material = m => {
    if (!m || assets.has(m)) return;
    assets.add(m);
    for (const value of Object.values(m)) if (value?.isTexture) assets.add(value);
  };
  for (const set of Object.values(textureSets)) {
    for (const value of Object.values(set)) if (value?.isTexture) assets.add(value);
  }
  scene.traverse(o => {
    if (o.geometry) assets.add(o.geometry);
    if (o.isInstancedMesh) assets.add(o);
    if (Array.isArray(o.material)) o.material.forEach(material);
    else material(o.material);
    material(o.customDepthMaterial);
  });
  for (const asset of assets) asset?.dispose();
  for (const pass of composer.passes) pass.dispose?.();
  composer.dispose();
  renderer.dispose();
});
