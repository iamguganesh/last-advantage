"""Build the original Rook game prop and its crowd LOD using only Python 3.
Run from the project root. Units follow the first-person rig in fparms.js.
The two meshes each use one indexed primitive with baked trim and edge wear.
"""
from math import sin, cos, tau, sqrt
import struct
import json
import random
from pathlib import Path

shell, tan, trim = (82, 85, 82), (167, 137, 94), (49, 52, 54)
black, steel, brass = (25, 27, 28), (119, 124, 123), (209, 165, 83)
ivory = (208, 200, 173)
doc = dict(asset=dict(version="2.0", generator="Last Advantage / Rook"),
           scene=0, scenes=[dict(nodes=[0, 1])], nodes=[], meshes=[],
           bufferViews=[], accessors=[], materials=[dict(name="Cerakote",
           pbrMetallicRoughness=dict(metallicFactor=.22, roughnessFactor=.58))])
data = bytearray()


def attribute(values, fmt, kind, component=5126, **kwargs):
    offset = len(data)
    for v in values:
        data.extend(struct.pack("<"+fmt, *v))
    doc["bufferViews"].append(dict(buffer=0, byteOffset=offset, byteLength=len(data)-offset))
    data.extend(bytes(-len(data) % 4))
    doc["accessors"].append(dict(bufferView=len(doc["bufferViews"])-1, type=kind,
                                 componentType=component, count=len(values), **kwargs))
    return len(doc["accessors"])-1


def face(verts, color, wear=0):
    a, b, c = verts[:3]
    u, v = [[q-p for p, q in zip(a, pt)] for pt in (b, c)]
    n = [u[i-2]*v[i-1]-v[i-2]*u[i-1] for i in range(3)]
    length = sqrt(sum(k*k for k in n))
    if length < 1e-8:
        return
    n = tuple(k/length for k in n)
    base = len(pos)
    # Separate UV islands for the recessed stock and receiver panels.
    plate=detail and abs(n[0])>.99 and abs(verts[0][0])==31 and min(v[2] for v in verts)<-220
    stamp=detail and abs(n[0])>.99 and abs(verts[0][0])==27.5 and color==shell
    for x, y, z in verts:
        pos.append((x/1000, y/1000, z/1000))
        normals.append(n)
        if plate:
            u=(z+277-(y+12)*.25)/61
            uv.append((.26+n[0]*u*.46,.77+(y+12)/32*.235))
        elif stamp:
            uv.append((.745+n[0]*z/284*.48,.774+(y-9)/57*.38))
        else:
            uv.append(((z+x*.77)/265, .025+.46*(y+205)/380))
        tone = rng.uniform(.955, 1.045)
        # Recesses on the lower side of the casting catch less sky light.
        if -120 < z < 130 and abs(x)<28 and -45<y<40:
            tone*=.72+.27*(y+45)/85
        colors.append(tuple(min(255, round(255*((k+wear)*tone/255)**2.15)) for k in color)+(255,))
    for j in range(2,len(verts)):
        indices.extend([(base,), (base+j-1,), (base+j,)])


def extrude(color, rings, caps=True):
    if caps:
        face(rings[0][::-1],color)
        face(rings[-1],color)
    for a,b in zip(rings,rings[1:]):
        for j in range(len(a)):
            face([a[j-1],a[j],b[j],b[j-1]],color,
                 rng.randrange(9,26) if len(a)==8 and j%2==0 else 0)


def box(color, x,y,z, w,h,d, bevel=0, lean=0):
    a,b=w/2,h/2
    r=min(a*.85,b*.85,bevel)
    section=[(-a+r,-b),(a-r,-b),(a,-b+r),(a,b-r),(a-r,b),(-a+r,b),(-a,b-r),(-a,-b+r)]
    if not r:
        section=section[::2]
    extrude(color,[[(x+i,y+j,z+k+j*lean) for i,j in section] for k in [-d/2,d/2]])


def cylinder(color,x,y,z,r,d,axis='z',sides=12):
    def point(t,k):
        i,j=r*cos(t),r*sin(t)
        u,v,w=dict(z=(i,j,k),x=(k,i,j),y=(j,k,i))[axis]
        return (x+u,y+v,z+w)
    extrude(color,[[point(tau*i/sides,k) for i in range(sides)] for k in [-d/2,d/2]])


def hood(radius,wall,z,d,color):
    # A hollow optical hood. Winding is outward on both the tube and bore.
    sides=40 if detail else 12
    rings=[[(r*cos(tau*j/sides),111+r*sin(tau*j/sides),k) for j in range(sides)]
           for r,k in [(radius,z),(radius,z+d),(radius-wall,z+d),(radius-wall,z),(radius,z)]]
    extrude(color,rings,False)


