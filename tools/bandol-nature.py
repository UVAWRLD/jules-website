"""Seamless ground and bark for the Bandol 3D, made in Blender (no third-party files).

  Blender -b -P tools/bandol-nature.py -- <out_dir>

pinede: 2.4 m of sandy grit under the pines, with real pebbles, fallen needle pairs, twigs and
        cones laid out as geometry, seen from above. Colour, normal and occlusion come from Cycles passes.
asphalt: 1.6 m of worn road surface, warm grey stones of 4 to 9 mm set in darker binder.
bark:   0.8 x 0.8 m of Aleppo pine bark: long grey plates, split by dark upright cracks.
"""
import bpy, sys, math, os
import numpy as np
from mathutils import Matrix, Euler

out = sys.argv[sys.argv.index('--') + 1]
rng = np.random.default_rng(7)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def tile_noise(n, cells, seed, ry=1):
    """Value noise that wraps: cells across, cells * ry down."""
    r = np.random.default_rng(seed)
    cy = max(1, int(cells * ry))
    g = r.random((cy, cells))
    y, x = np.meshgrid(np.arange(n) / n * cy, np.arange(n) / n * cells, indexing='ij')
    i, j = np.floor(y).astype(int), np.floor(x).astype(int)
    fy, fx = y - i, x - j
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    a, b = g[i % cy, j % cells], g[i % cy, (j + 1) % cells]
    c, d = g[(i + 1) % cy, j % cells], g[(i + 1) % cy, (j + 1) % cells]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(n, cells, seed, octaves=5, ry=1):
    t, amp, s = np.zeros((n, n)), .5, 0
    for o in range(octaves):
        t += amp * tile_noise(n, cells * 2 ** o, seed + o, ry)
        s += amp
        amp *= .5
    return t / s


def save(name, rgb, fmt='JPEG', q=88):
    h, w = rgb.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'Non-Color'
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(rgb, 0, 1)
    im.pixels.foreach_set(px[::-1].ravel())
    im.filepath_raw = os.path.join(out, name)
    im.file_format = fmt
    bpy.context.scene.render.image_settings.quality = q
    im.save(quality=q)


def normal_from(h, metres, strength=1.):
    n = h.shape[0]
    px = metres / n
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px) * strength
    dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / (2 * px) * strength
    l = np.sqrt(dx * dx + dy * dy + 1)
    return np.stack([-dx / l * .5 + .5, -dy / l * .5 + .5, 1 / l * .5 + .5], -1)


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= .0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - .055)


# ---------------------------------------------------------------- bark
def cracks(n, x, y, cx, cy, seed, aspect):
    """Distance to the nearest gap between wrapped, staggered cells, and a value per cell."""
    jit = np.random.default_rng(seed).random((cy, cx, 3))
    gx, gy = x * cx, y * cy
    ix, iy = np.floor(gx).astype(int), np.floor(gy).astype(int)
    best, second, ident = np.full((n, n), 9.), np.full((n, n), 9.), np.zeros((n, n))
    for dy in (-2, -1, 0, 1, 2):
        for dx in (-1, 0, 1):
            jx, jy = ix + dx, iy + dy
            j = jit[jy % cy, jx % cx]
            d = np.hypot(jx + .5 + (j[..., 0] - .5) * .95 - gx, (jy + .5 + (j[..., 1] - .5) * 1.5 - gy) * aspect)
            closer = d < best
            second = np.where(closer, best, np.minimum(second, d))
            ident = np.where(closer, j[..., 2], ident)
            best = np.where(closer, d, best)
    return second - best, ident


