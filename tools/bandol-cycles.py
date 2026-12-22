"""The live 3D scene, rebuilt in Blender and rendered with Cycles.
Export first: see tools/bandol-cycles-export.js; move its cyc-* files into one folder.
  blender -b --factory-startup -P tools/bandol-cycles.py -- build FOLDER            writes FOLDER/scene.blend
  blender -b FOLDER/scene.blend -P tools/bandol-cycles.py -- render FOLDER views.json [samples] [scale]
views.json: [{"name", "at": [x, y, z], "to": [x, y, z], "fov", "w", "h"}], in the site's coordinates."""
import json, math, os, re, sys, time
import bpy, numpy as np
from mathutils import Matrix, Vector

MODE, DIR, *REST = sys.argv[sys.argv.index('--') + 1:]
SITE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site')
UP = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # y up to z up
at = lambda p: Vector((p[0], -p[2], p[1]))


class G:
    """Small helper to write node graphs as expressions."""
    def __init__(s, m): m.use_nodes = True; s.t = m.node_tree; s.t.nodes.clear()
    def n(s, kind, out=0, ins=None, **props):
        n = s.t.nodes.new(kind)
        for k, v in props.items(): setattr(n, k, v)
        for k, v in (ins or {}).items():
            if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, n.inputs[k])
            elif v is not None: n.inputs[k].default_value = v
        return n.outputs[out] if out is not None else n
    def m(s, op, *a): return s.n('ShaderNodeMath', 0, dict(enumerate(a)), operation=op)
    def v(s, op, *a): return s.n('ShaderNodeVectorMath', 0, dict(enumerate(a)), operation=op)
    def scale(s, a, k): return s.n('ShaderNodeVectorMath', 0, {0: a, 'Scale': k}, operation='SCALE')
    def tex(s, im, uv, **p):
        return s.n('ShaderNodeTexImage', None, {'Vector': uv}, image=im, **p)
    def split(s, x): n = s.n('ShaderNodeSeparateXYZ', None, {0: x}); return n.outputs
    def join(s, x, y, z=0.): return s.n('ShaderNodeCombineXYZ', 0, {0: x, 1: y, 2: z})
    def noise(s, p, scale, detail=2.): return s.n('ShaderNodeTexNoise', 0, {'Vector': p, 'Scale': scale, 'Detail': detail})
    def mix(s, f, a, b): return s.n('ShaderNodeMixShader', 0, {0: f, 1: a, 2: b})
    def end(s, shader): s.n('ShaderNodeOutputMaterial', None, {0: shader})


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    S = json.loads(open(f'{DIR}/cyc-scene.png').read())
    raw = b''.join(open(f'{DIR}/cyc-bin-{i}.png', 'rb').read() for i in range(S['files']))
    floats = lambda r: np.frombuffer(raw, np.float32, r[1], r[0])
    ints = lambda r: np.frombuffer(raw, np.uint32, r[1], r[0]).astype(np.int32)
    scene = bpy.context.scene
    images, means = {}, {}

    def picture(path, srgb):
        key = (path, srgb)
        if key not in images:
            im = bpy.data.images.load(path, check_existing=False)
            im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
            images[key] = im
        return images[key]

    def mean(path):
        if path not in means:
            im = bpy.data.images.load(path, check_existing=False); im.colorspace_settings.name = 'Non-Color'
            px = np.empty(len(im.pixels), np.float32); im.pixels.foreach_get(px); px = px.reshape(-1, 4)[::7, :3]
            means[path] = (px.mean(0), np.where(px <= .04045, px / 12.92, ((px + .055) / 1.055) ** 2.4).mean(0))
            bpy.data.images.remove(im)
        return means[path]

    def file(t):
        i = S['images'][t['image']]
        return os.path.normpath(SITE + i['url']) if i.get('url') else f"{DIR}/{i['file']}.png"

    def coords(g, t, canal=False):
        uv = g.n('ShaderNodeUVMap', 0, uv_map='UV')
        rx, ry = (1, 1) if canal else t['repeat']
        ox, oy = (0, 0) if canal else t['offset']
        flip = S['images'][t['image']]['flip']
        return g.n('ShaderNodeMapping', 0, {0: uv, 'Location': (ox, oy if flip else 1 - oy, 0), 'Scale': (rx, ry if flip else -ry, 1)})

    def material(e, tinted, canal):
        m = bpy.data.materials.new(f"m{e['index']}"); g = G(m); key = e['key']
        col = (*[max(0., c) for c in e['color']], )
        base = g.join(*col)
        if e['vertexColors']: base = g.v('MULTIPLY', base, g.n('ShaderNodeVertexColor', 0, layer_name='Col'))
        if tinted: base = g.v('MULTIPLY', base, g.n('ShaderNodeObjectInfo', 1))
        rough, metal, normal, alpha = e['roughness'], e['metalness'], None, None
        P = g.n('ShaderNodeNewGeometry', 0)
        kind = (re.findall(r'\|real\d*\|([^|]+)', key) or [None])[0]
        if kind:
            k = S['kinds'][kind]; sx, sy = k['size']; box = {}
            if k.get('uv'):
                uv = g.n('ShaderNodeUVMap', 0, uv_map='UV'); u, v, _ = g.split(uv)
                gap, shade = None, None
                if k.get('boards'):
                    w = k['boards']; row = g.m('FLOOR', g.m('DIVIDE', v, w)); fv = g.m('FRACT', g.m('DIVIDE', v, w))
                    cu = g.m('ADD', g.m('DIVIDE', u, 3.6), g.m('MULTIPLY', row, .381966)); fu = g.m('FRACT', cu)
                    who = g.n('ShaderNodeTexWhiteNoise', 0, {0: g.join(g.m('FLOOR', cu), row)}, noise_dimensions='2D')
                    away = lambda f: g.m('SUBTRACT', .5, g.m('ABSOLUTE', g.m('SUBTRACT', f, .5)))
                    gap = g.m('MAXIMUM', g.m('LESS_THAN', away(fu), .00058), g.m('LESS_THAN', away(fv), .0026 / w)); shade = who
                    vec = g.join(g.m('ADD', g.m('DIVIDE', u, 2.), g.m('MULTIPLY', who, 7.)),
                                 g.m('DIVIDE', g.m('ADD', g.m('ADD', 30., g.m('MULTIPLY', g.m('FLOOR', g.m('MULTIPLY', who, 33.)), 31.03)), g.m('MULTIPLY', g.m('SUBTRACT', fv, .5), 23.)), 1024.))
                elif k.get('joints'):
                    j = k['joints']; cu, cv = g.m('DIVIDE', u, j), g.m('DIVIDE', v, j)
                    who = g.n('ShaderNodeTexWhiteNoise', 0, {0: g.join(g.m('FLOOR', cu), g.m('FLOOR', cv))}, noise_dimensions='2D')
                    away = lambda c: g.m('SUBTRACT', .5, g.m('ABSOLUTE', g.m('SUBTRACT', g.m('FRACT', c), .5)))
                    gap = g.m('LESS_THAN', g.m('MINIMUM', away(cu), away(cv)), .0016 / j); shade = who
                    vec = g.v('ADD', g.v('DIVIDE', uv, (sx, sy, 1)), g.scale(g.join(who, who), 7.))
                else: vec = g.v('DIVIDE', uv, (sx, sy, 1))
            else:
                vec = g.v('DIVIDE', P, (sx, sx, sy)); box = dict(projection='BOX', projection_blend=.15); gap = shade = None
            d, o, nn = file(e['map']), file(e['roughnessMap']), file(e['normalMap'])
            t = g.v('DIVIDE', g.tex(picture(d, True), vec, **box).outputs[0], tuple(map(float, mean(d)[1])))
            hue = .7 if k['set'] in ('fabric', 'oak') else .12
            grey = g.n('ShaderNodeVectorMath', 1, {0: t, 1: (1 / 3,) * 3}, operation='DOT_PRODUCT')
            t = g.v('ADD', g.scale(t, hue), g.scale(g.join(grey, grey, grey), 1 - hue))
            t = g.v('MAXIMUM', (.25,) * 3, g.v('ADD', g.scale(t, k['tone']), (1 - k['tone'],) * 3))
            orm = g.split(g.tex(picture(o, False), vec, **box).outputs[0]); om = mean(o)[0]
            cloud = g.m('ADD', 1 - 2 * k['cloud'] * .5, g.m('MULTIPLY', g.noise(P, .9, 3.), 2 * k['cloud']))
            base = g.scale(g.v('MULTIPLY', base, t), cloud)
            rough = g.n('ShaderNodeClamp', 0, {0: g.m('ADD', rough - om[1] * k['rough'][1], g.m('MULTIPLY', orm[1], k['rough'][1])), 1: .12})
            strength = k['relief']
            if gap:
                base = g.scale(base, g.m('MULTIPLY', g.m('ADD', .95, g.m('MULTIPLY', shade, .1)), g.m('SUBTRACT', 1., g.m('MULTIPLY', gap, .8))))
            if box:  # a box projection has no tangents: the brightness of the scan makes the relief
                normal = g.n('ShaderNodeBump', 0, {'Strength': min(1., .45 * strength), 'Distance': .004, 'Height': grey})
            else:
                normal = g.n('ShaderNodeNormalMap', 0, {'Strength': strength, 'Color': g.tex(picture(nn, False), vec).outputs[0]}, uv_map='UV')
        elif e['map']:
            uv = coords(g, e['map'], canal); t = g.tex(picture(file(e['map']), e['map']['srgb']), uv)
            base = g.v('MULTIPLY', base, t.outputs[0])
            if e['transparent'] or e['alphaTest']: alpha = t.outputs[1]
            if e.get('alphaMap'): alpha = g.split(g.tex(picture(file(e['alphaMap']), False), coords(g, e['alphaMap'])).outputs[0])[1]
            if e['normalMap']:
                normal = g.n('ShaderNodeNormalMap', 0, {'Strength': e.get('normalScale') or 1, 'Color': g.tex(picture(file(e['normalMap']), False), coords(g, e['normalMap'], canal)).outputs[0]}, uv_map='UV')
            if e['roughnessMap']:
                orm = g.split(g.tex(picture(file(e['roughnessMap']), False), coords(g, e['roughnessMap'], canal)).outputs[0])
                if metal == 1: metal = orm[2]
                rough = g.m('MULTIPLY', orm[1], rough)
        elif 'limestone' in key or 'neighbours' in key:
            base = g.scale(base, g.m('ADD', .72, g.m('MULTIPLY', g.noise(P, 2.4, 6.), .5)))
            if 'neighbours' in key: base = g.scale(base, .6)
            if 'limestone' in key: normal = g.n('ShaderNodeBump', 0, {'Strength': .8, 'Distance': .05, 'Height': g.noise(P, 5., 8.)})

        if 'soft|0.2' in key: base = g.scale(base, .88)  # the drive, as dark as the walks painted in the ground
        leaf = any(x in key for x in ('aleppo-leaf', 'leaf-cards', 'grass-tufts'))
        clear = e['transparent'] and not e['map'] and e['opacity'] < .3
        if clear:  # panes: a clear sheet with real reflections
            tint = tuple(1 - .12 * (1 - min(1., c * 1.25)) for c in col)
            face = g.n('ShaderNodeLayerWeight', 1, {0: .5}); f = g.m('ADD', .045, g.m('MULTIPLY', .95, g.m('POWER', face, 5.)))
            see = g.n('ShaderNodeBsdfTransparent', 0, {0: (*tint, 1)}); shine = g.n('ShaderNodeBsdfGlossy', 0, {0: (1, 1, 1, 1), 'Roughness': .005})
            g.end(g.mix(f, see, shine)); return m
        if leaf:
            base = g.v('MULTIPLY', base, (1.75, 1.7, 1.45))
            dif = g.n('ShaderNodeBsdfPrincipled', 0, {'Base Color': base, 'Roughness': .55, 'Specular IOR Level': .3})
            through = g.n('ShaderNodeBsdfTranslucent', 0, {0: g.v('MULTIPLY', base, (1.25, 1.35, .6))})
            shader = g.mix(.38, dif, through)
        else:
            shader = g.n('ShaderNodeBsdfPrincipled', 0, {'Base Color': base, 'Roughness': rough, 'Metallic': metal, 'Normal': normal, 'Specular IOR Level': .5})
            if e.get('emissive') and max(e['emissive']) > 0 and e['emissiveIntensity']:
                n = shader.node; n.inputs['Emission Color'].default_value = (*e['emissive'], 1); n.inputs['Emission Strength'].default_value = e['emissiveIntensity']
                if e['emissiveMap']: g.t.links.new(g.tex(picture(file(e['emissiveMap']), True), coords(g, e['emissiveMap'])).outputs[0], n.inputs['Emission Color'])
        if 'soft|' in key:  # loose ground thins out into the soil
            soft = g.n('ShaderNodeAttribute', 2, attribute_name='soft')
            worn = g.m('ADD', soft, g.m('ADD', g.m('MULTIPLY', g.m('SUBTRACT', g.noise(P, 2.1), .5), .9), g.m('MULTIPLY', g.m('SUBTRACT', g.noise(P, 24.), .5), .9)))
            alpha = g.m('MAXIMUM', g.m('LESS_THAN', soft, .001), g.m('LESS_THAN', worn, .66))
        if alpha is not None or (e['transparent'] and e['opacity'] < 1):
            a = alpha if alpha is not None else 1.
            if e['alphaTest'] >= .05: a = g.m('GREATER_THAN', a, e['alphaTest'])
            if e['transparent'] and e['opacity'] < 1: a = g.m('MULTIPLY', a, e['opacity'])
            shader = g.mix(a, g.n('ShaderNodeBsdfTransparent'), shader)
        g.end(shader)
        return m

    meshes, mats = {}, {}
    def mesh(gi, mat, flat=False):
        if (gi, mat.name) in meshes: return meshes[gi, mat.name]
        g = S['geometries'][gi]; tris = ints(g['tris']); pos = floats(g['position'][:2])
        me = bpy.data.meshes.new(f'g{gi}'); n = len(tris) // 3
        me.vertices.add(len(pos) // 3); me.vertices.foreach_set('co', pos)
        me.loops.add(n * 3); me.loops.foreach_set('vertex_index', tris)
        me.polygons.add(n); me.polygons.foreach_set('loop_start', np.arange(0, n * 3, 3, dtype=np.int32))
        if 'uv' in g:
            uv = floats(g['uv'][:2]).reshape(-1, g['uv'][2])[:, :2]
            me.uv_layers.new(name='UV').data.foreach_set('uv', uv[tris].ravel())
        if 'color' in g:
            c = floats(g['color'][:2]).reshape(-1, g['color'][2]); c4 = np.ones((len(c), 4), np.float32); c4[:, :3] = c[:, :3]
            me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c4.ravel())
        if 'soft' in g: me.attributes.new('soft', 'FLOAT', 'POINT').data.foreach_set('value', floats(g['soft'][:2]))
        me.update(calc_edges=True); me.validate(clean_customdata=False)
        if 'normal' in g and not flat: me.normals_split_custom_set_from_vertices(floats(g['normal'][:2]).reshape(-1, 3))
        me.materials.append(mat); meshes[gi, mat.name] = me
        return me

    roots = {}
    def link(ob, root):
        if root not in roots: roots[root] = bpy.data.collections.new(root); scene.collection.children.link(roots[root])
        roots[root].objects.link(ob)
    M4 = lambda a: UP @ Matrix(np.asarray(a, float).reshape(4, 4).T.tolist())
    for i, nd in enumerate(S['nodes']):
        e = S['materials'][nd['material']]; tinted = 'colors' in nd; canal = nd.get('canal', False)
        k = (nd['material'], tinted, canal)
        if k not in mats: mats[k] = material(e, tinted, canal)
        me = mesh(nd['geometry'], mats[k], 'leaf' in e['key'] or 'grass-tufts' in e['key'])
        if 'instances' in nd:
            ms = floats(nd['instances']).reshape(-1, 16); cs = floats(nd['colors']).reshape(-1, 3) if tinted else None
            for j, a in enumerate(ms):
                o = bpy.data.objects.new(f'n{i}.{j}', me); o.matrix_world = M4(a)
                if tinted: o.color = (*cs[j].tolist(), 1)
                link(o, nd['root']); o['cut'] = nd.get('cut', 0)
        else:
            o = bpy.data.objects.new(f"n{i} {nd['name']}", me); o.matrix_world = M4(nd['matrix']); link(o, nd['root']); o['cut'] = nd.get('cut', 0)

    # Ground and sea wear the colours their shaders painted, seen from straight above.
    def plan(g, P, name, r):
        x, y, _ = g.split(P); im = picture(f'{DIR}/{name}.png', True)
        return g.tex(im, g.join(g.m('DIVIDE', g.m('SUBTRACT', x, r[0]), r[2] - r[0]), g.m('DIVIDE', g.m('ADD', y, r[3]), r[3] - r[1])), extension='EXTEND').outputs[0]
    m = bpy.data.materials.new('ground'); g = G(m); P = g.n('ShaderNodeNewGeometry', 0); x, y, _ = g.split(P); c = S['club']
    inside = g.m('MULTIPLY', g.m('MULTIPLY', g.m('GREATER_THAN', x, c[0] + .1), g.m('LESS_THAN', x, c[2] - .1)), g.m('MULTIPLY', g.m('GREATER_THAN', y, -c[3] + .1), g.m('LESS_THAN', y, -c[1] - .1)))
    col = g.n('ShaderNodeMix', 2, {0: inside, 6: plan(g, P, 'cyc-ground', S['wide']), 7: plan(g, P, 'cyc-ground-club', c)}, data_type='RGBA')
    grit = g.m('ADD', g.m('MULTIPLY', g.noise(P, 60., 3.), .5), g.noise(P, 9., 4.))
    g.end(g.n('ShaderNodeBsdfPrincipled', 0, {'Base Color': g.scale(col, g.m('ADD', .8, g.m('MULTIPLY', g.noise(P, 45., 3.), .4))), 'Roughness': .93,
          'Normal': g.n('ShaderNodeBump', 0, {'Strength': .55, 'Distance': .02, 'Height': grit})}))
    o = bpy.data.objects.new('ground', mesh(S['ground']['geometry'], m)); o.matrix_world = M4(S['ground']['matrix']); link(o, 'ground')
    m = bpy.data.materials.new('sea'); g = G(m); P = g.n('ShaderNodeNewGeometry', 0)
    waves = g.m('ADD', g.noise(g.v('MULTIPLY', P, (1, .55, 1)), .9, 4.), g.m('MULTIPLY', g.noise(P, 4., 3.), .3))
    g.end(g.n('ShaderNodeBsdfPrincipled', 0, {'Base Color': plan(g, P, 'cyc-sea', S['wide']), 'Roughness': .06, 'IOR': 1.33, 'Normal': g.n('ShaderNodeBump', 0, {'Strength': .5, 'Distance': .22, 'Height': waves})}))
    o = bpy.data.objects.new('sea', mesh(S['sea']['geometry'], m)); o.matrix_world = M4(S['sea']['matrix']); link(o, 'sea')

    # The sun where the site has it, a measured sky for light, the painted coast for the eye.
    d = at(S['sun']).normalized()
    sun = bpy.data.lights.new('sun', 'SUN'); sun.angle = math.radians(.53); sun.energy = 5.2; sun.color = (1, .9, .77)
    o = bpy.data.objects.new('sun', sun); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); scene.collection.objects.link(o)
    w = bpy.data.worlds.new('sky'); scene.world = w; g = G(w)
    ray = g.n('ShaderNodeLightPath', None); way = g.n('ShaderNodeTexCoord', 0)
    x, y, z = g.split(way)
    lon = g.m('ARCTAN2', x, y); lat = g.m('ARCSINE', z)
    view = g.n('ShaderNodeTexImage', 0, {'Vector': g.join(g.m('ADD', .5, g.m('DIVIDE', lon, 2 * math.pi)), g.m('ADD', .5, g.m('DIVIDE', lat, math.pi)))}, image=picture(f'{DIR}/cyc-sky.png', True))
    sky = g.t.nodes.new('ShaderNodeTexSky'); kinds = [i.identifier for i in sky.bl_rna.properties['sky_type'].enum_items]
    sky.sky_type = 'MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in kinds else kinds[0]
    sky.sun_disc = False; sky.sun_elevation = math.asin(d.z); sky.sun_rotation = math.atan2(d.x, d.y)
    light = g.n('ShaderNodeBackground', 0, {0: sky.outputs[0], 1: .1}, name='light')
    seen = g.n('ShaderNodeBackground', 0, {0: view, 1: 2.}, name='seen')
    pick = g.m('MAXIMUM', ray.outputs['Is Camera Ray'], g.m('MAXIMUM', ray.outputs['Is Glossy Ray'], ray.outputs['Is Transmission Ray']))
    g.n('ShaderNodeOutputWorld', None, {0: g.mix(pick, light, seen)})
    bpy.ops.wm.save_as_mainfile(filepath=f'{DIR}/scene.blend')
    print('BUILT', len(bpy.data.objects), 'objects', len(meshes), 'meshes', len(mats), 'materials')


