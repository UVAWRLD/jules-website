// Eye-level views for the outdoor stops: the live camera stands where a photographer would (js/shots.js).
import * as THREE from 'three';
import { SHOTS } from './shots.js';

const ASPECT = { wide: 16 / 9, tall: 5 / 8 }, rad = Math.PI / 360;

export function createEye({ camera, controls }) {
  let now = null, moved = false;
  controls.addEventListener('start', () => { moved = true; });
  // The lens, and the shift of the frame that puts the subject in the free part of the screen.
  function frame() {
    const W = innerWidth, H = innerHeight, phone = W <= 720, a = ASPECT[now.kind];
    const { fov, rise = 0, side = 0 } = now.shot, T = Math.tan(fov * rad), clamp = THREE.MathUtils.clamp;
    const s = Math.max(W / (2 * T * a), H / (2 * T)) * (phone ? 1.12 : 1);
    const full = document.body.classList.contains('panel-full');
    const px = clamp(phone ? W / 2 : W / 2 - Math.min(244, W * .32), W - T * (a + 2 * side) * s, T * (a - 2 * side) * s);
    const py = clamp(phone ? H * (full ? .3 : .44) : H / 2, H - T * (1 - 2 * rise) * s, T * (1 + 2 * rise) * s);
    return { fov: Math.atan(H / (2 * s)) / rad, x: W / 2 - px, y: H / 2 - py };
  }
  return {
    has: (id) => !!SHOTS[id] && !SHOTS[id].wide.cut, // the rooms keep their view from above
    take(id) {
      moved = false;
      const kind = innerWidth <= 720 ? 'tall' : 'wide', shot = SHOTS[id][kind];
      now = { shot, kind };
      return { pos: new THREE.Vector3(...shot.at), target: new THREE.Vector3(...shot.to), fov: frame().fov, shade: shot.shade };
    },
    clear() { now = null; },
    // Until someone takes the view in hand, momentum left from an earlier drag must not nudge it.
    hold() {
      if (!now || moved) return;
      camera.position.fromArray(now.shot.at); controls.target.fromArray(now.shot.to); camera.lookAt(controls.target);
    },
    offset: () => (now ? frame() : null),
  };
}