def bark(n=1024):
    y, x = np.meshgrid(np.arange(n) / n, np.arange(n) / n, indexing='ij')
    wx = x + .055 * (fbm(n, 5, 3, 6) - .5) * 2 + .012 * (fbm(n, 44, 15, 3) - .5) * 2
    wy = y + .05 * (fbm(n, 6, 30, 6) - .5) * 2 + .014 * (fbm(n, 40, 35, 3) - .5) * 2
    e1, id1 = cracks(n, wx, wy, 15, 8, 1, .8)
    e2, id2 = cracks(n, wx + .013, wy, 38, 21, 2, .8)
    width = fbm(n, 9, 60, 3)                         # some gaps close up, some stay open
    p1 = smooth(-.02, .05 + .34 * width, e1)
    p2 = smooth(0, .08 + .3 * (1 - width), e2)
    flake, grain = fbm(n, 18, 70, 6, .45), fbm(n, 80, 90, 3, .35)
    lift = np.mod(flake * 5 + id2, 1)                # thin scales, each with a lifted lower lip
    h = .011 * p1 + .0038 * p2 * p1 + .0016 * lift * p1 + .0016 * grain
    deep = (.24 + .76 * p1) * (.62 + .38 * p2)
    warm, grey = np.array([.265, .205, .155]), np.array([.355, .325, .290])
    t = np.clip(.25 + .9 * (id2 - .5) + 1.5 * (flake - .42), 0, 1)[..., None]
    col = warm * (1 - t) + grey * t
    col = col * (.74 + .32 * id1 + .2 * (id2 - .5))[..., None]
    col = col * (.62 + .76 * grain)[..., None] * (.86 + .28 * fbm(n, 3, 120, 3))[..., None]
    rust = np.array([.150, .098, .066])
    col = col + (rust - col) * (.6 * (1 - p1))[..., None]
    save('bark_diff.jpg', srgb(col * deep[..., None]), q=86)
    save('bark_nor.jpg', normal_from(h, .8, .62), q=86)


# ---------------------------------------------------------------- asphalt
def asphalt(n=1024):
    y, x = np.meshgrid(np.arange(n) / n, np.arange(n) / n, indexing='ij')
    big, idb = cracks(n, x, y, 170, 170, 11, 1)
    fine, idf = cracks(n, x, y, 330, 330, 12, 1)
    sits = idb > .42                                 # larger stones, finer ones between them
    edge, tone = np.where(sits, big, fine * .8), np.where(sits, idb, idf)
    stone = smooth(.04, .42, edge)
    worn = fbm(n, 4, 500, 5)
    h = .0011 * stone * (.5 + .5 * tone) + .0009 * worn
    kinds = np.array([[.235, .222, .205], [.285, .268, .245], [.190, .184, .176], [.335, .312, .280], [.215, .196, .172]])
    col = kinds[(tone * 9973 % 5).astype(int)] * (.8 + .4 * worn)[..., None]
    binder = np.array([.098, .094, .090])
    col = binder + (col - binder) * (.25 + .75 * stone * (.55 + .7 * worn))[..., None]
    save('asphalt_diff.jpg', srgb(col), q=84)
    save('asphalt_nor.jpg', normal_from(h, 1.6, .75), q=84)
    save('asphalt_orm.jpg', np.stack([.72 + .28 * stone, .97 - .1 * stone * worn, 0 * stone], -1), q=80)


# ---------------------------------------------------------------- ground
TILE = 2.4


def mesh(name, verts, faces):
    m = bpy.data.meshes.new(name)
    m.from_pydata([tuple(v) for v in verts], [], faces)
    m.update()
    return m


def paint(m, colours):
    a = m.color_attributes.new('tone', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.column_stack([colours, np.ones(len(colours))]).astype(np.float32).ravel())


def material():
    mt = bpy.data.materials.new('tone')
    mt.use_nodes = True
    nt = mt.node_tree
    nt.nodes.clear()
    o, b, a = nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeBsdfDiffuse'), nt.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'tone'
    nt.links.new(a.outputs['Color'], b.inputs['Color'])
    nt.links.new(b.outputs[0], o.inputs[0])
    return mt


def ground_height(n):
    return .016 * fbm(n, 4, 200, 4) + .0062 * fbm(n, 26, 210, 5) + .0024 * fbm(n, 110, 220, 3)


