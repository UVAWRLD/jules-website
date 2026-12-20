"""Run in bandol-relief.blend with Blender 5.x. Exports three assets for the WebGL visit.

Local Blender (X, Y, Z) corresponds to Three (east, -south, elevation).
The ground modifier supplies offsets from survey grade. A ray field stores
visibility of the upper hemisphere, not direct sunlight or a second sun.
"""
from pathlib import Path
from math import cos, sin, sqrt
import gzip
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

scene = bpy.context.scene
directory = Path(bpy.data.filepath).parent.parent / 'site/bandol/assets/relief'


def export_ground(land):
    evaluated = land.evaluated_get(bpy.context.evaluated_depsgraph_get())
    coords = np.empty((121 * 121, 3), 'f')
    evaluated.data.vertices.foreach_get('co', coords.ravel())
    np.rint(coords[:, 2] * 1000).astype('<i2').tofile(directory / 'banks.bin')

    # Bake only the new substrate. The viewer blends this with the live
    # orthophoto, so the road and tree register stay editable in one place.
    tree = land.active_material.node_tree
    soil = next(n for n in tree.nodes if n.label == 'Lumière du sol')
    output = next(n for n in tree.nodes if n.type == 'OUTPUT_MATERIAL')
    surface = output.inputs['Surface']
    previous = surface.links[0].from_socket
    emission = tree.nodes.new('ShaderNodeEmission')
    image = bpy.data.images.new('Sol', width=1024, height=1024, alpha=False)
    target = tree.nodes.new('ShaderNodeTexImage')
    target.image = image
    tree.nodes.active = target
    tree.links.new(soil.outputs[0], emission.inputs[0])
    tree.links.new(emission.outputs[0], surface)
    samples = scene.cycles.samples
    selected = bpy.context.selected_objects[:]
    active = bpy.context.view_layer.objects.active
    try:
        scene.cycles.samples = 1
        for ob in selected:
            ob.select_set(False)
        land.select_set(True)
        bpy.context.view_layer.objects.active = land
        bpy.ops.object.bake(type='EMIT', margin=1, use_selected_to_active=False, uv_layer='Site')
        image.filepath_raw = str(directory / 'soil.jpg')
        image.file_format = 'JPEG'
        image.save()
    finally:
        scene.cycles.samples = samples
        land.select_set(False)
        for ob in selected:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = active
        tree.nodes.remove(emission)
        tree.nodes.remove(target)
        tree.links.new(previous, surface)
        bpy.data.images.remove(image)


def export_sky():
    # 25 cm probes. Skip glazing, the survey itself and very distant props.
    verts, faces = [], []
    for obj in scene.objects:
        if obj.type != 'MESH' or not obj.get('opaque'):
            continue
        base = len(verts)
        verts.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
        faces.extend(tuple(base + j for j in f.vertices) for f in obj.data.polygons)
    tree = BVHTree.FromPolygons(verts, faces, all_triangles=True)
    rays = []
    for k in range(32):
        up = (k + .5) / 32
        r = sqrt(1 - up * up)
        rays.append((r * cos(k * 2.399963), r * sin(k * 2.399963), up))
    field = np.ones((160, 36, 96), dtype='f')
    for j, layer in enumerate(field):
        for i, row in enumerate(layer):
            for k in range(len(row)):
                p = ((k + .5) * .25 - 10, 13 - (j + .5) * .25, (i + .5) * .25)
                if tree.find_nearest(p, 4.5)[0] is None:
                    continue
                light = 0
                for ray in rays:
                    d = tree.ray_cast(p, ray, 5.5)[3]
                    light += 1 if d is None else d / (d + 4)
                row[k] = light / len(rays)
    # Linear interpolation in the shader, lightly filtered to avoid lattice marks.
    for axis in range(3):
        field = .6 * field + .2 * (np.roll(field, 1, axis) + np.roll(field, -1, axis))
    raw = (field * 255).round().astype('uint8').tobytes()
    (directory / 'sky.gz').write_bytes(gzip.compress(raw, compresslevel=8, mtime=0))


if __name__ == '__main__':
    assert scene.name == 'Bandol' and directory.is_dir()
    export_ground(next(o for o in scene.objects if o.name.startswith('Domaine')))
    export_sky()
