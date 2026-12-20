import * as THREE from 'three';

// Retain a single draw per grid. Compact the index stream only as patches
// cross a frustum boundary. The source order within each patch stays intact.
function grid(mesh, swell = 0, land = null) {
  const geo = mesh.geometry, index = geo.index, pos = geo.attributes.position;
  const { widthSegments: w, heightSegments: h } = geo.parameters;
  const blocks = [], size = 20;
  const p = new THREE.Vector3();
  for (let z = 0; z < h; z += size) for (let x = 0; x < w; x += size) {
    const right = Math.min(x + size, w), end = Math.min(z + size, h);
    const box = new THREE.Box3();
    const ids = new index.array.constructor(6 * (end - z) * (right - x));
    for (let row = z; row <= end; row++) {
      for (let i = x; i <= right; i++) box.expandByPoint(p.fromBufferAttribute(pos, row * (w + 1) + i));
      if (row < end) ids.set(index.array.subarray(6 * (row * w + x), 6 * (row * w + right)), (row - z) * 6 * (right - x));
    }
    box.translate(mesh.position).expandByScalar(swell);
    // Ground and sea share the same footprint with different subdivisions.
    // Keep the entire coastal cell plus a full ring beyond the largest wave.
    let submerged = false;
    if (land) {
      const n = land.parameters.widthSegments;
      const first = Math.max(0, Math.floor(z * n / h) - 1), last = Math.min(n, Math.ceil(end * n / h) + 1);
      const left = Math.max(0, Math.floor(x * n / w) - 1), limit = Math.min(n, Math.ceil(right * n / w) + 1);
      submerged = true;
      for (let j = first; j <= last && submerged; j++) for (let i = left; i <= limit; i++) {
        if (land.attributes.position.getY(j * (n + 1) + i) <= box.max.y) { submerged = false; break; }
      }
    }
    blocks.push({ box, ids, submerged, visible: true });
  }
  index.setUsage(THREE.DynamicDrawUsage);
  return frustum => {
    let dirty = false;
    for (const block of blocks) {
      const visible = !frustum || (!block.submerged && frustum.intersectsBox(block.box));
      if (block.visible !== visible) { block.visible = visible; dirty = true; }
    }
    if (!dirty) return;
    let count = 0;
    for (const block of blocks) if (block.visible) {
      index.array.set(block.ids, count);
      count += block.ids.length;
    }
    geo.setDrawRange(0, count);
    if (!count) return;
    index.clearUpdateRanges();
    index.addUpdateRange(0, count);
    index.needsUpdate = true;
  };
}

// The three parts of a pine share instance transforms. Test a conservative
// union of their bounds once. Keep all shadow casters for shadow-map frames.
function grove(parts) {
  const first = parts[0], source = first.instanceMatrix.array.slice();
  const box = new THREE.Box3(), transform = new THREE.Matrix4();
  for (const mesh of parts) {
    mesh.geometry.computeBoundingBox();
    box.union(mesh.geometry.boundingBox);
    mesh.computeBoundingSphere(); // always encloses the full grove
    // Trunk, canopy and needles always share the same visible instances.
    // All three VAOs can read the same attribute and upload it just once.
    mesh.instanceMatrix = first.instanceMatrix;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  const trees = Array.from({ length: first.count }, (_, i) => {
    first.getMatrixAt(i, transform);
    return { box: box.clone().applyMatrix4(transform), visible: true, start: i * 16 };
  });
  return frustum => {
    let dirty = false;
    for (const tree of trees) {
      const visible = !frustum || frustum.intersectsBox(tree.box);
      if (tree.visible !== visible) { tree.visible = visible; dirty = true; }
    }
    if (!dirty) return;
    let count = 0;
    for (const tree of trees) if (tree.visible) {
      first.instanceMatrix.array.set(source.subarray(tree.start, tree.start + 16), count++ * 16);
    }
    for (const mesh of parts) mesh.count = count;
    if (!count) return;
    first.instanceMatrix.clearUpdateRanges();
    first.instanceMatrix.addUpdateRange(0, count * 16);
    first.instanceMatrix.needsUpdate = true;
  };
}

export function siteVisibility({ ground, water, pines }) {
  const terrain = grid(ground), sea = grid(water, .34, ground.geometry);
  const groups = [], frustum = new THREE.Frustum(), vp = new THREE.Matrix4();
  for (let i = 0; i < pines.children.length; i += 3) groups.push(grove(pines.children.slice(i, i + 3)));
  return (camera, shadows) => {
    const view = camera ? frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)) : null;
    terrain(view);
    sea(view);
    for (const group of groups) group(shadows ? null : view);
  };
}