def pinede(px=2048):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    mt = material()
    N = 900
    H = ground_height(N)
    hat = lambda x, y: H[(np.floor(y / TILE * N).astype(int)) % N, (np.floor(x / TILE * N).astype(int)) % N]

    # sand
    pad = 40
    idx = np.arange(-pad, N + pad + 1)
    gy, gx = np.meshgrid(idx, idx, indexing='ij')
    z = H[gy % N, gx % N]
    v = np.stack([gx / N * TILE, gy / N * TILE, z], -1).reshape(-1, 3)
    M = len(idx)
    a = (np.arange(M - 1)[:, None] * M + np.arange(M - 1)[None]).ravel()
    faces = np.stack([a, a + 1, a + M + 1, a + M], -1)
    me = bpy.data.meshes.new('sand')
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.astype(np.float32).ravel())
    me.loops.add(faces.size); me.loops.foreach_set('vertex_index', faces.ravel())
    me.polygons.add(len(faces)); me.polygons.foreach_set('loop_start', np.arange(0, faces.size, 4))
    me.update()
    big, fine = fbm(N, 5, 300, 4), fbm(N, 150, 310, 3)
    c = np.array([.385, .300, .215])[None, None] * (.72 + .5 * big + .42 * (fine - .5))[..., None]
    speck = rng.random((N, N))
    c = np.where((speck > .965)[..., None], c * 1.42, np.where((speck < .05)[..., None], c * .56, c))
    paint(me, c[gy % N, gx % N].reshape(-1, 3))
    me.materials.append(mt)
    sc.collection.objects.link(bpy.data.objects.new('sand', me))

    V, F, C, count = [], [], [], 0

    def add(verts, faces, colour):
        nonlocal count
        x, y = verts[:, 0], verts[:, 1]
        for ox in (-TILE, 0, TILE):
            for oy in (-TILE, 0, TILE):
                if x.max() + ox < -.05 or x.min() + ox > TILE + .05 or y.max() + oy < -.05 or y.min() + oy > TILE + .05:
                    continue
                V.append(verts + [ox, oy, 0]); F.append(faces + count); C.append(np.broadcast_to(colour, (len(verts), 3)))
                count += len(verts)

    # pebbles: squashed, faceted icospheres, many tiny, few large
    import bmesh
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    bm.verts.ensure_lookup_table()
    iv = np.array([p.co[:] for p in bm.verts]); fi = np.array([[q.index for q in f.verts] for f in bm.faces]); bm.free()
    tones = np.array([[.46, .40, .33], [.36, .32, .28], [.50, .45, .39], [.33, .26, .19], [.42, .33, .25], [.27, .25, .23]])
    for _ in range(5200):
        r = .0022 + .0125 * rng.random() ** 4.2
        k = 1 + .28 * np.sin(iv @ rng.normal(size=3) * 2.2 + rng.random() * 6)
        p = iv * k[:, None] * r * np.array([1, .62 + .38 * rng.random(), .42 + .25 * rng.random()])
        t = rng.random() * 6.283
        p = p @ np.array([[math.cos(t), math.sin(t), 0], [-math.sin(t), math.cos(t), 0], [0, 0, 1]])
        x, y = rng.random(2) * TILE
        p = p + [x, y, hat(np.array(x), np.array(y)) + r * .1]
        add(p, fi, tones[rng.integers(6)] * (.72 + .5 * rng.random()))

    # needles fall in pairs joined at the sheath, 7 to 10 cm, straw to rust, thicker in drifts
    drift = fbm(N, 6, 400, 3)
    placed = 0
    while placed < 5200:
        x, y = rng.random(2) * TILE
        if rng.random() > smooth(.36, .66, drift[int(y / TILE * N) % N, int(x / TILE * N) % N]) + .07:
            continue
        placed += 1
        L, a0 = .062 + .04 * rng.random(), rng.random() * 6.283
        tone = np.array([[.33, .205, .098], [.40, .275, .145], [.25, .145, .075], [.45, .335, .20], [.21, .185, .085]])[rng.integers(5)] * (.75 + .5 * rng.random())
        lift = .001 + .006 * rng.random()
        for side in (-1, 1):
            a = a0 + side * (.03 + .13 * rng.random()); bend = (rng.random() - .5) * .5
            s = np.linspace(0, 1, 6)
            ang = a + bend * s
            cx, cy = x + np.cumsum(np.cos(ang)) * L / 6, y + np.cumsum(np.sin(ang)) * L / 6
            cz = hat(cx, cy); cz = np.maximum(cz, cz.mean()) + lift
            wd = .00105 * (1 - .65 * s ** 3)
            nx, ny = -np.sin(ang) * wd, np.cos(ang) * wd
            vv = np.concatenate([np.stack([cx + nx, cy + ny, cz], -1), np.stack([cx, cy, cz + .0009], -1), np.stack([cx - nx, cy - ny, cz], -1)])
            q = []
            for i in range(5):
                q += [[i, i + 1, 7 + i], [i, 7 + i, 6 + i], [6 + i, 7 + i, 13 + i], [6 + i, 13 + i, 12 + i]]
            add(vv, np.array(q), tone)

    # broken twigs and bark crumbs
    for _ in range(150):
        L, a = .02 + .07 * rng.random() ** 2, rng.random() * 6.283
        x, y = rng.random(2) * TILE; r = .0012 + .0024 * rng.random()
        t = np.linspace(0, 6.283, 7)[:-1]
        ring = np.stack([np.zeros(6), np.cos(t) * r, np.sin(t) * r], -1)
        p = np.concatenate([ring, ring * [1, .8, .8] + [L, 0, 0]]) @ np.array([[math.cos(a), math.sin(a), 0], [-math.sin(a), math.cos(a), 0], [0, 0, 1]])
        p = p + [x, y, hat(np.array(x), np.array(y)) + r * 1.2]
        add(p, np.array([[i, (i + 1) % 6, 6 + (i + 1) % 6] for i in range(6)] + [[i, 6 + (i + 1) % 6, 6 + i] for i in range(6)]), np.array([.17, .125, .09]) * (.7 + .8 * rng.random()))

    v, f, c = np.concatenate(V), np.concatenate(F), np.concatenate(C)
    me = bpy.data.meshes.new('litter')
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.astype(np.float32).ravel())
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel().astype(np.int32))
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 3))
    me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    me.update(); paint(me, c); me.materials.append(mt)
    sc.collection.objects.link(bpy.data.objects.new('litter', me))

    cd = bpy.data.cameras.new('cam'); cd.type = 'ORTHO'; cd.ortho_scale = TILE; cd.clip_end = 10
    cam = bpy.data.objects.new('cam', cd); cam.location = (TILE / 2, TILE / 2, 3); sc.collection.objects.link(cam); sc.camera = cam
    w = bpy.data.worlds.new('w'); w.use_nodes = True; sc.world = w
    w.light_settings.distance = .035
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 40; sc.cycles.use_denoising = False
    sc.render.resolution_x = sc.render.resolution_y = px
    vl = sc.view_layers[0]
    vl.use_pass_diffuse_color = vl.use_pass_normal = vl.use_pass_ambient_occlusion = True
    try:
        sc.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'
    except Exception:
        pass
    sc.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'
    sc.render.image_settings.color_depth = '16'
    sc.render.filepath = os.path.join(out, 'pinede.exr')
    bpy.ops.render.render(write_still=True)
    return os.path.join(out, 'pinede.exr')


