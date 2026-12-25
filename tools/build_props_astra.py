# Builds NOON garden and machinery in src/assets/props-astra.glb
#   Blender -b -P tools/build_props_astra.py
import bpy, bmesh, math, random, os
from mathutils import Vector, Matrix

random.seed(12)
bpy.ops.wm.read_factory_settings(use_empty=True)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'assets', 'props-astra.glb')

# material names are slots; the game assigns the real materials
MATS = {}
def mat(name, col=(.8, .8, .8)):
    if name not in MATS:
        m = bpy.data.materials.new(name); m.diffuse_color = (*col, 1)
        m.use_nodes = True
        b = m.node_tree.nodes.get('Principled BSDF')
        if b: b.inputs['Base Color'].default_value = (*col, 1)
        MATS[name] = m
    return MATS[name]

def finish(ob, name, m, parent=None, smooth=False, bevel=0, segs=1):
    ob.name = name; ob.data.name = name
    ob.data.materials.clear(); ob.data.materials.append(mat(m))
    if bevel:
        b = ob.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = segs; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(35)
        b.harden_normals = False
    if smooth:
        for p in ob.data.polygons: p.use_smooth = True
        w = ob.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True
    if parent: ob.parent = parent
    return ob

def from_bm(bm, name, m, **k):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    return finish(ob, name, m, **k)

def box(name, size, at, m, **k):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts); bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    k.setdefault('bevel', .008)
    return from_bm(bm, name, m, **k)

def lathe(name, prof, m, segs=32, at=(0, 0, 0), scale=(1, 1, 1), **k):
    """profile of (radius, height) from bottom to top"""
    bm = bmesh.new(); rings = []
    for r, z in prof:
        if r < 1e-4: rings.append([bm.verts.new((0, 0, z))])
        else: rings.append([bm.verts.new((r * math.cos(a) , r * math.sin(a), z)) for a in [2 * math.pi * i / segs for i in range(segs)]])
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            f = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            f = list(dict.fromkeys(f))
            if len(f) > 2: bm.faces.new(f)
    if len(rings[0]) > 1: bm.faces.new(rings[0][::-1])
    if len(rings[-1]) > 1: bm.faces.new(rings[-1])
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts); bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bm(bm, name, m, **k)

def empty(name, at=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None); bpy.context.collection.objects.link(e); e.location = at
    if parent: e.parent = parent
    return e

# Blender is Z-up and exports with +Y-up, so -Y here is +Z (forward) in the game.

from math import pi,cos,sin
def block(p,m,size,at,b=.008,name='detail',angle=0,axis='Z'):
    o=box(name,size,(0,0,0),m,parent=p,bevel=b)
    o.data.transform(Matrix.Translation(at) @ Matrix.Rotation(angle,4,axis))
    return o

def drum(p,m,profile,n=24,at=(0,0,0),name='drum',smooth=True):
    return lathe(name,profile,m,n,at,parent=p,smooth=smooth)

def arc(p,m,r,R,z,h,a=0,w=2*pi,n=40):
    bm=bmesh.new()
    full=w==2*pi
    rows=[]
    for i in range(n+int(not full)):
        t=a-w/2+w*i/n
        rows.append([bm.verts.new((u*cos(t),u*sin(t),v)) for u,v in [(r,z),(R,z),(R,z+h),(r,z+h)]])
    for i in range(n):
        l,q=rows[i],rows[(i+1)%len(rows)]
        for j in range(4): bm.faces.new([l[j-1],l[j],q[j],q[j-1]])
    if not full:
        bm.faces.new(rows[0]);bm.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    return from_bm(bm,'arc',m,parent=p,smooth=True)

def radial(p,m,r,t,z,size,b=0):
    block(p,m,size,(r*cos(t),r*sin(t),z),b,angle=t)

stone='stone'; metal='metal'; gold='brass'
signs=(-1,1)
# A concentric clock escapement with two independent illuminated jaws.
T=empty('turnstile')
R=empty('rotor',parent=T)
drum(T,metal,[(.78,0),(.78,.05),(.73,.09),(.51,.09),(.48,.074)],48)
arc(T,'glow',.45,.475,.074,.007)
arc(T,metal,.595,.78,1.62,.105,n=48)
arc(T,'rotor',.58,.765,1.725,.065,n=48)
arc(T,'glow',.597,.657,1.79,.019,n=48)
arc(T,metal,.661,.747,1.79,.015,n=48)
for i in range(24):
    t=i*pi/12
    radial(T,'glow' if i%3==0 else 'stone',.7,t,1.81,(.101 if i%3==0 else .052,.044,.01))
