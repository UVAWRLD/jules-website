// A 3D phone on a Projects card (the Bandol card): a titanium phone, built here from simple
// shapes (no model file to load or license), with the project's looping screen recording
// playing on its screen. It sways gently on its own; drag it to turn it (never so far
// that its back shows) and it settles back when let go. Its first frame is on the screen until
// the recording plays, so it shows even where video will not autoplay (Low Power Mode).
// three.js is only fetched when the card nears the screen (src/projects.js), and the phone only
// draws while it is on screen.
//
//   mountPhone(fig)   fig: the card's <figure class="pj-phone"> with its <video> and poster <img>

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// sizes in decimetres, from a 6.1" phone: 70.6 x 146.6 x 8.25 mm
const W = 0.706, H = 1.466, D = 0.0825, R = 0.105;
const SCR_H = 1.428, SCR_W = SCR_H * (393 / 852), SCR_R = 0.088;   // the recording is 393 x 852 pt

function roundRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
// a flat rounded rectangle whose UVs run 0-1 across it (ShapeGeometry's UVs are its coordinates)
function plate(w, h, r) {
  const g = new THREE.ShapeGeometry(roundRect(w, h, r), 24), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + w / 2) / w, (p.getY(i) + h / 2) / h);
  return g;
}
function slab(w, h, r, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(roundRect(w - 2 * bevel, h - 2 * bevel, Math.max(0.001, r - bevel)), {
    depth: depth - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 8, curveSegments: 28,
  });
  g.translate(0, 0, -(depth - 2 * bevel) / 2);
  return g;
}

