"""NOON courier. Local dimensions in thousandths of a world unit."""
import bpy, math, os
from math import sin, cos, pi
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
def v(p): return Vector(p)*.001
def obj(name,parent,at=(0,0,0),mesh=None):
    ob=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(ob)
    ob.parent=parent
    ob.location=v(at)
    return ob
materials={}
for name,color in dict(suit='e8301c',skin='d99b72',dark='241a2b',trouser='3a2f45',brass='c98a1e',visor='00b4cd',x_hair='35202a',x_lip='863f36',x_ivory='ffebc9',x_steel='655363',x_lens='143247').items():
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=tuple((c/255)**2.2 for c in bytes.fromhex(color))+(1,)
    mat.roughness=.32 if name=='x_lens' else .68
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
A=obj('agent',None)
B=obj('body',A,(0,0,560))
H=obj('head',B,(0,-7,466))
M=obj('mask',H)
loft(B,'field jacket','suit',[(-75,164,119),(-69,169,121),(-52,166,118),(18,140,96),(55,138,96),(106,146,101),(233,178,119),(303,189,115),(353,193,101),(391,169,86),(420,87,68)],24,power=.85)
loft(B,'belt','dark',[(10,146,101),(13,149,104),(48,146,103),(51,143,100)],24,power=.85)
loft(B,'clasp','brass',[(14,33,8,0,-103),(46,33,8,0,-103)],12,power=.35)
loft(B,'neck','skin',[(385,62,54),(512,56,52)])
loft(B,'storm collar','dark',[(382,90,81),(409,108,90),(465,116,97),(469,110,93),(463,81,69)],20,lambda i,t,x,y,z:(x,y,z-max(0,cos(t))**4*42))
loft(B,'collar facing','suit',[(383,99,85),(412,114,97),(452,118,100),(455,116,98)],20,lambda i,t,x,y,z:(x,y,z-max(0,cos(t))**4*44))
cord(B,'zip','dark',[(0,-99,49),(0,-104,106),(0,-122,233),(0,-118,303),(0,-103,353),(0,-89,410)],3)
cord(B,'pull','brass',[(0,-96,390),(0,-105,355)],6)
for s in [-1,1]:
    cord(B,'pocket','dark',[(s*75,-95,116),(s*123,-80,188)],5)
    cord(B,'yoke','dark',[(0,117,284),(s*64,110,300),(s*102,101,311),(s*140,82,328),(s*161,66,338)],5)
    cord(B,'insignia','x_ivory',[(0,119,259),(s*23,119,235),(0,118,211)],4)
    cord(B,'welt','x_ivory',[(s*48,-118,295),(s*110,-102,303)],4)
# Tapered jaw, forward chin, broad temples
loft(H,'face','skin',[(0,26,32,0,-43),(10,48,54,0,-31),(34,73,78,0,-15),(78,92,96,0,-3),(110,95,99),(145,96,102),(185,88,93),(212,58,65),(224,20,26)],24,power=.88)
loft(H,'nose','skin',[(62,10,8,0,-96),(69,16,14,0,-101),(78,12,16,0,-102),(111,6,6,0,-97)],10)
oval(H,'mouth','x_lip',(0,-95,43),(23,3,3))
# Hairline sweeps from the nape up to an off-centre part.
def hair(i,t,x,y,z):
    sweep=sin(t+.3)*max(0,cos(t))**2
    line=64*cos(t)+8*sin(2*t)+13*sin(t)**2
    crest=max(0,cos(t-.42))**8
    fullness=[3,8,14,15,12,6,2,0][i]*crest
    return x+fullness*.4,y-fullness,z+[1,.94,.78,.51,.26,.12,0,0][i]*line-[31,33,30,20,7,0,0,0][i]*sweep
loft(H,'crop','x_hair',[(84,99,108,0,4),(96,103,112,0,4),(128,107,117,0,3),(167,111,124,3,-2),(209,104,121,7,-6),(242,87,97,13,-12),(262,55,64,16,-19),(269,21,28,21,-21)],32,hair)
for s in [-1,1]:
    oval(H,'ear','skin',(s*94,1,79),(18,15,29))
    oval(H,'temple','x_hair',(s*94,-23,126),(9,17,38))
    oval(H,'eye','dark',(s*39,-94,95),(9,5,13),10,6,(0,0,s*.29))
    oval(H,'catchlight','x_ivory',(s*39-2,-99,99),(2.3,1.5,2.3),8,4)
    oval(H,'brow','x_hair',(s*40,-95,119),(27,5,6),10,5,(0,-s*.15,s*.32))
