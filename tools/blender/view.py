import bpy, math
from mathutils import Vector
def setup(res=(700, 900), samples=12):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = samples; s.cycles.use_denoising = False; s.render.resolution_x, s.render.resolution_y = res
    s.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .62, .72, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .7
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = 3.2; l.angle = .1; o = bpy.data.objects.new('sun', l); s.collection.objects.link(o); o.rotation_euler = (math.radians(50), math.radians(-15), math.radians(35))
    c = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', c); s.collection.objects.link(co); s.camera = co; return co
def shot(cam, path, loc, at, lens=60):
    cam.location = loc; cam.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens; bpy.context.scene.render.filepath = path; bpy.ops.render.render(write_still=True)
