"""Refresh the floor light and the sky field after a change to js/project.js.

  Blender -b bandol-relief.blend -P bandol-rebake.py -- geometry.bin

geometry.bin holds float32 triangles in club-local Three metres (x, y, z), nine
values each: every opaque mesh of the "Projet · TC Bandol" group, relative to
its origin, in an exterior view so the roofs are in place. The .blend itself is
not saved. Outputs go to ../site/bandol/assets/relief next to the .blend.
"""
import runpy
import sys
from pathlib import Path

import bpy
import numpy as np

here = Path(__file__).parent
points = np.fromfile(sys.argv[sys.argv.index('--') + 1], '<f4').reshape(-1, 3)
points = np.stack([points[:, 0], -points[:, 2], points[:, 1]], 1)
scene = bpy.data.scenes['Bandol']
for ob in scene.objects:
    if ob.name.startswith(('Toitures', 'Étage', 'Mobilier', 'Rez-de-chaussée', 'Parvis')):
        ob['opaque'] = False
mesh = bpy.data.meshes.new('Projet')
count = len(points)
mesh.vertices.add(count)
mesh.vertices.foreach_set('co', points.ravel())
mesh.loops.add(count)
mesh.loops.foreach_set('vertex_index', np.arange(count, dtype='i4'))
mesh.polygons.add(count // 3)
mesh.polygons.foreach_set('loop_start', np.arange(0, count, 3, dtype='i4'))
mesh.update(calc_edges=True)
paint = bpy.data.materials.new('Clay')
paint.use_nodes = True
paint.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.56, .5, .43, 1)
mesh.materials.append(paint)
project = bpy.data.objects.new('Projet', mesh)
project['opaque'] = True
scene.collection.objects.link(project)
bpy.context.view_layer.update()
print('triangles', count // 3, 'opaque', [o.name for o in scene.objects if o.get('opaque')])
runpy.run_path(str(here / 'bandol-light.py'))['bake']()
print('floor light done', flush=True)
runpy.run_path(str(here / 'bandol-bake.py'))['export_sky']()
print('sky done', flush=True)