# Wraparound smoked glass with a luminous horizon
def lens(i,t,x,y,z): return x,y,z+12*sin(t)**2
loft(M,'gasket','dark',[(61,99,109),(68,106,119),(129,109,119),(136,102,111)],24,lens,.82)
loft(M,'glass','x_lens',[(69,107,122),(76,110,125),(123,110,125),(128,108,122)],24,lens,.82)
loft(M,'horizon','visor',[(84,112,128),(114,112,128)],24,lens,.82)
loft(M,'breather','dark',[(-5,35,26,0,-66),(9,63,38,0,-79),(44,76,45,0,-88),(69,49,32,0,-100),(86,17,15,0,-112)],12,power=.76)
for s in [-1,1]:
    cord(M,'strap','dark',[(s*54,-101,34),(s*103,-14,85)],11)
    for m,r,a,b in [('suit',32,0,26),('dark',24,26,30),('visor',14,30,32)]:
        o=loft(M,'filter',m,[(a,r,r),(b,r,r)],12)
        o.location=v((s*55,-109,37)); o.rotation_euler=(1.68,0,s*.55)
for suffix,s in [('L',1),('R',-1)]:
    arm=obj('arm'+suffix,B,(s*201,0,360))
    fore=obj('fore'+suffix,arm,(0,0,-240))
    leg=obj('leg'+suffix,A,(s*82,0,500))
    shin=obj('shin'+suffix,leg,(0,0,-240))
    loft(arm,'sleeve','suit',[(-285,19,21),(-267,46,46),(-240,53,55),(-189,55,59),(-86,65,68,-5*s),(-22,73,76,-14*s),(6,70,72,-19*s),(27,61,60,-26*s),(43,46,41,-37*s),(51,25,24,-51*s)])
    loft(fore,'gauntlet','suit',[(-205,39,40),(-181,43,44),(-83,54,57),(-44,55,57),(0,53,55),(30,41,42),(45,19,19)])
    loft(fore,'cuff','dark',[(-208,39,41),(-183,44,46)])
    oval(fore,'glove','dark',(0,-3,-238),(36,41,54))
    oval(fore,'thumb','dark',(-s*26,-31,-231),(16,19,32),8,5,(.43,0,0))
    loft(leg,'breeches','trouser',[(-289,23,24),(-269,49,49),(-234,59,62),(-173,64,70),(-69,75,88),(5,78,90),(59,62,66)])
    loft(shin,'calf','trouser',[(-183,43,47),(-100,55,61,0,6),(-39,56,59),(1,58,61),(34,44,46),(49,20,23)])
    loft(shin,'boot','dark',[(-242,55,106,0,-38),(-221,55,105,0,-38),(-201,51,94,0,-30),(-175,45,55),(-120,51,56),(-115,49,54)],16,power=.72)
    loft(shin,'sole','x_steel',[(-260,54,104,0,-38),(-255,57,108,0,-38),(-239,57,108,0,-38)],16,power=.72)
    loft(shin,'gaiter','suit',[(-140,53,61,0,2),(-128,54,63,0,2)],16,power=.72)
# The runtime assigns a single material slot to each mesh.
groups={}
for ob in bpy.context.scene.objects:
    if ob.type=='MESH':
        groups.setdefault((ob.parent,ob.data.materials[0]),[]).append(ob)
for parts in groups.values():
    if len(parts)<2: continue
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts: part.select_set(True)
    bpy.context.view_layer.objects.active=parts[0]
    bpy.ops.object.join()
out=os.path.abspath(os.path.join(os.path.dirname(__file__),'../src/assets/agent-astra.glb'))
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_apply=True,export_yup=True,export_animations=False)
print(sum(len(f.vertices)-2 for mesh in bpy.data.meshes if mesh.users for f in mesh.polygons),os.path.getsize(out))
