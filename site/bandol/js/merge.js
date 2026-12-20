import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A phone pays for every draw call on the CPU, and the courts and club houses are built from
// ~2,400 small meshes. At load, every static mesh that shares a material with others under the same
// show/hide group is baked into one, so the image stays the same and the frame costs a fraction.
// `keep` are groups that are shown and hidden on their own (roofs, upper floor, interior): their
// meshes merge among themselves, never with the rest.
const plainBeforeRender = THREE.Object3D.prototype.onBeforeRender;
const tmp = new THREE.Matrix4();
export const PHOTO_LAYER = 5;

function mergeable(o) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.morphTargetInfluences) return false;
  if (Array.isArray(o.material) || o.children.length) return false;
  // see-through panes merge only if they leave depth alone: same colour, same opacity, any order
  if (o.material.transparent && o.material.depthWrite) return false;
  if (o.userData.figure || o.userData.wire || o.userData.keep) return false;
  if (o.onBeforeRender !== plainBeforeRender || o.geometry.morphAttributes.position) return false;
  return o.matrixWorld.determinant() > 0; // mirrored meshes would turn inside out once baked
}

function signature(o) {
  const g = o.geometry, a = Object.keys(g.attributes).sort().map((n) => {
    const at = g.attributes[n];
    return `${n}:${at.itemSize}:${at.normalized ? 1 : 0}:${at.array.constructor.name}`;
  });
  return [o.material.uuid, g.index ? 'i' : 'n', a.join(','), o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0,
    o.renderOrder, o.frustumCulled ? 1 : 0, o.layers.mask, JSON.stringify(o.userData)].join('|');
}

// Props are cloned with their own copy of each material, so identical copies are folded back into
// one first, which is what lets their meshes merge.
const refs = new WeakMap();
let refN = 0;
const ref = (v) => { if (!refs.has(v)) refs.set(v, ++refN); return '#' + refs.get(v); };
const SKIP = new Set(['uuid', 'id', 'name', 'version', '_listeners', 'userData']);
function materialKey(m) {
  const parts = [m.type, JSON.stringify(m.userData)];
  for (const k of Object.keys(m).sort()) {
    if (SKIP.has(k)) continue;
    const v = m[k];
    if (v === null || typeof v !== 'object' && typeof v !== 'function') parts.push(k + '=' + v);
    else if (v.isColor) parts.push(k + '=' + v.getHexString());
    else if (v.isVector2 || v.isVector3 || v.isEuler) parts.push(k + '=' + v.toArray().join(','));
    else if (v.constructor === Object) parts.push(k + '=' + JSON.stringify(v)); // defines
    else if (Array.isArray(v)) parts.push(k + '=[' + v.map((x) => (typeof x === 'object' ? ref(x) : x)).join(',') + ']');
    else parts.push(k + '=' + ref(v)); // textures, functions, uniforms: the same object or not at all
  }
  return parts.join('|');
}
function dedupeMaterials(root) {
  // A furniture set can share one material across hundreds of meshes.
  // Compute its signature once per merge, before any scene shader patches.
  const canon = new Map(), resolved = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.userData.figure || Array.isArray(o.material)) return;
    const m = o.material;
    if (!resolved.has(m)) {
      const k = materialKey(m);
      if (!canon.has(k)) canon.set(k, m);
      resolved.set(m, canon.get(k));
    }
    o.material = resolved.get(m);
  });
}

export function mergeStatic(root, keep = []) {
  const stops = new Set(keep.filter(Boolean));
  dedupeMaterials(root);
  root.updateMatrixWorld(true);
  let before = 0, after = 0;
  for (const c of [root, ...stops]) {
    const inv = new THREE.Matrix4().copy(c.matrixWorld).invert();
    const groups = new Map();
    const walk = (o, top) => {
      for (const ch of o.children) {
        if (stops.has(ch) || !ch.visible) continue;
        if (ch.isMesh) before++;
        if (mergeable(ch)) {
          // glass stays sorted court by court, as it was mesh by mesh
          const k = signature(ch) + (ch.material.transparent ? '|' + (top || ch).id : '');
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(ch);
        } else walk(ch, top || ch);
      }
    };
    walk(c, null);
    for (const list of groups.values()) {
      if (list.length < 2) { after++; continue; }
      const geos = list.map((o) => {
        const g = o.geometry.clone();
        for (const n of Object.keys(g.attributes)) if (g.attributes[n].isInterleavedBufferAttribute) g.attributes[n] = g.attributes[n].clone();
        g.morphAttributes = {};
        return g.applyMatrix4(tmp.multiplyMatrices(inv, o.matrixWorld));
      });
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) { after += list.length; continue; }
      const o0 = list[0];
      const m = new THREE.Mesh(merged, o0.material);
      Object.assign(m, { castShadow: o0.castShadow, receiveShadow: o0.receiveShadow, renderOrder: o0.renderOrder, frustumCulled: o0.frustumCulled, name: 'merged' });
      m.layers.mask = o0.layers.mask;
      m.userData = { ...o0.userData, noPhoto: true };
      c.add(m);
      // The originals stay where they were, for the Rendu photo only (it builds its own scene from
      // them): on a layer the live camera and the shadow never look at, and frozen in place.
      list.forEach((o) => {
        o.layers.set(PHOTO_LAYER); o.userData.photoOnly = true;
        o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false;
      });
      after++;
    }
  }
  return { before, after };
}
