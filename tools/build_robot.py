"""NOON's patrol robot. Metres, z up, facing -y.
   Blender -b --factory-startup -P tools/build_robot.py
Nodes the game moves: sentry > hull (leans when it speeds up or brakes), sentry > wheel_* (roll around x)."""
import bpy, bmesh, math, os
from mathutils import Matrix, Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
K = 1.15      # everything below is this much bigger in the game
mats = {}
for name, color in dict(sentry='f4efe6', lens='ff2f55', dark='241a2b', brass='c98a1e', x_steel='655363').items():
    m = mats[name] = bpy.data.materials.new(name); m.use_nodes = True
    c = tuple((v / 255) ** 2.2 for v in bytes.fromhex(color)) + (1,); s = m.node_tree.nodes['Principled BSDF']
    s.inputs['Base Color'].default_value = c; s.inputs['Roughness'].default_value = .6

def node(name, parent=None, at=(0, 0, 0)):
    o = bpy.data.objects.new(name, None); bpy.context.collection.objects.link(o); o.parent = parent; o.location = Vector(at) * K; return o
def mesh(parent, name, mat, bm, at=(0, 0, 0), turn=None, bevel=0, smooth=False):
    if bevel: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle(0) > .7], offset=bevel, segments=2, affect='EDGES', profile=.6)
    if turn: bm.transform(turn)
    bm.transform(Matrix.Scale(K, 4) @ Matrix.Translation(at)); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mats[mat])
    if smooth:
        for f in me.polygons: f.use_smooth = len(f.vertices) == 4
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.parent = parent; return o
def block(parent, name, mat, size, at, top=(1, 1), shift=0, bevel=.012, turn=None):
    """A box whose upper side is scaled by `top` and moved back by `shift`."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for q in bm.verts:
        up = q.co.z > 0; q.co = Vector((q.co.x * size[0] * (top[0] if up else 1), q.co.y * size[1] * (top[1] if up else 1) + (shift if up else 0), q.co.z * size[2]))
    return mesh(parent, name, mat, bm, at, turn, bevel)
def rod(parent, name, mat, r, long, at, axis='z', r2=None, n=20, bevel=0):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=long)
    turn = {'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'y': Matrix.Rotation(math.pi / 2, 4, 'X'), 'z': None}[axis]
    return mesh(parent, name, mat, bm, at, turn, bevel, True)

R, TRACK, BASE = .165, .27, .235      # wheel radius, and half the distances between the wheels
root = node('sentry'); hull = node('hull', root)
# undercarriage
block(hull, 'pan', 'dark', (.36, .72, .13), (0, 0, .2), bevel=.02)
for y in (-BASE, BASE): rod(hull, 'axle', 'x_steel', .03, .46, (0, y, R), 'x', n=10)
block(hull, 'bumper', 'x_steel', (.44, .05, .07), (0, -.385, .19), bevel=.015)
for x in (-.16, 0, .16): block(hull, 'pad', 'dark', (.06, .03, .085), (x, -.412, .19), bevel=.008)
# body: high at the back, sloping down to the front, so that even from above you can tell which way it faces
block(hull, 'shell', 'brass', (.4, .66, .25), (0, 0, .385), (.82, .7), .05, .03)
block(hull, 'belt', 'dark', (.408, .668, .03), (0, 0, .285), bevel=.006)
block(hull, 'pack', 'dark', (.27, .13, .22), (0, .31, .43), (.9, .8), -.01, .018)
for z in (.38, .43, .48): block(hull, 'vent', 'x_steel', (.19, .02, .018), (0, .372, z), bevel=.004)
for s in (-1, 1):
    rod(hull, 'lamp', 'dark', .037, .05, (s * .125, -.318, .345), 'y', n=14); rod(hull, 'bulb', 'lens', .026, .012, (s * .125, -.345, .345), 'y', n=12)
    block(hull, 'mudguard', 'brass', (.13, .74, .03), (s * TRACK, 0, R * 2 + .035), (1, .9), 0, .012)
# neck and head
rod(hull, 'collar', 'dark', .1, .05, (0, .03, .53), r2=.085); rod(hull, 'neck', 'x_steel', .05, .16, (0, .03, .6), n=14)
block(hull, 'skull', 'sentry', (.36, .27, .2), (0, .02, .77), (.88, .8), .02, .035)
block(hull, 'mask', 'dark', (.32, .05, .13), (0, -.115, .765), bevel=.02)
block(hull, 'eye', 'lens', (.25, .03, .05), (0, -.137, .77), bevel=.012)
block(hull, 'brow', 'dark', (.37, .13, .025), (0, -.12, .872), (.85, 1), .01, .01)
for s in (-1, 1): rod(hull, 'ear', 'dark', .055, .04, (s * .185, .03, .765), 'x', n=16)
rod(hull, 'mast', 'x_steel', .009, .24, (.1, .11, .98), n=6); rod(hull, 'tip', 'lens', .024, .04, (.1, .11, 1.11), n=10)
# wheels: lugs and spokes, so that you see them turn, and which way
for n, x, y in (('FL', TRACK, -BASE), ('FR', -TRACK, -BASE), ('BL', TRACK, BASE), ('BR', -TRACK, BASE)):
    w = node('wheel_' + n, root, (x, y, R)); s = 1 if x > 0 else -1
    rod(w, 'tyre', 'dark', R - .014, .11, (0, 0, 0), 'x', n=24, bevel=.014)
    for i in range(12):
        a = i * math.pi / 6; block(w, 'lug', 'dark', (.118, .034, .03), (0, 0, 0), bevel=0, turn=Matrix.Rotation(a, 4, 'X') @ Matrix.Translation((0, 0, R - .015)))
    rod(w, 'rim', 'x_steel', .104, .012, (s * .055, 0, 0), 'x', n=20)
    for i in range(3): block(w, 'spoke', 'sentry', (.014, .034, .1), (0, 0, 0), bevel=0, turn=Matrix.Rotation(i * math.pi * 2 / 3, 4, 'X') @ Matrix.Translation((s * .062, 0, .048)))
    rod(w, 'cap', 'brass', .032, .03, (s * .067, 0, 0), 'x', n=12)

out = os.path.abspath(os.path.join(os.path.dirname(__file__), '../src/assets/robot.glb'))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True, export_animations=False, export_texcoords=False)
print('triangles', sum(len(f.vertices) - 2 for m in bpy.data.meshes if m.users for f in m.polygons), 'bytes', os.path.getsize(out))
