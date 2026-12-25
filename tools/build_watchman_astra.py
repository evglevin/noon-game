"""NOON watchman. Joint coordinates use the courier’s units, uniformly scaled by 1.10."""
import bpy, math, os
from math import sin, cos, pi
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
def v(p): return Vector(p)*.0011
def obj(name,parent,at=(0,0,0),mesh=None):
    ob=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(ob)
    ob.parent=parent
    ob.location=v(at)
    return ob
materials={}
for name,color in dict(sentry="f4efe6",lens="ff2f55",dark="241a2b",brass="c98a1e",trouser="3a2f45",x_steel="655363").items():
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=tuple((c/255)**2.2 for c in bytes.fromhex(color))+(1,)
    mat.roughness=.68
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=mat.diffuse_color
    shader.inputs['Roughness'].default_value=mat.roughness
    materials[name]=mat

# Closed horizontal sections ordered bottom to top. Front is theta zero.
def loft(parent,name,m,rows,n=14,warp=None,power=1):
    verts=[]; faces=[]
    def curve(t): return math.copysign(abs(t)**power,t)
    for i,row in enumerate(rows):
        z,w,d,x,y=(list(row)+[0,0])[:5]
        for j in range(n):
            t=2*pi*j/n
            p=(x+w*curve(sin(t)), y-d*curve(cos(t)),z)
            verts.append(v(warp(i,t,*p) if warp else p))
            a=i*n+j; b=i*n+(j+1)%n
            if i: faces.append((a-n,b-n,b,a))
    faces.extend([tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))])
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.materials.append(materials[m])
    for f in mesh.polygons: f.use_smooth=len(f.vertices)==4
    return obj(name,parent,mesh=mesh)
def oval(p,name,m,at,r,n=10,k=6,rot=(0,0,0)):
    a,b,c=r
    angles=[(i/k-.5)*3.02 for i in range(k+1)]
    o=loft(p,name,m,[(c*sin(t),a*cos(t),b*cos(t)) for t in angles],n)
    o.location=v(at); o.rotation_euler=rot
    return o
def cord(p,name,m,points,r,n=8):
    for a,b in zip(points,points[1:]):
        delta=Vector(b)-Vector(a)
        o=loft(p,name,m,[(0,r,r),(delta.length,r,r)],n)
        o.location=v(a); o.rotation_euler=delta.to_track_quat('Z','Y').to_euler()
A=obj("sentry",None)
B=obj('body',A,(0,0,560))
H=obj('head',B,(0,-7,466))
# Double breasted tunic with a high collar and sweeping split tails
def hem(i,t,x,y,z):
    return x,y,z+max(0,cos(t))**2*133*[1,1,.65,0,0,0,0,0,0,0][i]
loft(B,'greatcoat','sentry',[(-222,210,212,0,22),(-209,212,214,0,22),(-144,194,172,0,12),(0,151,115),(65,143,108),(170,164,116),(300,207,132),(366,218,111),(390,180,99),(422,94,80)],24,hem,.83)
loft(B,'belt','dark',[(13,155,118),(60,151,115)],24,power=.83)
loft(B,'buckle','brass',[(17,35,10,0,-118),(56,35,10,0,-118)],12,power=.3)
loft(B,'gorget','dark',[(383,110,96),(426,126,108),(470,116,106)],20)
loft(B,'braid','brass',[(440,125,110),(452,123,110)],20)
loft(H,'helm','dark',[(-19,59,65),(14,87,97),(68,116,122),(151,119,124),(194,94,102)],24,power=.8)
loft(H,'band','brass',[(141,122,128),(158,125,130)],24)
def tilt(i,t,x,y,z): return x,y,z-y*.17
loft(H,'crown','sentry',[(164,117,127),(192,151,158),(224,157,164),(243,146,153),(249,113,124)],24,tilt)
loft(H,'peak','dark',[(136,114,66,0,-84),(148,125,80,0,-74),(155,117,70,0,-80)],24,lambda i,t,x,y,z:(x,y,z+y*.095))
# One wide glowing eye, wrapped around the front of the helm; behind the ears the band sinks out of sight
def front(i,t,x,y,z):
    k=1 if cos(t)>.3 else .8
    return x*k,y*k,z