def evening(bearing, height):
    """Low sun and sea haze. bearing in degrees from north, height above the horizon."""
    a, h = math.radians(bearing), math.radians(height)
    d = Vector((math.sin(a) * math.cos(h), math.cos(a) * math.cos(h), math.sin(h)))
    sun = bpy.data.objects['sun']; sun.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); sun.data.energy = float(os.environ.get('SUNLIGHT', 10)); k = min(1, max(0, (height - 18) / 20)); sun.data.color = (1, .7 + .2 * k, .42 + .36 * k); sun.data.angle = math.radians(.8)
    t = bpy.context.scene.world.node_tree; sky = next(n for n in t.nodes if n.type == 'TEX_SKY'); sky.sun_elevation = h; sky.sun_rotation = a
    t.nodes['light'].inputs[1].default_value = float(os.environ.get('SKYLIGHT', .24))
    t.nodes['seen'].inputs[1].default_value = float(os.environ.get('SKYSEEN', 3.2))  # the site's own sky, sea and hills, for the eye only
    m = bpy.data.materials.new('haze'); m.use_nodes = True; n = m.node_tree; n.nodes.clear()
    v = n.nodes.new('ShaderNodeVolumeScatter'); v.inputs['Density'].default_value = float(os.environ.get('HAZE', .004)); v.inputs['Anisotropy'].default_value = .72; v.inputs['Color'].default_value = (1, .93, .85, 1)
    n.links.new(v.outputs[0], n.nodes.new('ShaderNodeOutputMaterial').inputs['Volume'])
    bpy.ops.mesh.primitive_cube_add(size=1, location=(15, -14, 22)); o = bpy.context.object; o.scale = (700, 700, 56); o.data.materials.append(m)


