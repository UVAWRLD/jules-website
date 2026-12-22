// Hands the live 3D scene to Blender. In the page's console, once the scene is loaded:
//   (await import('/tools/bandol-cycles-export.js')).run()
// Writes tools/grabs/cyc-*.png (binary parts, whatever the extension says) for tools/bandol-cycles.py.
import * as THREE from 'three';

const post = async (name, blob) => {
  const url = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
  const res = await fetch('/_grab?' + name, { method: 'POST', body: url });
  if (!res.ok) throw new Error(name + ' ' + res.status);
};
const pngOf = (canvas, type = 'image/png', q) => new Promise((ok) => canvas.toBlob(ok, type, q));

export async function run() {
  const b = window.__bandol, { scene, renderer } = b, parts = [], images = new Map(), materials = new Map(), geos = new Map(), nodes = [];
  let bytes = 0;
  const put = (a) => { const at = [bytes, a.length]; parts.push(a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength)); bytes += a.byteLength; return at; };
  const plain = (attr) => { const n = attr.itemSize, out = new Float32Array(attr.count * n); for (let i = 0; i < attr.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = attr.getComponent(i, k); return out; };

  const jobs = [];
  const image = (t) => {
    if (!t?.image) return null;
    const id = t.source.uuid;
    if (!images.has(id)) {
      const im = t.image, e = { flip: t.flipY };
      images.set(id, e);
      if (im.src && !im.src.startsWith('data:') && !im.src.startsWith('blob:')) e.url = new URL(im.src).pathname;
      else {
        e.file = 'cyc-img-' + images.size;
        jobs.push(async () => {
          const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
          const g = c.getContext('2d');
          if (im.data) {
            const n = im.width * im.height, k = im.data.length / n, px = new ImageData(im.width, im.height);
            for (let i = 0; i < n; i++) for (let q = 0; q < 4; q++) px.data[i * 4 + q] = k === 4 ? im.data[i * 4 + q] : q === 3 ? 255 : im.data[i * k + Math.min(q, k - 1)];
            g.putImageData(px, 0, 0);
          } else g.drawImage(im, 0, 0);
          await post(e.file, await pngOf(c));
        });
      }
    }
    return { image: [...images.keys()].indexOf(id), repeat: t.repeat.toArray(), offset: t.offset.toArray(), srgb: t.colorSpace === THREE.SRGBColorSpace, channel: t.channel };
  };
  const material = (m) => {
    if (!materials.has(m.uuid)) {
      const u = {};
      for (const [k, v] of Object.entries(m.userData)) if (['boolean', 'number', 'string'].includes(typeof v)) u[k] = v;
      const e = { key: m.customProgramCacheKey().slice(0, 90), type: m.type, color: m.color?.toArray() || [1, 1, 1], roughness: m.roughness ?? .9, metalness: m.metalness ?? 0, opacity: m.opacity,
        transparent: m.transparent, alphaTest: m.alphaTest, side: m.side, vertexColors: m.vertexColors, emissive: m.emissive?.toArray(), emissiveIntensity: m.emissiveIntensity,
        normalScale: m.normalScale?.x, data: u, index: materials.size };
      for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'alphaMap']) e[k] = image(m[k]);
      materials.set(m.uuid, e);
    }
    return materials.get(m.uuid).index;
  };
  const geometry = (g, slot) => {
    const id = slot == null ? g.uuid : g.uuid + slot;
    if (!geos.has(id)) {
      const e = { index: geos.size };
      for (const k of ['position', 'normal', 'uv', 'color', 'soft']) if (g.attributes[k]) e[k] = [...put(plain(g.attributes[k])), g.attributes[k].itemSize];
      const n = g.attributes.position.count;
      const tris = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
      e.tris = put(slot == null ? tris : Uint32Array.from(g.groups.filter((q) => q.materialIndex === slot).flatMap((q) => [...tris.subarray(q.start, q.start + q.count)])));
      geos.set(id, e);
    }
    return geos.get(id).index;
  };

  // Everything in view of a high camera, so nothing is left out by the frustum rules.
  b.controls.maxDistance = 3000; b.camera.fov = 70; b.camera.updateProjectionMatrix();
  b.camera.position.set(10, 420, 21); b.controls.target.set(10, 8, 20); b.controls.update();
  await new Promise((r) => setTimeout(r, 2500));
  // What the cut-away views take off: 1 for the ground floor's, 2 for the upper floor's.
  const seen = () => { const s = new Set(); scene.traverseVisible((o) => s.add(o)); return s; };
  const cuts = [0, 1].map((level) => { b.setInterior(true, level); return seen(); }); b.setInterior(false);
  const near = []; scene.traverse((o) => { if (o.name === 'nature') { const n = o.userData.near; if (n && !n.visible) { n.visible = true; near.push(n); } } });
  scene.updateMatrixWorld(true);
  const M = new THREE.Matrix4(), W = new THREE.Matrix4(), c = new THREE.Color();
  let ground, sea, sky;
  scene.traverseVisible((o) => {
    if (o.name === 'terrain') { ground = o; return; }
    if (o.userData?.backdrop) return;
    if (!o.isMesh || !o.geometry.attributes.position) return;
    const mat = [].concat(o.material)[0];
    if (mat.userData.dots === 'sea') { sea = o; return; }
    let root = o; while (root.parent && root.parent !== scene) root = root.parent;
    const node = { root: root.name, name: o.name, material: material(mat), cut: (cuts[0].has(o) ? 0 : 1) + (cuts[1].has(o) ? 0 : 2) };
    if (o.isInstancedMesh) {
      if (!o.count) return;
      if (mat.userData.canalTile) { // each tile wears its own column of the roof picture
        const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, n = P.count, I = g.index;
        const pos = new Float32Array(n * o.count * 3), nor = new Float32Array(n * o.count * 3), uv = new Float32Array(n * o.count * 2), idx = new Uint32Array(I.count * o.count), v = new THREE.Vector3(), Q = new THREE.Matrix3();
        const rnd = (x) => { const s = Math.sin(x) * 43758.5453; return s - Math.floor(s); };
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, M); W.multiplyMatrices(o.matrixWorld, M); Q.getNormalMatrix(W);
          const len = v.setFromMatrixColumn(M, 1).length(), col = Math.floor(rnd(i * 12.9898) * 14), jit = (rnd(i * 7.13) - .5) * .03;
          for (let k = 0; k < n; k++) {
            v.fromBufferAttribute(P, k).applyMatrix4(W).toArray(pos, (i * n + k) * 3);
            v.fromBufferAttribute(N, k).applyMatrix3(Q).normalize().toArray(nor, (i * n + k) * 3);
            uv[(i * n + k) * 2] = (col + .18 + .64 * U.getX(k)) / 14; uv[(i * n + k) * 2 + 1] = U.getY(k) * len / 2.4 + jit;
          }
          for (let k = 0; k < I.count; k++) idx[i * I.count + k] = I.getX(k) + i * n;
        }
        const g2 = new THREE.BufferGeometry();
        g2.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g2.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g2.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g2.setIndex(new THREE.BufferAttribute(idx, 1));
        node.canal = true; node.geometry = geometry(g2); node.matrix = new THREE.Matrix4().elements;
      } else {
        const mats = new Float32Array(o.count * 16), cols = o.instanceColor && new Float32Array(o.count * 3);
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, M); W.multiplyMatrices(o.matrixWorld, M).toArray(mats, i * 16);
          if (cols) { o.getColorAt(i, c); c.toArray(cols, i * 3); }
        }
        node.geometry = geometry(o.geometry); node.count = o.count; node.instances = put(mats); if (cols) node.colors = put(cols);
      }
    } else if (Array.isArray(o.material)) { // one node a material
      for (const slot of new Set(o.geometry.groups.map((q) => q.materialIndex))) nodes.push({ ...node, material: material(o.material[slot]), geometry: geometry(o.geometry, slot), matrix: [...o.matrixWorld.elements] });
      return;
    } else { node.geometry = geometry(o.geometry); node.matrix = [...o.matrixWorld.elements]; }
    nodes.push(node);
  });
  scene.traverse((o) => { if (o.userData?.backdrop) sky = o; });

  // The ground and the sea are painted by their shaders: photograph their colour, unlit, from straight above.
  const keep = renderer.getRenderTarget(), shown = scene.children.map((o) => o.visible), bg = scene.background, fog = scene.fog;
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
  const grab = async (mesh, name, [x0, z0, x1, z1], n) => {
    const m = mesh.material, before = m.onBeforeCompile, key = m.customProgramCacheKey;
    m.onBeforeCompile = (sh, r) => {
      before.call(m, sh, r);
      if (sh.uniforms.uTreeShade) sh.uniforms.uTreeShade = { value: white };
      const end = sh.fragmentShader.lastIndexOf('}');
      sh.fragmentShader = sh.fragmentShader.slice(0, end) + '\n gl_FragColor = vec4(pow(clamp(diffuseColor.rgb, 0., 1.), vec3(1. / 2.2)), diffuseColor.a);\n}';
    };
    m.customProgramCacheKey = () => key.call(m) + '|albedo'; m.needsUpdate = true;
    const blending = m.blending; m.blending = THREE.NoBlending;
    scene.children.forEach((o) => { o.visible = o === mesh; }); scene.background = null; scene.fog = null;
    const cam = new THREE.OrthographicCamera(-(x1 - x0) / 2, (x1 - x0) / 2, (z1 - z0) / 2, -(z1 - z0) / 2, 1, 900);
    cam.position.set((x0 + x1) / 2, 500, (z0 + z1) / 2); cam.up.set(0, 0, -1); cam.lookAt(cam.position.x, 0, cam.position.z); cam.updateMatrixWorld();
    const rt = new THREE.WebGLRenderTarget(n, n); renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam);
    await save(rt, name, n, n);
    m.onBeforeCompile = before; m.customProgramCacheKey = key; m.blending = blending; m.needsUpdate = true; rt.dispose();
  };
  const save = async (rt, name, w, h) => {
    const px = new Uint8Array(w * h * 4); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const im = new ImageData(w, h); for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    canvas.getContext('2d').putImageData(im, 0, 0);
    await post(name, await pngOf(canvas));
  };
  const box = new THREE.Box3().setFromObject(ground), wide = [box.min.x, box.min.z, box.max.x, box.max.z], club = [-92, -62, -20, 10];
  const mesh = (o) => { o.geometry.setDrawRange(0, Infinity); return { geometry: geometry(o.geometry), matrix: [...o.matrixWorld.elements] }; };
  const size = Math.min(8192, renderer.capabilities.maxTextureSize);
  await grab(ground, 'cyc-ground', wide, size);
  await grab(ground, 'cyc-ground-club', club, size);
  await grab(sea, 'cyc-sea', wide, 4096);

  // The sky and the coast, unrolled into a panorama (stored at half strength: it goes past white).
  {
    const m = new THREE.ShaderMaterial({ uniforms: { paper: { value: 0 } }, depthTest: false,
      vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: sky.material.fragmentShader.replace('varying vec3 bearing;', 'varying vec2 at;')
        .replace('vec3 d = normalize(bearing);', 'float lon = at.x * 3.14159265, lat = at.y * 1.57079633; vec3 d = vec3(sin(lon) * cos(lat), sin(lat), -cos(lon) * cos(lat));')
        .replace('if (air < .001) discard;', 'air = 1.;').replace(/float az = atan\(d\.x, -d\.z\)/, 'float az = lon')
        .replace(/px = max\(length\(fwidth\(d\)\)\*\.7, 1e-5\)/, 'px = .0009')
        .replace(/gl_FragColor = [^;]+;/, 'gl_FragColor = vec4(pow(clamp(sky * .5, 0., 1.), vec3(1. / 2.2)), 1.);') });
    const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)); s.children[0].frustumCulled = false;
    const rt = new THREE.WebGLRenderTarget(8192, 4096); renderer.setRenderTarget(rt); renderer.render(s, new THREE.Camera()); await save(rt, 'cyc-sky', 8192, 4096); rt.dispose(); m.dispose();
  }
  scene.children.forEach((o, i) => { o.visible = shown[i]; }); scene.background = bg; scene.fog = fog; renderer.setRenderTarget(keep);
  near.forEach((n) => { n.visible = false; });

  const surface = { ground: mesh(ground), sea: mesh(sea) };
  for (const j of jobs) await j();
  let sun; scene.traverse((o) => { if (o.isDirectionalLight) sun = o; });
  const { KINDS } = await import('/bandol/js/finishes.js').catch(() => ({}));
  const all = new Blob(parts), step = 24e6; let files = 0;
  for (let at = 0; at < all.size; at += step) await post('cyc-bin-' + files++, all.slice(at, at + step));
  const manifest = { files, bytes, wide, club, geometries: [...geos.values()], materials: [...materials.values()], images: [...images.values()], nodes, ...surface, kinds: KINDS || null, sun: [90, 106, 115] };
  await post('cyc-scene', new Blob([JSON.stringify(manifest)]));
  return { nodes: nodes.length, geometries: geos.size, materials: materials.size, images: images.size, MB: Math.round(bytes / 1e6), files };
}