for s in signs:
    t=s*pi/2
    arc(T,metal,.65,.734,.09,1.53,t,1.12,12)
    arc(T,'rotor',.73,.764,.22,1.28,t,.73,10)
    for j in signs:
        radial(T,metal,.714,t+j*.51,.85,(.125,.124,1.54),.018)
        radial(T,'glow',.778,t+j*.51,.85,(.01,.035,1.22))
        radial(R,'rotor',.574,t+j*.76,.855,(.102,.089,1.51),.012)
        radial(R,'glow',.569,t+j*.84,.855,(.062,.018,1.41))
    arc(R,'rotor',.52,.598,.1,1.5,t,1.51,16)
    for z in [.21,.83,1.45]:
        arc(R,'glow',.512,.614,z,.063,t,1.54,16)
    for z in [.1,1.48]:
        arc(T,metal,.723,.78,z,.13,t,1.14,12)
    for j in signs:
        for h in [.26,1.39]:
            radial(T,'rotor',.736,t+j*.51,h,(.1,.161,.117),.012)
    for i in range(-2,3):
        radial(T,metal,.765,t+i*.145,.85,(.03,.045,1.21),.006)

D=empty('door')
block(D,'door',(.98,.15,1.18),(0,0,.60),.012)
S=empty('shutter')
for j in range(6):
    block(S,metal,(.98,.103,.185),(0,0,.11+j*.2),.012)
    block(S,'rotor',(.98,.13,.055),(0,0,.163+j*.2),.007)
for s in signs:
    block(D,metal,(.102,.21,1.17),(s*.439,0,.6),.012)
    block(S,'door',(.074,.13,1.18),(s*.453,0,.61))
    for j in signs:
        block(D,metal,(.068,.042,.82),(j*.183,s*.093,.59),angle=j*.46,axis='Y')
    block(D,'rotor',(.21,.046,.21),(0,s*.094,.24),.012,angle=pi/4,axis='Y')
for side in signs:
    block(D,'rotor',(.59,.032,.064),(0,side*.098,.845))
for z in [.084,1.115]:
    block(D,metal,(.98,.235,.13),(0,0,z),.012)
P=empty('plate')
drum(P,metal,[(.5,0),(.5,.021),(.48,.041),(.417,.041),(.404,.023)],48)
drum(P,'pad',[(.395,0),(.395,.069),(.374,.09)],48,name='p_pad')
for i in range(4):
    arc(P,'rotor',.429,.472,.041,.009,i*pi/2,1.31,10)
    radial(P,'stone',.45,i*pi/2+pi/4,.046,(.066,.054,.01))

C=empty('case')
block(C,'case',(.46,.157,.32),(0,0,.18),.029)
block(C,'dark',(.456,.015,.32),(0,0,.18),.007)
block(C,'dark',(.184,.036,.034),(0,0,.403),.01)
for s in signs:
    block(C,'dark',(.029,.034,.071),(s*.078,0,.371))
    block(C,metal,(.041,.175,.33),(s*.147,0,.18),.008)
    block(C,gold,(.051,.062,.025),(s*.147,0,.343),.005)
    for j in signs:
        block(C,metal,(.061,.169,.054),(s*.197,0,.18+j*.13),.011)
        block(C,gold,(.048,.009,.047),(s*.147,j*.083,.287),.004)
W=empty('weight')
drum(W,gold,[(.195,0),(.225,.026),(.225,.049),(.211,.064),(.211,.192),(.225,.203),(.225,.221),(.198,.241),(.106,.256),(.071,.286),(.071,.331),(.114,.36),(.114,.394),(.088,.427),(.065,.435)],24)
arc(W,metal,.202,.215,.068,.025,n=24)
arc(W,metal,.202,.215,.167,.025,n=24)
for i in range(12): radial(W,gold,.212,i*pi/6,.13,(.018,.048,.077),0)

