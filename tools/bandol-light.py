"""Run in Blender 5 with bandol-relief.blend open. Bake in a temporary scene.
Each atlas pixel spans 31.25 mm. X is east and Y is north in the Blender file.
Never bake into the survey textures or the original materials.
"""
import bpy
from pathlib import Path


def bake():
    path = Path(bpy.data.filepath)
    assert path.stem == "bandol-relief"
    folder = path.parents[1] / 'site/bandol/assets/relief'
    window = bpy.context.window
    source = window.scene
    work = bpy.data.scenes.new('Daylight study')
    work.render.engine = 'CYCLES'
    work.cycles.samples = 96
    work.cycles.device = 'CPU'
    work.cycles.max_bounces = 5
    work.cycles.diffuse_bounces = 4
    work.cycles.sample_clamp_indirect = 3
    work.world = source.world.copy()
    sky = work.world.node_tree.nodes.get('Background')
    sky.inputs[0].default_value = (.54, .682, .9, 1)
    sky.inputs[1].default_value = .39
    work.render.image_settings.quality = 95
    # Clear panes should pass daylight, including the sun. This also avoids
    # caustic noise at the narrow joints between the sliding doors.
    for ob in source.objects:
        if ob.type == 'MESH' and ob.get('opaque'):
            work.collection.objects.link(ob)
    # Half power leaves space for sunlit highlights in the 8-bit atlas.
    # The area lights stand in for diffuse ceiling fittings in enclosed rooms.
    lights = []
    def light(kind, power, loc):
        data = bpy.data.lights.new('Daylight', kind)
        data.energy = power
        data.color = (1, .917, .816)
        lamp = bpy.data.objects.new('Daylight', data)
        lamp.location = loc
        work.collection.objects.link(lamp)
        lights.append(lamp)
        return lamp

    sun = light('SUN', 1.55, (0, 0, 12))
    from mathutils import Vector
    sun.rotation_euler = Vector((-90, 115, -150)).to_track_quat('-Z', 'Y').to_euler()
    sun.data.angle = .042
    for floor, centres in enumerate([
        [(1.6,11.4), (3.7,11.4), (2.2,8.7), (6.5,9.7), (6.5,11.6), (8.8,10.6), (12.2,10.2), (14,10.6), (6.3,7.3), (9,7),
         (11.8,1.6), (14.5,1.6), (11.8,5.2), (14,5.2), (12.8,8)],
        [(9.4,10.7), (13.7,10.7), (12,7.3), (12,4.3), (14,1.45), (14.8,6)]
    ]):
        for u, v in centres:
            lamp = light('AREA', 8.5, (v - 6.83, u - 8, 2.79 + floor*3.1))
            lamp.data.size = 1.28
    window.scene = work
    mat = bpy.data.materials.new('Diffuse receiver')
    mat.use_nodes = True
    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (.52, .45, .37, 1)
    target = mat.node_tree.nodes.new('ShaderNodeTexImage')
    mat.node_tree.nodes.active = target
    try:
        for name, x, y, w, h, z in [
                ('parvis', -8, -10, 20, 32, .282),
                ('etage', -8, -10, 16, 16, 3.382)]:
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata([(x + u*w, y + v*h, z) for u, v in [(0,0),(1,0),(1,1),(0,1)]], [], [(0,1,2,3)])
            uv = mesh.uv_layers.new()
            uv.data.foreach_set('uv', [0.,0.,1.,0.,1.,1.,0.,1.])
            surface = bpy.data.objects.new(name, mesh)
            work.collection.objects.link(surface)
            mesh.materials.append(mat)
            image = bpy.data.images.new(name, width=w*32, height=h*32, alpha=False, float_buffer=True)
            target.image = image
            bpy.context.view_layer.objects.active = surface
            surface.select_set(True)
            try:
                result = bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT','INDIRECT'},
                                             margin=0, use_selected_to_active=False)
                assert 'FINISHED' in result
                image.filepath_raw = str(folder / (name + '.jpg'))
                image.file_format = 'JPEG'
                image.save()
            finally:
                bpy.data.objects.remove(surface, do_unlink=True)
                bpy.data.meshes.remove(mesh)
                bpy.data.images.remove(image)
    finally:
        window.scene = source
        for lamp in lights:
            data = lamp.data
            bpy.data.objects.remove(lamp, do_unlink=True)
            bpy.data.lights.remove(data)
        world = work.world
        bpy.data.scenes.remove(work)
        bpy.data.worlds.remove(world)
        bpy.data.materials.remove(mat)


if __name__ == '__main__':
    bake()
