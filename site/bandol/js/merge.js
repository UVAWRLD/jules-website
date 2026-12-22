import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A phone pays for every draw call on the CPU, and the courts and club houses are built from
// ~2,400 small meshes. At load, every static mesh that shares a material with others under the same
// show/hide group is baked into one, so the image stays the same and the frame costs a fraction.
// `keep` are groups that are shown and hidden on their own (roofs, upper floor, interior): their
// meshes merge among themselves, never with the rest.
const plainBeforeRender = THREE.Object3D.prototype.onBeforeRender;
const tmp = new THREE.Matrix4();

function mergeable(o) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.morphTargetInfluences) return false;
  if (Array.isArray(o.material) || o.children.length) return false;
  // see-through panes merge only if they leave depth alone: same colour, same opacity, any order
  if (o.material.transparent && o.material.depthWrite) return false;
  if (o.userData.figure || o.userData.wire || o.userData.keep) return false;
  if (o.onBeforeRender !== plainBeforeRender || o.geometry.morphAttributes.position) return false;
  return o.matrixWorld.determinant() > 0; // mirrored meshes would turn inside out once baked
}

function signature(o, key) {
  const g = o.geometry, a = Object.keys(g.attributes).sort().map((n) => {
    const at = g.attributes[n];
    return `${n}:${at.itemSize}:${at.normalized ? 1 : 0}:${at.array.constructor.name}`;
  });
  return [key, a.join(','), o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0,
    o.renderOrder, o.frustumCulled ? 1 : 0, o.layers.mask, JSON.stringify(o.userData)].join('|');
}

// Props are cloned with their own copy of each material, so identical copies are folded back into
// one first, which is what lets their meshes merge.
const refs = new WeakMap();
let refN = 0;
const ref = (v) => { if (!refs.has(v)) refs.set(v, ++refN); return '#' + refs.get(v); };
const SKIP = new Set(['uuid', 'id', 'name', 'version', '_listeners', 'userData']);
function materialKey(m, tint = false) {
  const parts = [m.type, JSON.stringify(m.userData)];
  for (const k of Object.keys(m).sort()) {
    if (SKIP.has(k) || (tint && k === 'color')) continue;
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
  const keys = new Map(), retired = new Set(), materials = new Map();
  // Untextured opaque finishes, and the scanned ones of one kind (finishes.js), differ only by their linear RGB colour.
  // Preserve that colour at each vertex, keeping shader and clip state shared.
  const keyFor = m => {
    if (!keys.has(m)) {
      const tint = m.isMeshStandardMaterial && !m.transparent && !m.vertexColors && (m.userData.tint || !m.map &&
        m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile);
      keys.set(m, tint ? materialKey(m, true) : m.uuid);
    }
    return keys.get(m);
  };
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
          const k = signature(ch, ch.geometry.attributes.color ? ch.material.uuid : keyFor(ch.material)) + (ch.material.transparent ? '|' + (top || ch).id : '');
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(ch);
        } else walk(ch, top || ch);
      }
    };
    walk(c, null);
    for (const list of groups.values()) {
      if (list.length < 2) { after++; continue; }
      const first = list[0], mat = first.material;
      let m;
      if (!mat.transparent && list.every(o => o.geometry === first.geometry && o.material === mat)) {
        m = new THREE.InstancedMesh(first.geometry, mat, list.length);
        list.forEach((o, i) => m.setMatrixAt(i, tmp.multiplyMatrices(inv, o.matrixWorld)));
      } else {
        const tint = list.some(o => o.material !== mat);
        const indexed = list.some(o => o.geometry.index);
        const geos = list.map(o => {
          const g = o.geometry.clone();
          for (const n of Object.keys(g.attributes)) if (g.attributes[n].isInterleavedBufferAttribute) g.attributes[n] = g.attributes[n].clone();
          g.morphAttributes = {};
          // Extrusions and rounded profiles can share a draw with indexed
          // boxes. Add an identity index only for mixed batches.
          if (indexed && !g.index) {
            const n = g.attributes.position.count;
            const index = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
            for (let i = 0; i < n; i++) index[i] = i;
            g.setIndex(new THREE.BufferAttribute(index, 1));
          }
          if (tint) {
            const data = new Float32Array(3 * g.attributes.position.count);
            for (let j = 0; j < data.length; j += 3) o.material.color.toArray(data, j);
            g.setAttribute('color', new THREE.BufferAttribute(data, 3));
          }
          return g.applyMatrix4(tmp.multiplyMatrices(inv, o.matrixWorld));
        });
        const merged = mergeGeometries(geos, false);
        geos.forEach(g => g.dispose());
        if (!merged) { after += list.length; continue; }
        if (tint && !materials.has(keyFor(mat))) {
          const painted = mat.clone();
          painted.clippingPlanes = mat.clippingPlanes;
          painted.onBeforeCompile = mat.onBeforeCompile; // clone() drops both
          painted.customProgramCacheKey = mat.customProgramCacheKey;
          painted.color.set(0xffffff);
          painted.vertexColors = true;
          materials.set(keyFor(mat), painted);
        }
        m = new THREE.Mesh(merged, tint ? materials.get(keyFor(mat)) : mat);
      }
      Object.assign(m, { castShadow: first.castShadow, receiveShadow: first.receiveShadow, renderOrder: first.renderOrder, frustumCulled: first.frustumCulled, name: 'merged' });
      m.layers.mask = first.layers.mask;
      m.userData = { ...first.userData };
      c.add(m);
      // Photo mode can reuse the exact UVs and transforms of the baked mesh.
      // Keeping thousands of hidden originals would still cost a scene traversal.
      for (const o of list) {
        retired.add(o.geometry);
        o.removeFromParent();
      }
      after++;
    }
  }
  const prune = node => {
    for (let i = node.children.length - 1; i >= 0; i--) {
      const child = node.children[i];
      prune(child);
      if (child.isGroup && !child.children.length && !stops.has(child)) node.remove(child);
    }
    if (node.geometry) retired.delete(node.geometry);
  };
  prune(root);
  retired.forEach(g => g.dispose());
  return { before, after };
}
