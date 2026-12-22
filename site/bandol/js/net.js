// Downloads that cannot freeze the loading screen. A request that fails is sent again; one that has gone
// quiet (a phone changing network, a stuck connection) gets a second one alongside it, and the first to
// arrive wins. The retry's address differs, or the browser would queue it behind the stuck one.
const QUIET = [10000, 15000, 20000]; // before another request joins in, ms
export function sturdy(url, load) {
  return new Promise((resolve, reject) => {
    let sent = 0, failed = 0, done = false, timer;
    const send = () => {
      if (done || sent > QUIET.length) return;
      const k = sent++;
      clearTimeout(timer);
      if (k < QUIET.length) timer = setTimeout(send, QUIET[k]);
      Promise.resolve(load(k ? url + (url.includes('?') ? '&' : '?') + 'r=' + k : url)).then(
        (v) => { if (done) return; done = true; clearTimeout(timer); resolve(v); },
        (e) => {
          failed++;
          if (done) return;
          if (failed > QUIET.length) { done = true; clearTimeout(timer); reject(e); }
          else if (failed === sent) { clearTimeout(timer); timer = setTimeout(send, 400 * failed); }
        });
    };
    send();
  });
}
/** For what the scene can do without: null once the time is up. */
export const within = (ms, p) => Promise.race([p, new Promise((r) => setTimeout(r, ms, null))]);
export async function get(url, as) {
  return sturdy(url, async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(r.status + ' ' + u); return r[as](); });
}
/** Gzip unpacked by us: older Safari has no DecompressionStream. */
export async function gunzip(buffer) {
  if (typeof DecompressionStream !== 'undefined') return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const { gunzipSync } = await import('three/addons/libs/fflate.module.js');
  return gunzipSync(new Uint8Array(buffer)).buffer;
}