def model():
    box(shell,0,9,0,55,75,284,9)
    box(trim,0,-24,-14,53,36,253,5)
    box(tan,0,0,267,61,80,247,13)
    box(trim,0,0,144,65,85,20,12)
    box(trim,0,4,394,61,74,16,11)
    cylinder(black,0,4,513,11,230)
    cylinder(shell,0,4,630,17,50)
    box(trim,0,6,-237,45,53,198,9)
    box(tan,0,-17,-272,56,98,139,12,.22)
    box(black,0,-19,-349,58,115,20,7,.14)
    box(trim,0,-95,-55,39,116,53,5,.27)
    box(black,0,-86,61,34,118,57,4,-.13)
    box(trim,0,-163,80,35,60,57,4,-.38)
    box(black,0,-191,92,40,13,62)
    box(shell,0,-61,0,13,7,70)
    box(trim,0,50,110,29,11,472)
    box(black,0,68,-17,64,22,80,4)
    hood(38,5,-43,62,trim)
    if not detail:
        return
    hood(40,8,-48,6,shell)
    hood(33,2,-49,2,black)
    hood(39,6,17,4,black)
    hood(36,1,-49,1,steel)
    for z in [-40,-34,8,13]:
        hood(39,2,z,2,black)
    cylinder(trim,0,150,-11,14,11,'y',20)
    cylinder(shell,0,157,-11,12,5,'y',20)
    for i in range(32):
        box(steel if i%5==0 else shell,0,58,-121+i*14,34,7,8,2)
    for sign in (-1,1):
        x=sign
        cylinder(black,40*x,111,-12,16,17,'x',18)
        cylinder(shell,50*x,111,-12,13,5,'x',18)
        cylinder(steel,53*x,111,-12,7,2,'x',8)
        box(black,54*x,111,-12,1,2,10)
        box(trim,31*x,78,-13,12,28,48,3)
        box(tan,32*x,76,-38,9,18,2,2)
        box(black,25*x,69,-58,10,14,4)
        cylinder(steel,25*x,69,-61,3,3,'z',6)
        for z in (-37,5):
            cylinder(steel,38*x,74,z,5,5,'x',8)
            cylinder(black,41*x,74,z,2.6,1,'x',6)
        for j in range(8):
            z=169+j*28
            for y in [-17,15]:
                box(trim,30*x,y,z,3,13,20,1)
                box(black,31*x,y,z,2,9,17)
            box(shell,22*x,40,z,8,2,18)
        for z in [-105,-78,60,93,144,391]:
            cylinder(steel,29*x,-10,z,5,5,'x',10)
            cylinder(black,32*x,-10,z,2.7,2,'x',6)
        box(trim,27*x,11,0,5,28,98,2)
        box(black,30*x,13,1,2,19,89)
        box(steel,31*x,14,-17,2,11,48)
        box(tan,29*x,23,-88,8,9,32)
        box(black,34*x,22,-91,7,11,8)
        for j in range(4):
            box(black,30*x,19,-118+j*6,3,11,3)
        for j in range(6):
            box(shell,18*x,-48-17*j,53+2*j,2,4,52)
        box(black,29*x,-12,-277,2,42,70,1,.25)
        box(tan,30*x,-12,-277,2,32,61,1,.25)
    box(black,0,24,-132,68,15,21,4)
    box(tan,0,21,-145,48,14,12,4)
    for i in range(7):
        box(trim,0,7,-166-i*7,51,52,4,8)
    for z in (410,433,525,581,602,615,625,635,645):
        cylinder(trim,0,4,z,18 if z>600 else 14,6)
    box(black,0,33,362,24,69,21,4)
    box(trim,0,68,362,6,20,8)
    box(brass,0,80,362,5,5,6)
    for i in range(3):
        box(ivory,-18+i*5,69,-59,2,6,1)


for name,detail in [('Rook.View',True),('Rook.Field',False)]:
    pos,normals,colors,uv,indices=[],[],[],[],[]
    rng=random.Random(13)
    model()
    attrs=dict(POSITION=attribute(pos,"3f","VEC3",min=list(map(min,zip(*pos))),max=list(map(max,zip(*pos)))),
               NORMAL=attribute(normals,"3f","VEC3"),TEXCOORD_0=attribute(uv,"2f","VEC2"),
               COLOR_0=attribute(colors,"4B","VEC4",5121,normalized=True))
    primitive=dict(attributes=attrs,material=0,indices=attribute(indices,"H","SCALAR",5123))
    doc['nodes'].append(dict(name=name,mesh=len(doc["meshes"])))
    doc['meshes'].append(dict(name=name,primitives=[primitive]))
    print(name,len(indices)//3,"triangles")
doc['buffers']=[dict(byteLength=len(data))]
header=json.dumps(doc,separators=(',',':')).encode()
header+=b' '*(-len(header)%4)
Path("models/rook.glb").write_bytes(struct.pack("<4s4I",b'glTF',2,28+len(header)+len(data),len(header),0x4e4f534a)+header+struct.pack('<II',len(data),0x004e4942)+data)