function buildPhone(video, poster) {
  const phone = new THREE.Group();
  const titanium = new THREE.MeshPhysicalMaterial({ color: 0xb8b2a7, metalness: 1, roughness: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.4 });
  const backGlass = new THREE.MeshPhysicalMaterial({ color: 0xc9c3b8, metalness: 0, roughness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.5 });
  const black = new THREE.MeshPhysicalMaterial({ color: 0x050505, roughness: 0.08, clearcoat: 1 });

  phone.add(new THREE.Mesh(slab(W, H, R, D, 0.016), titanium));
  const front = new THREE.Mesh(plate(W - 0.014, H - 0.014, R - 0.007), black);
  front.position.z = D / 2 + 0.0004; phone.add(front);

  // the screen: the recording as light, under glass that still catches the room. Its first frame
  // stands in until the recording has a frame of its own to show
  const lit = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x000000, roughness: 0.06, metalness: 0 });
  const show = (tex) => { tex.colorSpace = THREE.SRGBColorSpace; lit.emissiveMap = tex; lit.emissive.set(0xffffff); lit.needsUpdate = true; };
  let playing = false;
  if (poster) new THREE.TextureLoader().load(poster, (t) => { if (!playing) show(t); });
  const toVideo = () => {
    if (playing) return; playing = true;
    const vt = new THREE.VideoTexture(video); vt.needsUpdate = true; show(vt);
  };
  // the recording takes over only once it has drawn a frame: "playing" can come well before the
  // first frame on a phone's network, and until then a VideoTexture is black
  const firstFrame = () => {
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(toVideo);
    const tick = () => { if (video.currentTime > 0.05) { video.removeEventListener("timeupdate", tick); toVideo(); } };
    video.addEventListener("timeupdate", tick);
  };
  if (!video.paused && video.readyState >= 3) firstFrame(); else video.addEventListener("playing", firstFrame, { once: true });
  const screen = new THREE.Mesh(plate(SCR_W, SCR_H, SCR_R), lit);
  screen.position.z = D / 2 + 0.0008; phone.add(screen);
  const island = new THREE.Mesh(plate(SCR_W * 0.32, SCR_W * 0.094, SCR_W * 0.047), black);
  island.position.set(0, SCR_H / 2 - SCR_W * 0.028 - SCR_W * 0.047, D / 2 + 0.0012); phone.add(island);

  // the back: frosted glass and the camera plateau (top left seen from behind)
  const back = new THREE.Mesh(plate(W - 0.014, H - 0.014, R - 0.007), backGlass);
  back.rotation.y = Math.PI; back.position.z = -D / 2 - 0.0004; phone.add(back);
  const cam = new THREE.Group(); cam.position.set(W / 2 - 0.035 - 0.185, H / 2 - 0.035 - 0.185, -D / 2); phone.add(cam);
  const plateau = new THREE.Mesh(slab(0.37, 0.37, 0.095, 0.022, 0.008), new THREE.MeshPhysicalMaterial({ color: 0xc4beb3, roughness: 0.25, clearcoat: 1 }));
  plateau.position.z = -0.006; cam.add(plateau);
  const ring = new THREE.CylinderGeometry(0.068, 0.068, 0.03, 48), lensG = new THREE.CircleGeometry(0.056, 48), innerG = new THREE.CircleGeometry(0.024, 32);
  const lensM = new THREE.MeshPhysicalMaterial({ color: 0x06070a, roughness: 0.02, clearcoat: 1, metalness: 0.2 });
  const innerM = new THREE.MeshPhysicalMaterial({ color: 0x1d2440, roughness: 0.05, metalness: 0.8, clearcoat: 1 });
  // seen from behind: two lenses down the left, one in the middle of the right (x is mirrored here)
  for (const [x, y] of [[0.085, 0.088], [0.085, -0.088], [-0.088, 0]]) {
    const r = new THREE.Mesh(ring, titanium); r.rotation.x = Math.PI / 2; r.position.set(x, y, -0.03); cam.add(r);
    const l = new THREE.Mesh(lensG, lensM); l.rotation.y = Math.PI; l.position.set(x, y, -0.0455); cam.add(l);
    const c = new THREE.Mesh(innerG, innerM); c.rotation.y = Math.PI; c.position.set(x, y, -0.046); cam.add(c);
  }
  for (const [x, y, r, col] of [[-0.088, 0.12, 0.022, 0xf2efe6], [-0.088, -0.12, 0.02, 0x15151a]]) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.2, clearcoat: 1 }));
    m.rotation.y = Math.PI; m.position.set(x, y, -0.0175); cam.add(m);
  }

  // the buttons: action and volume on the left, side button on the right
  const btn = (len, x, y) => {
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, len, 6, 12), titanium);
    b.scale.set(0.55, 1, 1); b.position.set(x, y, 0); phone.add(b);
  };
  btn(0.05, -W / 2 - 0.002, 0.42); btn(0.1, -W / 2 - 0.002, 0.27); btn(0.1, -W / 2 - 0.002, 0.12); btn(0.15, W / 2 + 0.002, 0.2);
  phone.userData.lit = lit;
  return phone;
}