loft(H,'rim','brass',[(40,113,124),(44,124,136),(118,128,138),(122,117,126)],40,front,.9)
loft(H,'optic','lens',[(54,120,132),(58,129,144),(82,132,149),(104,131,144),(108,122,132)],40,lambda i,t,x,y,z:front(i,t,x,y,z) if cos(t)>.42 else (x*.8,y*.8,z),.9)
for s in (-1,1):
    oval(H,'earpiece','brass',(s*114,14,84),(14,34,34))
    cord(B,'piping','brass',[(s*82,-98,376),(s*58,-129,302),(s*39,-117,170),(s*37,-109,65)],5)
    for z,y in [(114,-113),(194,-120),(277,-132)]:
        oval(B,'stud','dark',(s*47,y,z),(11,7,11),8,4)
    cord(B,'collar braid','brass',[(0,135,253),(s*26,134,277),(0,136,301)],5)
    cord(B,'cape seam','trouser',[(0,131,288),(s*94,114,330),(s*167,77,373)],6)
for suffix,s in [('L',1),('R',-1)]:
    arm=obj('arm'+suffix,B,(s*201,0,360))
    fore=obj('fore'+suffix,arm,(0,0,-240))
    leg=obj('leg'+suffix,A,(s*82,0,500))
    shin=obj('shin'+suffix,leg,(0,0,-240))
    loft(arm,'sleeve','sentry',[(-285,19,21),(-267,46,46),(-240,53,55),(-189,55,59),(-86,65,68,-5*s),(-22,73,76,-14*s),(6,70,72,-19*s),(27,61,60,-26*s),(43,46,41,-37*s),(51,25,24,-51*s)])
    loft(arm,'epaulette','dark',[(0,82,82,-12*s),(36,85,87,-15*s),(58,72,76,-24*s)],16,power=.6)
    loft(arm,'fringe','brass',[(-10,85,86,-12*s),(8,86,87,-12*s)],16,power=.6)
    loft(fore,'rank','brass',[(-172,47,50),(-155,49,52)])
    loft(fore,'gauntlet','sentry',[(-205,39,40),(-181,43,44),(-83,54,57),(-44,55,57),(0,53,55),(30,41,42),(45,19,19)])
    loft(fore,'cuff','dark',[(-208,39,41),(-183,44,46)])
    oval(fore,'glove','dark',(0,-3,-238),(36,41,54))
    oval(fore,'thumb','dark',(-s*26,-31,-231),(16,19,32),8,5,(.43,0,0))
    loft(leg,'breeches','trouser',[(-289,23,24),(-269,49,49),(-234,59,62),(-173,64,70),(-69,75,88),(5,78,90),(59,62,66)])
    loft(shin,'calf','trouser',[(-183,43,47),(-100,55,61,0,6),(-39,56,59),(1,58,61),(34,44,46),(49,20,23)])
    loft(shin,'boot','dark',[(-242,55,106,0,-38),(-221,55,105,0,-38),(-201,51,94,0,-30),(-175,45,55),(-120,51,56),(-115,49,54)],16,power=.72)
    loft(shin,'sole','x_steel',[(-260,54,104,0,-38),(-255,57,108,0,-38),(-239,57,108,0,-38)],16,power=.72)
    loft(shin,'bootTrim','brass',[(-140,53,61,0,2),(-128,54,63,0,2)],16,power=.72)
# The runtime assigns a single material slot to each mesh.
groups={}
bpy.context.view_layer.update()
for ob in bpy.context.scene.objects:
    if ob.type=='MESH':
        ob.data.transform(ob.matrix_basis)
        ob.location=(0,0,0)
        ob.rotation_euler=(0,0,0)
        groups.setdefault((ob.parent,ob.data.materials[0]),[]).append(ob)
bpy.context.view_layer.update()
for parts in groups.values():
    if len(parts)<2: continue
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts: part.select_set(True)
    bpy.context.view_layer.objects.active=parts[0]
    bpy.ops.object.join()
out=os.path.abspath(os.path.join(os.path.dirname(__file__),'../src/assets/watchman-astra.glb'))
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_apply=True,export_yup=True,export_animations=False)
print(sum(len(f.vertices)-2 for mesh in bpy.data.meshes if mesh.users for f in mesh.polygons),os.path.getsize(out))