# Limestone courses, fluted drums and recessed necks
E=empty('plinth')
for w,a,b in [(.8,0,.065),(.7,.065,.114),(.58,.114,.332),(.68,.332,.367),(.76,.367,.46)]:
    block(E,stone,(w,w,b-a),(0,0,(a+b)/2),.014)
for s in signs:
    for j in signs: block(E,stone,(.079,.079,.23),(.27*s,.27*j,.225))
O=empty('column')
drum(O,stone,[(.46,0),(.46,.08),(.426,.125),(.407,.125),(.407,.176),(.363,.21),(.34,1.249),(.38,1.27),(.38,1.31),(.456,1.386),(.46,1.485),(.45,1.5)],32)
for i in range(12):
    t=pi*i/6
    radial(O,stone,.35,t,.727,(.082,.113,1.04),.019)
B=empty('bench')
block(B,stone,(1.1,.34,.078),(0,0,.286),.018)
block(B,stone,(1,.286,.046),(0,0,.233))
for s in signs:
    for w,d,z,h in [(.18,.32,.022,.044),(.107,.217,.122,.16),(.17,.28,.198,.047)]:
        block(B,stone,(w,d,h),(.376*s,0,z),.01)
X=empty('gate')
for s in signs:
    for w,d,z,h in [(.19,.187,.081,.162),(.136,.117,.834,1.368),(.19,.174,1.544,.105)]:
        block(X,stone,(w,d,h),(0,s*.5,z))
    block(X,'glow',(.148,.033,1.3),(0,s*.448,.84))
    block(X,stone,(.155,.095,.339),(0,s*.38,1.488),.008,angle=s*.8,axis='X')
block(X,stone,(.2,1.24,.115),(0,0,1.7025),.016)
block(X,'glow',(.22,1.022,.059),(0,0,1.615))
G=empty('gnomon')
for w,h,z in [(2.3,.24,.12),(2.04,.17,.325),(1.72,.23,.52)]:
    block(G,stone,(w,w,h),(0,0,z),.036)
def taper(z,Z,r,R,m):
    o=block(G,m,(2*r,2*r,Z-z),(0,0,(z+Z)/2),.021)
    for v in o.data.vertices:
        if v.co.z>(z+Z)/2: v.co.x*=R/r; v.co.y*=R/r
taper(.635,11,.75,.39,stone)
taper(11,11.89,.4,.003,gold)
# A recessed-looking gold meridian line on each face.
for j in range(4):
    t=j*pi/2
    o=block(G,gold,(.023,.085,9.95),(.57*cos(t),.57*sin(t),5.81),0,angle=t)
    for v in o.data.vertices:
        d=(5.81-v.co.z)*.36/10.365
        v.co.x+=d*cos(t);v.co.y+=d*sin(t)
for z,w,h in [(.72,1.56,.071),(10.85,.85,.059)]:
    block(G,gold,(w,w,h),(0,0,z))
Y=empty('cypress')
drum(Y,'dark',[(.053,0),(.038,.57)],8)
for i in range(9):
    t=i*2.4; z=.22+i*.147; r=.155-.007*i
    o=drum(Y,'leaf',[(.029,0),(r*.86,.168),(r,.367),(r*.66,.655),(.009,.804)],9,(.098*cos(t),.098*sin(t),z),smooth=False)
    for v in o.data.vertices:
        q=(v.co.z-z)/.804
        v.co.x-=q*.09*cos(t);v.co.y-=q*.09*sin(t)
# Fill the crown and taper the windward side.
for axis,extent in [(0,.25),(1,.243732)]:
    vertices=[v for ob in Y.children for v in ob.data.vertices]
    lo=min(v.co[axis] for v in vertices); hi=max(v.co[axis] for v in vertices)
    for v in vertices:
        v.co[axis]*=extent/(hi if v.co[axis]>0 else -lo)