def shade(x, y, z, size=1.):
    """One of the site's own pines, out of frame, only for the broken light it throws."""
    sets = {}
    for o in bpy.data.collections['pines'].objects: sets.setdefault(tuple(round(v, 2) for v in o.matrix_world.translation), []).append(o)
    tree = max(sets.values(), key=len)
    for o in tree:
        c = o.copy(); c.name = 'shade'; m = o.matrix_world.copy(); m.translation = (0, 0, 0)
        c.matrix_world = Matrix.Translation(at((x, y, z))) @ Matrix.Scale(size, 4) @ m; c.visible_camera = c.visible_glossy = c.visible_transmission = False
        bpy.context.scene.collection.objects.link(c)
    print('SHADE', len(tree))


def listed(path):
    """views.json, or the site's own js/shots.js: every stop, wide and tall. ONLY=entree,cour-tall picks some."""
    text = open(path).read()
    if not path.endswith('.js'): return json.loads(text)
    shots = json.loads(text[text.index('= {') + 2:].strip().rstrip(';')); size = {'wide': (2400, 1350), 'tall': (1440, 2304)}
    only = [n for n in os.environ.get('ONLY', '').split(',') if n]
    return [{**v, 'name': f'{stop}-{k}', 'w': size[k][0], 'h': size[k][1]} for stop, both in shots.items() for k, v in both.items()
            if not only or stop in only or f'{stop}-{k}' in only]