export function mountPhone(fig) {
  const video = fig.querySelector("video"), canvas = fig.querySelector("canvas");
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" }); }
  catch { return; }                                    // no WebGL: the poster stays
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;          // the recording keeps its own colours

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.85;
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-2, 3, 4); scene.add(key);
  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 50);
  camera.position.set(0, 0, 4.9);

  const phone = buildPhone(video, fig.querySelector("img")?.getAttribute("src")), turn = new THREE.Group();
  turn.add(phone); scene.add(turn);

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const side = fig.closest(".pj-card")?.classList.contains("flip") ? -1 : 1;   // face the words
  let yaw = 0, pitch = 0, vy = 0, vp = 0, drag = null, lastTouch = -1e9, t0 = performance.now();
  // it turns to about 63 degrees either way and no further, so its back never shows; a drag past
  // that gives a little, like a rubber band, and springs back
  const LIM = 1.1;
  const rubber = (v) => Math.abs(v) <= LIM ? v : Math.sign(v) * (LIM + 0.18 * Math.tanh((Math.abs(v) - LIM) / 0.6));
  const idle = (t) => ({
    yaw: side * (-0.32 + (reduced ? 0 : 0.22 * Math.sin(t * 0.45))),
    pitch: 0.06 + (reduced ? 0 : 0.05 * Math.sin(t * 0.33 + 1)),
  });

  function size() {
    const w = fig.clientWidth, h = fig.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // fit the phone's height, or its width when the box is narrow, with room to turn
    const fitH = (H * 1.16) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.position.z = Math.max(fitH, fitH * 0.62 / camera.aspect);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(size).observe(fig); size();

  // drag to turn it; a drag is not a click (a click on the pictures fans the card's prints)
  let moved = false;
  canvas.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, yaw, pitch, t: performance.now() }; moved = false; vy = vp = 0;
    canvas.setPointerCapture(e.pointerId); fig.classList.add("grab");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
    const ny = rubber(drag.yaw + dx * 0.012), np = Math.max(-0.55, Math.min(0.55, drag.pitch + dy * 0.006));
    const now = performance.now(), dt = Math.max(1, now - drag.t) / 1000;
    vy = (ny - yaw) / dt; vp = (np - pitch) / dt; drag.t = now;
    yaw = ny; pitch = np;
  });
  const up = () => { if (!drag) return; drag = null; lastTouch = performance.now(); fig.classList.remove("grab"); };
  canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("click", (e) => { if (moved) { e.stopPropagation(); moved = false; } }, true);

  // draw only while it is on screen
  let on = false, raf = 0, last = performance.now();
  function frame(now) {
    raf = on ? requestAnimationFrame(frame) : 0;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = (now - t0) / 1000, home = idle(t);
    if (!drag) {
      if (Math.abs(vy) > 0.02 || Math.abs(vp) > 0.02) {            // a flick keeps turning, slowing
        yaw += vy * dt; pitch = Math.max(-0.55, Math.min(0.55, pitch + vp * dt));
        vy *= Math.pow(0.04, dt); vp *= Math.pow(0.02, dt);
        if (Math.abs(yaw) > LIM) { yaw = Math.sign(yaw) * LIM; vy = 0; }      // stops at the side
      } else {
        if (Math.abs(yaw) > LIM) yaw += (Math.sign(yaw) * LIM - yaw) * (1 - Math.pow(0.002, dt));   // out of the rubber band
        if (now - lastTouch > 1800) {                               // then it settles back
          const k = 1 - Math.pow(0.12, dt);
          yaw += (home.yaw - yaw) * k; pitch += (home.pitch - pitch) * k;
        }
      }
    }
    turn.rotation.set(pitch, yaw, 0);
    phone.position.y = reduced ? 0 : 0.02 * Math.sin(t * 0.8);
    try { renderer.render(scene, camera); } catch { fail(); return; }
    if (!fig.classList.contains("live") && phone.userData.lit.emissiveMap && !renderer.getContext().isContextLost()) fig.classList.add("live");   // drawn: the poster can go
  }
  // if the 3D cannot draw, the flat poster comes back
  function fail() { stop(); fig.classList.remove("live"); }
  canvas.addEventListener("webglcontextlost", fail);
  const start = () => { if (on) return; on = true; last = performance.now(); video.play().catch(() => {}); raf = requestAnimationFrame(frame); };
  const stop = () => { on = false; cancelAnimationFrame(raf); video.pause(); };
  new IntersectionObserver(([e]) => (e.isIntersecting && !document.hidden ? start() : stop()), { rootMargin: "120px" }).observe(fig);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); else if (fig.getBoundingClientRect().bottom > 0 && fig.getBoundingClientRect().top < innerHeight) start(); });

  // where video will not start by itself, the first touch on the page starts it
  video.play().catch(() => {
    const go = () => { if (on) video.play().catch(() => {}); };
    addEventListener("pointerdown", go, { once: true, capture: true });
    addEventListener("touchend", go, { once: true, capture: true });
  });
}