F=empty('glasswall')
block(F,metal,(1,.15,.096),(0,0,.048))
block(F,metal,(1,.089,.045),(0,0,.8375))
block(F,'glass',(1,.023,.719),(0,0,.4555),0)
J=empty('bridge_frame')
U=empty('bridge_pane')
block(U,'bridge',(.97,.97,.07),(0,0,-.04),.009)
for s in signs:
    block(F,metal,(.035,.069,.724),(s*.4825,0,.456),.003)
    for w,z,h in [(.063,.008,.036),(.031,-.066,.112),(.071,-.127,.027)]:
        block(J,metal,(1,w,h),(0,s*.48,z),.004)
    for j in signs:
        block(J,metal,(.096,.092,.158),(j*.45,s*.48,-.049))
        block(J,metal,(.18,.032,.039),(j*.35,s*.48,-.059),.004,angle=j*.66,axis='Y')
Q=empty('charge')
block(Q,metal,(.048,.32,.219),(.024,0,0))
for s in signs:
    block(Q,'door',(.07,.298,.087),(.061,0,s*.05),.018)
    block(Q,metal,(.081,.039,.2),(.059,s*.103,0))
block(Q,'lens',(.015,.078,.055),(.101,0,.02),.007,'blink')
V=empty('bird')
mat('x_bird',(.036,.012,.048))
def hull(parent,points):
    bm=bmesh.new()
    for p in points: bm.verts.new(p)
    bmesh.ops.convex_hull(bm,input=list(bm.verts))
    from_bm(bm,'feathers','x_bird',parent=parent)
hull(V,[(0,-.25,0),(.056,-.08,0),(-.056,-.08,0),(0,-.091,.058),(0,-.04,-.057),(0,.21,0)])
for s,n in zip(signs,['R','L']):
    hull(V,[(0,.04,0),(s*.105,.32,.017),(0,.186,.018),(s*.042,.125,-.023)])
    wing=empty('wing'+n,(s*.043,-.067,0),V)
    elbow=[(s*.195,-.083,.076),(s*.191,.051,.056),(s*.19,-.009,.095)]
    hull(wing,[(0,-.031,0),(0,.139,0),(0,.019,.022),*elbow])
    hull(wing,[*elbow,(s*.457,.096,-.052),(s*.306,-.065,.038)])
def shatter(n):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(1, 1, 1.25), verts=bm.verts); bmesh.ops.translate(bm, vec=(0, 0, .625), verts=bm.verts)
    parts = [bm]
    while len(parts) < n:
        parts.sort(key=lambda b: -b.calc_volume()); b = parts.pop(0)
        c = sum((v.co for v in b.verts), Vector()) / len(b.verts)
        nrm = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized()
        for side in (1, -1):
            q = b.copy(); g = list(q.verts) + list(q.edges) + list(q.faces)
            r = bmesh.ops.bisect_plane(q, geom=g, plane_co=c, plane_no=nrm * side, clear_outer=True)
            bmesh.ops.holes_fill(q, edges=[e for e in q.edges if e.is_boundary], sides=0)
            bmesh.ops.recalc_face_normals(q, faces=q.faces); parts.append(q)
        b.free()
    return parts
K = empty('rubble')
for i, b in enumerate(shatter(16)):
    assert all(e.is_manifold for e in b.edges)
    # Integrate the signed tetrahedra about the origin for the mass centre.
    c=Vector()
    for tri in b.calc_loop_triangles():
        u,v,w=[loop.vert.co for loop in tri]
        c+=(u+v+w)*(u.dot(v.cross(w))/24)
    c/=b.calc_volume(signed=True)
    bmesh.ops.translate(b, vec=-c, verts=b.verts)
    o = from_bm(b, 'k%02d' % i, 'wall', parent=K, smooth=False); o.location = c

# Bake bevels before batching static pieces by material and pivot.
groups={}
for ob in list(bpy.context.scene.objects):
    if ob.type!='MESH' or ob.parent==K or ob.name in ('blink','p_pad'): continue
    groups.setdefault((ob.parent,ob.data.materials[0]),[]).append(ob)
bpy.context.view_layer.update()
deps=bpy.context.evaluated_depsgraph_get()
for (parent,m),parts in groups.items():
    bm=bmesh.new()
    for ob in parts:
        bm.from_mesh(ob.evaluated_get(deps).data)
    for ob in parts: bpy.data.objects.remove(ob,do_unlink=True)
    from_bm(bm,parent.name+'_'+m.name,m.name,parent=parent)
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',export_apply=True,export_yup=True,export_animations=False)