def render():
    views = listed(REST[0]); samples = int(REST[1]) if len(REST) > 1 else 64; size = float(REST[2]) if len(REST) > 2 else 1
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles
    prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'METAL'; prefs.get_devices()
    for d in prefs.devices: d.use = d.type == 'METAL'
    c.device = 'GPU'; c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = .02
    c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_use_gpu = True
    c.max_bounces = 10; c.diffuse_bounces = 4; c.glossy_bounces = 4; c.transmission_bounces = 6; c.transparent_max_bounces = 48; c.sample_clamp_indirect = 8
    s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - ' + os.environ.get('LOOK', 'Punchy'); s.view_settings.exposure = float(os.environ.get('EV', -.2))
    s.render.use_persistent_data = True
    if os.environ.get('SUN'): evening(*map(float, os.environ['SUN'].split(',')))
    if os.environ.get('SHADE'): shade(*map(float, os.environ['SHADE'].split(',')))
    if os.environ.get('PEOPLE') == '0':  # the site's see-through cut-outs give scale there, but not in a photograph
        ghosts = {f"m{e['index']}" for e in json.load(open(f'{DIR}/cyc-scene.png'))['materials'] if e['type'] == 'MeshBasicMaterial' and .5 < e['opacity'] < .6}
        for o in bpy.data.objects:
            if o.type == 'MESH' and o.data.materials and o.data.materials[0].name in ghosts: o.hide_render = True
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    cam.data.sensor_fit = 'VERTICAL'; cam.data.clip_start = .05; cam.data.clip_end = 5000
    off = [o for o in bpy.data.objects if o.get('cut') and not o.hide_render]
    for v in views:
        for o in [o for o in bpy.data.objects if o.name.startswith('shade')]: bpy.data.objects.remove(o)
        if 'shade' in v: shade(*v['shade'])
        cut = v.get('cut', 0)  # 1: the ground floor with the roofs off, 2: the upper floor
        for o in off: o.hide_render = bool(o['cut'] & cut)
        s.view_settings.exposure = float(os.environ.get('EV', -.2)) - (.25 if cut else 0)  # open to the sky, pale floors: a touch less
        t = time.time(); a, b = at(v['at']), at(v['to'])
        cam.data.angle = math.radians(v['fov']); cam.data.shift_y = v.get('rise', 0); cam.data.shift_x = v.get('side', 0); # rise: keep the walls upright, as an architect's lens does
        cam.location = a; cam.rotation_euler = (b - a).to_track_quat('-Z', 'Y').to_euler()
        s.render.resolution_x, s.render.resolution_y = int(v['w'] * size), int(v['h'] * size); s.render.resolution_percentage = 100
        s.render.image_settings.file_format = 'PNG'; s.render.filepath = f"{DIR}/out-{v['name']}.png"
        bpy.ops.render.render(write_still=True); print('RENDERED', v['name'], round(time.time() - t), 's')


