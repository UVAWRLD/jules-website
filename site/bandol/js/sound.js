// Site sound, kept discreet: a startup chime as the model forms, a soft click on every button,
// and a loop of tennis serves that rises as the camera comes close to the courts.
// Browsers only let a page make sound after a gesture: until the first tap or key press the
// audio context stays suspended, and everything below waits for it.
const AC = window.AudioContext || window.webkitAudioContext;
let ctx = null;
const onRunning = [];

function context() {
  if (ctx || !AC) return ctx;
  try { ctx = new AC(); } catch { return null; }
  const flush = () => { if (ctx.state === 'running') onRunning.splice(0).forEach((f) => f()); };
  ctx.onstatechange = flush;
  const events = ['pointerdown', 'keydown', 'touchend'];
  const unlock = () => {
    ctx.resume().then(() => {
      flush();
      if (ctx.state === 'running') events.forEach((e) => window.removeEventListener(e, unlock, true));
    }).catch(() => {});
  };
  events.forEach((e) => window.addEventListener(e, unlock, { capture: true, passive: true }));
  ctx.resume().then(flush).catch(() => {}); // allowed straight away where the visitor already engaged with the site
  // a hidden tab goes quiet
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (ctx.state === 'running') ctx.suspend(); }
    else if (ctx.state === 'suspended' && !onRunning.length) ctx.resume().catch(() => {});
  });
  return ctx;
}
const whenRunning = (f) => { if (ctx.state === 'running') f(); else onRunning.push(f); };
const load = (url) => fetch(url)
  .then((r) => r.arrayBuffer())
  .then((b) => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej)));

// Startup: once, at the intro. If the first gesture comes after the intro is over, it is dropped.
export function startupSound({ src = 'assets/sound/startup.mp3', gain = 0.45, window: win = 9000 } = {}) {
  if (!context()) return;
  const t0 = performance.now();
  load(src).then((buffer) => whenRunning(() => {
    if (performance.now() - t0 > win) return;
    const s = ctx.createBufferSource(), g = ctx.createGain();
    g.gain.value = gain;
    s.buffer = buffer;
    s.connect(g).connect(ctx.destination);
    s.start();
  })).catch(() => {});
}

// Ambience: a seamless loop whose level follows set(0..1), eased so it never jumps.
export function ambience({ src, gain = 0.5 } = {}) {
  if (!context()) return { set() {} };
  let level = 0, g = null;
  load(src).then((buffer) => whenRunning(() => {
    const s = ctx.createBufferSource();
    g = ctx.createGain();
    g.gain.value = 0;
    s.buffer = buffer;
    s.loop = true;
    s.connect(g).connect(ctx.destination);
    s.start(0, Math.random() * buffer.duration * 0.8); // join the loop somewhere along it
    g.gain.setTargetAtTime(level * gain, ctx.currentTime, 0.8);
  })).catch(() => {});
  return {
    get level() { return level; },
    get playing() { return !!g && ctx.state === 'running'; },
    set(v) {
      if (Math.abs(v - level) < 0.01) return;
      level = v;
      if (g) g.gain.setTargetAtTime(level * gain, ctx.currentTime, 0.8);
    },
  };
}

// Click: a short tick on every button, link and pin. Each play is a fresh source with a slight
// pitch spread, so repeated clicks don't sound mechanical.
export function clickSound({ src = 'assets/sound/click.wav', gain = 0.3 } = {}) {
  if (!context()) return;
  let buffer = null;
  load(src).then((b) => { buffer = b; }).catch(() => {});
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('button, a[href], [role="button"]');
    if (!el || el.disabled || !buffer || ctx.state !== 'running') return;
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buffer;
    s.playbackRate.value = 0.96 + Math.random() * 0.08;
    g.gain.value = gain;
    s.connect(g).connect(ctx.destination);
    s.start();
  }, true);
}
