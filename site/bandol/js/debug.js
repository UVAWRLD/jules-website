// On-screen diagnostics for phones (no console there): only with ?debug in the address.
(() => {
  if (!/[?&]debug/.test(location.search)) return;
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;left:4px;right:4px;top:60px;max-height:70vh;overflow:auto;z-index:9999;margin:0;padding:6px;background:rgba(0,0,0,.82);color:#9f9;font:9px/11px ui-monospace,monospace;white-space:pre-wrap;pointer-events:auto';
  const lines = [];
  const log = (...a) => { lines.push(a.map((x) => (x instanceof Error ? x.message + '\n' + x.stack : typeof x === 'object' ? (() => { try { return JSON.stringify(x); } catch { return String(x); } })() : String(x))).join(' ').slice(0, 600)); if (lines.length > 80) lines.shift(); box.textContent = lines.join('\n'); };
  addEventListener('DOMContentLoaded', () => document.body.appendChild(box));
  for (const k of ['error', 'warn']) { const o = console[k]; console[k] = (...a) => { log(k.toUpperCase(), ...a); o.apply(console, a); }; }
  addEventListener('error', (e) => log('ONERROR', e.message, e.filename, e.lineno));
  addEventListener('unhandledrejection', (e) => log('REJECT', e.reason));
  const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, o) {
    const ctx = gc.call(this, t, o);
    if (/webgl/.test(t) && ctx && !this.__dbg) {
      this.__dbg = 1;
      this.addEventListener('webglcontextlost', () => log('CONTEXT LOST'));
      this.addEventListener('webglcontextrestored', () => log('context restored'));
      const g = ctx;
      log('GL', t, g.getParameter(g.VERSION), 'maxTex', g.getParameter(g.MAX_TEXTURE_SIZE), 'units', g.getParameter(g.MAX_TEXTURE_IMAGE_UNITS), 'vunits', g.getParameter(g.MAX_VERTEX_TEXTURE_IMAGE_UNITS), 'varyings', g.getParameter(g.MAX_VARYING_VECTORS), 'fuv', g.getParameter(g.MAX_FRAGMENT_UNIFORM_VECTORS), 'samples', g.getParameter(g.MAX_SAMPLES));
      log('EXT', (g.getSupportedExtensions() || []).filter((n) => /float|half|color_buffer/i.test(n)).join(','));
    }
    return ctx;
  };
  let n = 0;
  const tick = () => {
    const B = window.__bandol;
    if (B && ++n % 120 === 1) {
      const r = B.renderer, i = r.info;
      log('t', Math.round(performance.now() / 1000), 'calls', i.render.calls, 'tris', i.render.triangles, 'geo', i.memory.geometries, 'tex', i.memory.textures, 'progs', i.programs?.length, 'pr', r.getPixelRatio(), 'hdr', B.hdr?.type, 'lost', r.getContext().isContextLost(), 'cls', document.body.className);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  log('UA', navigator.userAgent, 'dpr', devicePixelRatio, innerWidth + 'x' + innerHeight);
})();
