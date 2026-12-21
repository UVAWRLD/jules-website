"""Blender 5 · procedural height fields for the Bandol WebGL materials.
Open bandol-relief.blend and run in the Scripting workspace. Each node
graph lives on a temporary UV quad. Texture values are linear data.
"""
from math import tau
from pathlib import Path
import bpy


def graph(material, kind):
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()

    def node(name, x, y, label=''):
        n = tree.nodes.new('ShaderNode' + name)
        n.location = x, y
        n.label = label
        return n

    def connect(value, socket):
        if isinstance(value, (float, int)):
            socket.default_value = value
        else:
            tree.links.new(value, socket)

    def math(op, a, b, x, y):
        n = node('Math', x, y)
        n.operation = op
        connect(a, n.inputs[0])
        connect(b, n.inputs[1])
        return n.outputs[0]

    uv = node('TexCoord', -1470, 0)
    axes = node('SeparateXYZ', -1250, 0)
    connect(uv.outputs['UV'], axes.inputs[0])
    # Two circles in 4D give a continuous value and slope across all four edges.
    angles = [math('MULTIPLY', a, tau, -1040, 410 - i*640) for i, a in enumerate(axes.outputs[:2])]
    coords = [math(trig, a, 0, -840, 580 - i*640 - j*300)
              for i, a in enumerate(angles) for j, trig in enumerate(('COSINE', 'SINE'))]

    def noise(u, v, detail, y, label):
        p = node('CombineXYZ', -390, y)
        n = node('TexNoise', -180, y, label)
        n.noise_dimensions = '4D'
        for i, dest in enumerate([*p.inputs, n.inputs['W']]):
            connect(math('MULTIPLY', coords[i], (u if i < 2 else v) / tau, -610, y-i*225), dest)
        connect(p.outputs[0], n.inputs['Vector'])
        n.inputs['Scale'].default_value = 1
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = .65
        return n.outputs['Fac']

    if kind == 'linen':
        # Interlaced warp and weft with a slight twist in the fibres.
        waves = [math('SINE', math('MULTIPLY', a, 28, -380, -190 - 300*i), 0,
                      -170, -190 - 300*i) for i, a in enumerate(angles)]
        crossing = math('MULTIPLY', *waves, 55, -155)
        twist = math('MULTIPLY', crossing, .26, 260, -155)
        value = math('ADD', noise(77, 83, 2, 980, 'Fibre'), twist, 460, 0)
    else:
        grain = kind == 'composite'
        broad = noise(4 if grain else 6, 55 if grain else 7, 5, 990, 'Veines')
        fine = noise(15 if grain else 150, 260 if grain else 150, 2, -60, 'Brossage' if grain else 'Pores')
        layer = node('MixRGB', 70, 390, 'Microrelief')
        layer.inputs[0].default_value = .57
        connect(broad, layer.inputs[1])
        connect(fine, layer.inputs[2])
        value = math('SUBTRACT', math('MULTIPLY', layer.outputs[0], 1.86, 285, 390), .43, 490, 390)
    emission = node('Emission', 705, 390)
    connect(value, emission.inputs[0])
    connect(emission.outputs[0], node('OutputMaterial', 935, 390).inputs[0])
    target = node('TexImage', 700, 95, kind)
    tree.nodes.active = target
    return target


def bake():
    path = Path(bpy.data.filepath)
    assert path.stem == 'bandol-relief'
    folder = path.parents[1] / 'site/bandol/assets/relief'
    window = bpy.context.window
    old = window.scene
    scene = bpy.data.scenes.new('Échantillons')
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 4
    window.scene = scene
    bpy.ops.mesh.primitive_plane_add()
    quad = bpy.context.object
    mesh = quad.data
    try:
        for name, size in [('composite', 768), ('linen', 256), ('mineral', 512)]:
            mat = bpy.data.materials.new(name)
            image = bpy.data.images.new(name, width=size, height=size, alpha=False, is_data=True)
            mesh.materials.append(mat)
            try:
                graph(mat, name).image = image
                result = bpy.ops.object.bake(type='EMIT', margin=0, use_selected_to_active=False)
                assert 'FINISHED' in result
                image.filepath_raw = str(folder / (name + '.jpg'))
                image.file_format = 'JPEG'
                image.save()
            finally:
                mesh.materials.clear()
                bpy.data.materials.remove(mat)
                bpy.data.images.remove(image)
    finally:
        window.scene = old
        bpy.data.objects.remove(quad, do_unlink=True)
        bpy.data.meshes.remove(mesh)
        bpy.data.scenes.remove(scene)


if __name__ == '__main__':
    bake()