# The light of the live 3D, worked out here: at every point of a grid, what arrives from six sides
# without the sun itself (js/light.js adds that, with its moving shadows).
# name, club-local corner, size in metres, step, which roofs are off (as `cut` in js/shots.js)
FIELDS = [('site', (-14, -1.5, -16), (40, 10.5, 52), .5, 0), ('rdc', (-10, -.4, -13), (24, 4, 28), .4, 1), ('etage', (-10, 2.8, -13), (24, 4, 28), .4, 2)]
SIDES = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]


def bake():
    """-- bake FOLDER x,y,z [samples]: x,y,z is the club house's origin on the site (__bandol.local(0,0,0))."""
    origin = tuple(map(float, REST[0].split(','))); samples = int(REST[1]) if len(REST) > 1 else 128
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles
    prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'METAL'; prefs.get_devices()
    for d in prefs.devices: d.use = d.type == 'METAL'
    c.device = 'GPU'; c.samples = samples; c.use_adaptive_sampling = False; c.use_denoising = False
    c.max_bounces = 6; c.diffuse_bounces = 5; c.transparent_max_bounces = 32; c.sample_clamp_indirect = 6; c.caustics_reflective = c.caustics_refractive = False
    evening(*map(float, os.environ['SUN'].split(',')))
    bpy.data.objects.remove(bpy.context.object)  # the haze
    ghosts = {f"m{e['index']}" for e in json.load(open(f'{DIR}/cyc-scene.png'))['materials'] if e['type'] == 'MeshBasicMaterial' and .5 < e['opacity'] < .6}
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.data.materials and o.data.materials[0].name in ghosts: o.hide_render = True
    off = [o for o in bpy.data.objects if o.get('cut') and not o.hide_render]
    paint = bpy.data.materials.new('probe'); g = G(paint); im_node = g.n('ShaderNodeTexImage', None); g.end(g.n('ShaderNodeBsdfDiffuse', 0, {0: (1, 1, 1, 1)}))
    g.t.nodes.active = im_node; sun = bpy.data.objects['sun']
    for name, corner, size, step, cut in FIELDS:
        t = time.time(); nx, ny, nz = (round(v / step) for v in size); n = nx * ny * nz * 6
        k = np.arange(n); x, r = k % nx, k // nx; y, r = r % ny, r // ny; z, side = r % nz, r // nz
        p = np.stack([x, y, z], 1) * step + step / 2 + np.array(corner) + np.array(origin)
        d = np.array(SIDES, float)[side]; u = np.roll(d, 1, 1); w = np.cross(d, u); e = .0008
        q = np.stack([p + d * .002 + u * a * e + w * b * e for a, b in ((-1, -1), (1, -1), (0, 1))], 1).reshape(-1, 3)
        q = np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1).astype(np.float32)
        W = 1024; H = -(-n // W); px = np.stack([k % W, k // W], 1).astype(np.float32)
        uv = np.stack([px, px + (1.9, 0), px + (0, 1.9)], 1).reshape(-1, 2) / (W, H)
        me = bpy.data.meshes.new(name); me.vertices.add(n * 3); me.vertices.foreach_set('co', q.ravel())
        me.loops.add(n * 3); me.loops.foreach_set('vertex_index', np.arange(n * 3, dtype=np.int32)); me.polygons.add(n); me.polygons.foreach_set('loop_start', np.arange(0, n * 3, 3, dtype=np.int32))
        me.uv_layers.new(name='UV').data.foreach_set('uv', uv.astype(np.float32).ravel()); me.update(calc_edges=True); me.materials.append(paint)
        o = bpy.data.objects.new(name, me); s.collection.objects.link(o)
        for a in off: a.hide_render = bool(a['cut'] & cut)
        for a in bpy.context.selected_objects: a.select_set(False)
        o.select_set(True); bpy.context.view_layer.objects.active = o
        total = np.zeros((n, 3), np.float32)
        for lit in (True, False):  # the sun's bounces, with the sky's; then the sky seen directly
            im = bpy.data.images.new(name, W, H, float_buffer=True, alpha=False); im.colorspace_settings.name = 'Non-Color'; im_node.image = im
            sun.hide_render = not lit
            s.render.bake.margin = 0
            bpy.ops.object.bake(type='DIFFUSE', pass_filter={'INDIRECT' if lit else 'DIRECT'}, margin=0, use_clear=True)
            a = np.empty(W * H * 4, np.float32); im.pixels.foreach_get(a); total += a.reshape(-1, 4)[:n, :3]; bpy.data.images.remove(im)
        np.save(f'{DIR}/light-{name}.npy', total.reshape(6, nz, ny, nx, 3)); bpy.data.objects.remove(o)
        print('BAKED', name, (nx, ny, nz), round(time.time() - t), 's', 'mean', total.reshape(6, -1, 3).mean(1).round(3).tolist())


def curve():
    """-- curve FOLDER: the photographs' tone curve as a 40-step cube, for the site's last pass."""
    n = 40; s = bpy.context.scene; W, H = n * n, n; v = np.linspace(0, 1, n); lin = .18 * 2 ** (v * 16.5 - 10)
    a = np.ones((H, W, 4), np.float32); a[..., 0] = np.tile(lin, n)[None]; a[..., 2] = np.repeat(lin, n)[None]; a[..., 1] = lin[:, None]
    im = bpy.data.images.new('curve', W, H, float_buffer=True); im.colorspace_settings.name = 'Linear Rec.709'; im.pixels.foreach_set(a.ravel())
    s.display_settings.display_device = 'sRGB'; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Punchy'; s.view_settings.exposure = 0
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGB'; s.render.image_settings.color_depth = '16'; s.render.dither_intensity = 0
    im.save_render(f'{DIR}/curve.png', scene=s)
    b = bpy.data.images.load(f'{DIR}/curve.png'); b.colorspace_settings.name = 'Non-Color'; q = np.empty(W * H * 4, np.float32); b.pixels.foreach_get(q)
    q = q.reshape(H, W, 4)[..., :3].reshape(n, n, n, 3).transpose(1, 0, 2, 3)  # blue, green, red
    np.save(f'{DIR}/curve.npy', q); print('CURVE', q[20, 20, 20], q[24, 24, 24], q[0, 0, 0], q[-1, -1, -1])


def pack():
    """-- pack FOLDER: light-*.npy and curve.npy into site/bandol/assets/light/."""
    import gzip
    out = f'{SITE}/bandol/assets/light'; os.makedirs(out, exist_ok=True)
    for name, *_ in FIELDS:
        a = np.load(f'{DIR}/light-{name}.npy')  # side, south, up, east, colour
        good = a.sum((0, 4)) > .012  # a point inside a wall or under the ground sees nothing: it borrows from its neighbours
        first = good.mean()
        for _ in range(6):
            near, n = np.zeros_like(a), np.zeros(good.shape, np.float32)
            for ax in (0, 1, 2):
                for d in (1, -1):
                    g = np.roll(good, d, ax).copy(); idx = [slice(None)] * 3; idx[ax] = 0 if d == 1 else -1; g[tuple(idx)] = False
                    near += np.roll(a, d, ax + 1) * g[None, ..., None]; n += g
            fill = ~good & (n > 0); a[:, fill] = near[:, fill] / n[fill][:, None]; good |= fill
        if name == 'site':
            level = a[:, 74:, 4:7, 46:]; free = np.median(level.reshape(6, -1, 3), 1); print('OPEN', free.round(3).tolist())
        q = (np.sqrt(np.clip(a / 4., 0, 1)) * 255 + .5).astype(np.uint8)
        with open(f'{out}/{name}.gz', 'wb') as f: f.write(gzip.compress(q.tobytes(), 9, mtime=0))
        print('PACKED', name, a.shape, 'seen', round(float(first), 3), 'max', float(a.max()), os.path.getsize(f'{out}/{name}.gz') // 1000, 'KB')
    q = (np.load(f'{DIR}/curve.npy') * 255 + .5).astype(np.uint8)
    with open(f'{out}/curve.gz', 'wb') as f: f.write(gzip.compress(q.tobytes(), 9, mtime=0))
    print('PACKED curve', os.path.getsize(f'{out}/curve.gz') // 1000, 'KB')


{'build': build, 'render': render, 'bake': bake, 'curve': curve, 'pack': pack}[MODE]()
