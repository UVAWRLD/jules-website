import * as THREE from 'three';

// "Rendu photo": the current view, path traced (three-gpu-pathtracer). Light bounces for real, so
// shadows soften with distance, glass refracts and the stone fills its own corners with warm light.
// The path tracer reads plain materials only, so the visible scene is copied into a photo scene:
//  - every material becomes a plain MeshStandard/Physical copy (shader tricks such as the
//    weathering and the staggered boards are left out; glass becomes real transmissive glass),
//  - instanced meshes (canal tiles, pines, chairs) are expanded into ordinary geometry,
//  - the sky is the HDR itself, the sun the same directional light.
// The library is only fetched the first time the button is used.

const SAMPLES = 400;
const CANAL = (i) => { const k = Math.sin(i * 12.9898) * 43758.5453; return k - Math.floor(k); };

export function createPhotoMode({ renderer, scene, camera, sun, env, isClay, raster, onEnter, onExit }) {
  const bar = document.querySelector('#photo-bar');
  const status = bar.querySelector('#photo-status');
  const save = bar.querySelector('#photo-save');
  let pt = null, active = false, building = false, photoScene = null, photoCam = null, lastShown = -1;

  // --- material copies -------------------------------------------------------------
  // Identical copies (every cloned prop carries its own) collapse into one: the tracer keeps
  // materials in a small table and mixes them up past 255.
  const matCache = new Map(), sigCache = new Map(), canalTex = new Map();
  const expanded = new Set();
  const CLAY = [0.93, 0.92, 0.89];
  const texSig = (t) => (t ? `${t.source.uuid}:${t.repeat.x.toFixed(4)},${t.repeat.y.toFixed(4)},${t.offset.x.toFixed(4)},${t.offset.y.toFixed(4)},${t.rotation.toFixed(3)}` : '-');
  const sigOf = (n) => [n.type, n.color.getHexString(), n.emissive.getHexString(), n.roughness.toFixed(3), n.metalness.toFixed(3), n.emissiveIntensity,
    n.transparent, n.opacity.toFixed(3), n.alphaTest, n.side, n.vertexColors, n.flatShading, n.transmission ?? 0, n.clearcoat ?? 0,
    n.normalScale.x.toFixed(3), ...['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap'].map((k) => texSig(n[k]))].join('|');
  function convert(m, { canal = false, vc = false } = {}) {
    const clay = isClay() && (m.userData?.clay?.amt ?? 1) > 0;
    const key = m.uuid + (clay ? '|clay' : '') + (canal ? '|canal' : '') + (vc ? '|vc' : '');
    if (matCache.has(key)) return matCache.get(key);
    let n;
    const glass = m.userData?.glass || (m.transparent && m.opacity < 0.6 && (m.metalness ?? 0) + (1 - (m.roughness ?? 1)) > 0.8);
    if (glass) {
      n = new THREE.MeshPhysicalMaterial({ color: 0xf2f7f6, roughness: 0.02, metalness: 0, transmission: 1, ior: 1.5, thickness: 0.01, side: THREE.DoubleSide });
    } else if (m.isShaderMaterial || !m.color) { // the sea and other hand-written shaders
      n = new THREE.MeshPhysicalMaterial({ color: 0x5f8f9c, roughness: 0.06, metalness: 0, clearcoat: 1 });
    } else {
      n = new (m.isMeshPhysicalMaterial ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)();
      for (const k of ['color', 'emissive']) if (m[k]) n[k].copy(m[k]);
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap']) n[k] = m[k] || null;
      // Node heights are linear scalar data, not a colour texture.
      if (m.map && m.map === m.bumpMap && m.map.colorSpace === THREE.NoColorSpace) n.map = null;
      // Scanned finishes only make sense through their own shader: the tracer takes the plain colour.
      if (m.userData?.real) n.map = n.normalMap = n.roughnessMap = null;
      if (m.normalScale) n.normalScale.copy(m.normalScale);
      Object.assign(n, {
        roughness: m.roughness ?? 0.8, metalness: m.metalness ?? 0, emissiveIntensity: m.emissiveIntensity ?? 1,
        transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side, vertexColors: m.vertexColors, flatShading: !!m.flatShading,
      });
      if (m.isMeshBasicMaterial || m.isMeshLambertMaterial) n.roughness = 0.9;
      if (canal) for (const k of ['map', 'normalMap', 'roughnessMap']) if (n[k]) {
        const src = n[k];
        if (!canalTex.has(src)) { const t = src.clone(); t.repeat.set(1, 1); t.offset.set(0, 0); t.needsUpdate = true; canalTex.set(src, t); }
        n[k] = canalTex.get(src);
      }
      if (vc) n.vertexColors = true;
    }
    if (clay && !glass) { n.vertexColors = false; n.map = null; n.color.setRGB(...(m.userData?.clay?.color || CLAY)); n.roughness = 0.85; n.metalness = 0; }
    const sig = sigOf(n);
    if (sigCache.has(sig)) { n.dispose(); n = sigCache.get(sig); } else sigCache.set(sig, n);
    matCache.set(key, n);
    return n;
  }

  // --- geometry copies ---------------------------------------------------------------
  const M = new THREE.Matrix4(), W = new THREE.Matrix4(), NM = new THREE.Matrix3(), v = new THREE.Vector3(), c = new THREE.Color();
  function expand(im) {
    const src = im.geometry.index ? im.geometry.toNonIndexed() : im.geometry;
    const P = src.attributes.position, N = src.attributes.normal, UV = src.attributes.uv;
    const n = P.count, count = im.count, canal = !!im.material.userData?.canalTile;
    const pos = new Float32Array(n * count * 3), nor = new Float32Array(n * count * 3), uv = new Float32Array(n * count * 2);
    const color = src.attributes.color;
    const col = im.instanceColor || color ? new Float32Array(n * count * 3) : null;
    for (let i = 0; i < count; i++) {
      im.getMatrixAt(i, M);
      W.multiplyMatrices(im.matrixWorld, M);
      NM.getNormalMatrix(W);
      const len = v.setFromMatrixColumn(M, 1).length(), tc = Math.floor(CANAL(i) * 14), jit = (CANAL(i + 0.37) - 0.5) * 0.03;
      if (im.instanceColor) im.getColorAt(i, c);
      else c.setRGB(1, 1, 1);
      for (let k = 0; k < n; k++) {
        const o = (i * n + k);
        v.fromBufferAttribute(P, k).applyMatrix4(W); pos.set([v.x, v.y, v.z], o * 3);
        if (N) { v.fromBufferAttribute(N, k).applyMatrix3(NM).normalize(); nor.set([v.x, v.y, v.z], o * 3); }
        const u0 = UV ? UV.getX(k) : 0, v0 = UV ? UV.getY(k) : 0;
        if (canal) uv.set([(tc + 0.18 + 0.64 * u0) / 14, (v0 * len) / 2.4 + jit], o * 2);
        else uv.set([u0, v0], o * 2);
        if (col) {
          col[o * 3] = c.r * (color?.getX(k) ?? 1);
          col[o * 3 + 1] = c.g * (color?.getY(k) ?? 1);
          col[o * 3 + 2] = c.b * (color?.getZ(k) ?? 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!N) g.computeVertexNormals();
    expanded.add(g);
    if (src !== im.geometry) src.dispose();
    return new THREE.Mesh(g, convert(im.material, { canal, vc: !!col }));
  }

  function buildScene() {
    const s = new THREE.Scene();
    scene.updateMatrixWorld(true);
    scene.traverseVisible((o) => {
      if (!o.isMesh || o.userData.backdrop) return;
      if (o.isInstancedMesh) { if (o.count) s.add(expand(o)); return; }
      const mats = Array.isArray(o.material) ? o.material.map((m) => convert(m)) : convert(o.material);
      const m = new THREE.Mesh(o.geometry, mats);
      m.matrixAutoUpdate = false;
      m.matrix.copy(o.matrixWorld);
      s.add(m);
    });
    const light = new THREE.DirectionalLight(sun.color, sun.intensity);
    light.position.copy(sun.getWorldPosition(new THREE.Vector3()));
    light.target.position.copy(sun.target.getWorldPosition(new THREE.Vector3()));
    s.add(light, light.target);
    s.background = scene.background;
    s.environment = env;
    s.environmentIntensity = scene.environmentIntensity;
    s.environmentRotation.copy(scene.environmentRotation);
    s.backgroundRotation.copy(scene.backgroundRotation);
    return s;
  }

  // The texture atlas is one fixed size per layer: fewer, sharper layers when the scene allows.
  function atlasSize(s) {
    const set = new Set();
    s.traverse((o) => (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []).forEach((m) =>
      ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap'].forEach((k) => m[k] && set.add(m[k]))));
    return set.size <= 24 ? 2048 : set.size <= 64 ? 1024 : 512;
  }

  // --- mode ---------------------------------------------------------------------------
  let generation = 0;
  function release() {
    pt?.dispose?.();
    pt = photoCam = photoScene = null;
    expanded.forEach(g => g.dispose());
    sigCache.forEach(m => m.dispose());
    canalTex.forEach(t => t.dispose());
    expanded.clear(); matCache.clear(); sigCache.clear(); canalTex.clear();
  }

  async function enter() {
    if (active || building) return;
    const ticket = ++generation;
    building = true; active = true;
    document.body.classList.add('photo');
    bar.hidden = false; save.disabled = true;
    status.textContent = 'Préparation de la scène';
    onEnter?.();
    photoCam = camera.clone();
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30))); // let the bar paint first
    if (ticket !== generation) return;
    try {
      if (!pt) {
        const { WebGLPathTracer } = await import('three-gpu-pathtracer');
        if (ticket !== generation) return;
        pt = new WebGLPathTracer(renderer);
        pt.tiles.set(2, 2);
        pt.minSamples = 2;
        pt.renderDelay = 0;
        pt.fadeDuration = 400;
        pt.filterGlossyFactor = 0.5;
        pt.bounces = 6;
        pt.transmissiveBounces = 6;
      }
      if (!active) return;
      pt.rasterizeSceneCallback = () => raster();
      photoScene = buildScene();
      const size = atlasSize(photoScene);
      pt.textureSize.set(size, size);
      pt.setScene(photoScene, photoCam);
      pt.pausePathTracing = false;
      lastShown = -1;
    } catch (e) {
      if (ticket !== generation) return;
      release();
      console.warn('photo', e);
      status.textContent = 'Rendu indisponible sur cet appareil';
      building = false;
      return;
    }
    building = false;
  }

  function exit() {
    if (!active) return;
    generation++;
    active = building = wantSave = false;
    document.body.classList.remove('photo');
    bar.hidden = true;
    release();
    onExit?.();
  }

  // Called by the main loop instead of the usual render while the mode is on. Returns false when
  // the normal render should run (still preparing).
  let wantSave = false;
  function render() {
    if (!active) return false;
    if (building || !photoScene) return false;
    if (pt.samples >= SAMPLES && !wantSave && lastShown >= SAMPLES) return true;
    if (pt.samples >= SAMPLES) pt.pausePathTracing = true;
    pt.renderSample();
    const n = Math.floor(pt.samples);
    if (n !== lastShown) {
      lastShown = n;
      status.textContent = n >= SAMPLES ? `Terminé · ${SAMPLES} passes` : `Calcul de la lumière · ${n} / ${SAMPLES} passes`;
      bar.style.setProperty('--pp', Math.min(1, n / SAMPLES).toFixed(3));
      save.disabled = n < 8;
    }
    if (wantSave) { // grab the canvas in the same frame it was drawn
      wantSave = false;
      renderer.domElement.toBlob((b) => {
        if (!b) return;
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: `tc-bandol-rendu-${Date.now()}.png` });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }, 'image/png');
    }
    return true;
  }

  function resize() {
    if (!active || !photoCam || !pt) return;
    photoCam.aspect = camera.aspect;
    photoCam.updateProjectionMatrix();
    pt.pausePathTracing = false;
    pt.updateCamera();
  }

  save.addEventListener('click', () => { wantSave = true; });
  bar.querySelector('#photo-close').addEventListener('click', exit);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && active) exit(); });

  return { get active() { return active; }, get scene() { return photoScene; }, get tracer() { return pt; }, enter, exit, render, resize };
}