def passes(path):
    """Read the colour, normal and occlusion layers back (OpenImageIO ships with Blender)."""
    import OpenImageIO as oiio
    im, found, k = oiio.ImageInput.open(path), {}, 0
    while im.seek_subimage(k, 0):
        spec = im.spec()
        for key in ('Diffuse Color', 'Normal', 'Ambient Occlusion'):
            if key in spec.channelnames[0]:
                found[key] = np.asarray(im.read_image(k, 0, 0, spec.nchannels, 'float')).reshape(spec.height, spec.width, spec.nchannels)
        k += 1
    im.close()
    os.remove(path)
    return found['Diffuse Color'], found['Normal'], found['Ambient Occlusion']


bpy.ops.wm.read_factory_settings(use_empty=True)
only = sys.argv[-1] if sys.argv[-1] in ('bark', 'asphalt') else None  # one set at a time, for tuning
if only != 'bark': asphalt()
if only != 'asphalt': bark()
if only: sys.exit()
col, nor, ao = passes(pinede())
ao = np.clip(ao.mean(-1, keepdims=True), 0, 1)
save('pinede_diff.jpg', srgb(col * (.3 + .7 * ao)), q=84)
nor = nor / np.maximum(1e-4, np.linalg.norm(nor, axis=-1, keepdims=True))
nor[..., 2] = np.maximum(nor[..., 2], .25)
nor[..., :2] *= .8
nor = nor / np.linalg.norm(nor, axis=-1, keepdims=True)
save('pinede_nor.jpg', nor * .5 + .5, q=84)
print('NATURE DONE', col.mean((0, 1)), ao.mean())
