// Opt-in, same camera path and pixel budget on every run. Counts span the full
// composer, including post passes, rather than only its last fullscreen quad.
import * as THREE from 'three';

const views = [
  ['Entrance', [2, 2.4, 3.8], [1, .48, .61], 64, false],
  ['Terrace', [4.4, 1.65, 12], [1, .32, .37], 32, false],
  ['Ground floor', [3.65, 1.15, 2], [.33, 1, .63], 23, true],
  ['Site', [14, 1, 21], [1, .88, .46], 152, false],
];
const mean = a => a.reduce((s, n) => s + n, 0) / a.length;
const quantile = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
const fmt = x => x.toFixed(2);
const Y = new THREE.Vector3(0, 1, 0);

export function benchmark({ renderer, composer, camera, controls, local, setInterior, fixedBench }) {
  const qs = new URLSearchParams(location.search);
  const name = qs.get('bench') || 'Run';
  const samples = 42, warm = 15;
  const gl = renderer.getContext(), info = renderer.info;
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const pixels = qs.get('pixels');
  const pending = [], quality = [];
  const stats = [], all = [];
  let query, frameGPU, lost = false;
  const collect = () => {
    if (!timer) return;
    if (gl.getParameter(timer.GPU_DISJOINT_EXT)) lost = true;
    while (pending.length && gl.getQueryParameter(pending[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const { q, result } = pending.shift();
      result.ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(q);
    }
  };
  // Optional fidelity check outside the timed interval. The reference lives
  // in this tab only. Sample the same sRGB pixels in all four camera poses.
  function checkPixels(view) {
    const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
    const data = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    const key = 'bandol-' + view + '-' + width + '-' + height;
    const stride = Math.max(1, Math.ceil(Math.sqrt(width * height / 35000)));
    let sample = '';
    for (let y = 0; y < height; y += stride) {
      for (let x = y % stride; x < width; x += stride) {
        const j = (x + width * y) * 4;
        sample += String.fromCharCode(data[j], data[j + 1], data[j + 2]);
      }
    }
    if (pixels === 'save') {
      sessionStorage.setItem(key, sample);
    } else {
      const ref = sessionStorage.getItem(key);
      if (ref?.length !== sample.length) return;
      let err = 0;
      for (let j = 0; j < sample.length; j++) err += Math.abs(sample.charCodeAt(j) - ref.charCodeAt(j));
      quality.push((100 * err / (255 * sample.length)).toFixed(4));
      if (pixels === 'clear') sessionStorage.removeItem(key);
    }
  }
  let index = 0, frame = -warm, t, cpu, calls, tris;
  const pixelRatio = fixedBench ? 1.75 : Math.min(devicePixelRatio, 1.75);
  renderer.setPixelRatio(pixelRatio);
  composer.setPixelRatio(pixelRatio);
  if (fixedBench) {
    renderer.setSize(1280, 720, false);
    composer.setSize(1280, 720);
    camera.aspect = 1280 / 720;
    camera.updateProjectionMatrix();
  }
  info.autoReset = false;
  const hud = document.createElement('pre');
  hud.style.cssText = 'position:fixed;inset:12px auto auto 12px;z-index:500;max-width:96vw;overflow:auto;color:#fcfaf0;background:#172322ee;padding:12px;border-radius:10px;font:12px/1.5 monospace';
  document.body.appendChild(hud);
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const head = name + ' · ' + size.x + '×' + size.y + ' · DPR ' + pixelRatio + ' · ' +
    (gl.getExtension('EXT_disjoint_timer_query_webgl2') ? 'GPU timer available' : 'No GPU timer');
  const rows = [head, 'View | mean ms | p95 | JS+submit | calls | tris | geometries | textures | GPU ms (n)'];
  const show = msg => { hud.textContent = rows.join('\n') + '\n' + msg; };
  const summarize = (label, a) => {
    const times = a.map(s => s.ms);
    const gpu = a.map(s => s.gpu?.ms).filter(Number.isFinite);
    rows.push([label, fmt(mean(times)), fmt(quantile(times, .95)), fmt(mean(a.map(s => s.cpu))),
      Math.round(mean(a.map(s => s.calls))), Math.round(mean(a.map(s => s.tris))),
      info.memory.geometries, info.memory.textures, (!lost && gpu.length) ? fmt(mean(gpu)) + ' (' + gpu.length + ')' : '–'].join(' | '));
  };
  const idle = [];
  let lastTime;
  const eye = new THREE.Vector3();
  const restore = () => {
    info.autoReset = true;
    pending.forEach(({ q }) => gl.deleteQuery(q));
    const close = document.createElement('a');
    close.href = location.pathname;
    close.style.cssText = 'display:block;margin-top:8px;color:#f8ddaa';
    close.textContent = 'Retour à la visite';
    hud.appendChild(close);
  };
  controls.enabled = false;
  document.body.classList.add('explored');
  return {
    start(tick) {
      if (document.hidden) {
        show('Interrupted while hidden · reload to measure again');
        restore();
        return false;
      }
      const now = performance.now();
      if (idle.length < 24) {
        if (lastTime) idle.push(now - lastTime);
        lastTime = now;
        show('Checking refresh cadence');
        if (idle.length === 24) rows.push('Empty rAF median · ' + fmt(quantile(idle, .5)) + ' ms');
        requestAnimationFrame(tick);
        return false;
      }
      collect();
      if (frame > 0) {
        const sample = { ms: now - t, cpu, calls, tris, gpu: frameGPU };
        stats.push(sample);
        all.push(sample);
      }
      if (frame === samples) {
        summarize(views[index][0], stats);
        stats.length = 0;
        if (++index === views.length) {
          summarize('Overall', all);
          if (quality.length) rows.push('RGB MAE % · ' + quality.join(' / '));
          show('Complete · ' + all.length + ' frames · ' + fmt(1000 / mean(all.map(s => s.ms))) + ' FPS');
          restore();
          return false;
        }
        frame = -warm;
      }
      const [label, at, dir, distance, inside] = views[index];
      if (frame === -warm) {
        show('Measuring ' + label);
        setInterior(inside, 0);
        controls.target.copy(local(...at));
      }
      eye.set(...dir).normalize().applyAxisAngle(Y, .165 * Math.sin(frame * 2 * Math.PI / samples));
      camera.position.copy(controls.target).addScaledVector(eye, distance);
      if (timer && frame >= 0) {
        query = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
      }
      t = performance.now();
      info.reset();
      return true;
    },
    finish() {
      cpu = performance.now() - t;
      calls = info.render.calls;
      tris = info.render.triangles;
      if (timer && frame >= 0) {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        frameGPU = {};
        pending.push({ q: query, result: frameGPU });
      }
      if (pixels && frame === -6) {
        try { checkPixels(index); }
        catch { rows.push('Reference storage unavailable'); }
      }
      frame++;
    },
  };
}
