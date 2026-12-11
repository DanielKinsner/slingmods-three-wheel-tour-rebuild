"""Original Redstone Rally scenery. Run in background Blender; no external sources or downloads.
Exports small reusable GLBs and retains an editable, packed Blender kit.
"""
import bpy, math, random, json
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/assets/rally'
SOURCE = ROOT / 'assets/blender/rally'
OUT.mkdir(parents=True, exist_ok=True)
SOURCE.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
random.seed(291026)

def mat(name, color, rough=0.9, metal=0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value=(*color,1); p.inputs['Roughness'].default_value=rough; p.inputs['Metallic'].default_value=metal
    return m
stone=[mat('Rally_sandstone_'+str(i),c) for i,c in enumerate([(0.35,.16,.08),(.39,.19,.095),(.43,.22,.115),(.37,.18,.09),(.46,.245,.14)])]
bark=mat('Rally_fissured_bark',(.18,.105,.065)); wood=mat('Rally_cut_timber',(.46,.30,.15)); dark=mat('Rally_dark_steel',(.075,.09,.085),.65,.6)
pine=[mat('Rally_pine_'+str(i),c) for i,c in enumerate([(.055,.12,.085),(.085,.18,.12),(.16,.245,.14)])]
red=mat('Rally_oxide_red',(.58,.08,.035)); cream=mat('Rally_canvas',(.78,.72,.53)); roof=mat('Rally_galvanized',(.31,.34,.32),.65,.65)
current=[]
def keep(o,m):
    o.data.materials.append(m); current.append(o); return o
def box(name,loc,scale,m,bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc);o=bpy.context.object;o.name=name;o.scale=scale
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        mod=o.modifiers.new('Edge wear','BEVEL');mod.width=bevel;mod.segments=1
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return keep(o,m)
def beam(name,a,b,r,m,verts=7,r2=None):
    a,b=Vector(a),Vector(b);d=b-a
    bpy.ops.mesh.primitive_cone_add(vertices=verts,radius1=r,radius2=r if r2 is None else r2,depth=d.length,location=(a+b)/2)
    o=bpy.context.object;o.name=name;o.rotation_euler=d.to_track_quat('Z','Y').to_euler();return keep(o,m)
def finish(name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in current:o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',use_selection=True,export_yup=True,export_materials='EXPORT')
    collection=bpy.data.collections.new(name);bpy.context.scene.collection.children.link(collection)
    for o in current:
        for c in list(o.users_collection):c.objects.unlink(o)
        collection.objects.link(o)
    current.clear()

# Stratified sandstone v3 (graphics pass 7): joint-bounded buttes whose base IS the collision box. Physics boxes are
# 3.5 x 5.6 x 2.3 kit units from the placement's ground (src/rally/layout.ts); a car must meet rock within 0.3 m of the
# box wherever it can touch it, so up to car height the walls stand on the box outline (rounded corners, joint relief a
# few centimetres deep) and above that the butte tapers, steps out in hard cap-rock ledges and recedes under them, more
# freely the higher it goes. Talus and loose rock are separate instances (src/rally/rocks.ts). The far mesas get their
# own forms (mesa_0..2 in redstone-mesas.glb): sheer box-true lower cliffs, a bench, an upper cliff and a cap-rock rim.
def noise3(x,y,z,seed):
    return (math.sin(x*1.7+seed)*math.cos(y*1.3-seed*.7)+math.sin(y*2.3+z*1.1+seed*1.9)*.6+math.sin(z*2.9-x*1.4+seed*.3)*.35)/1.95
_later=random.getstate()  # the trees and props after this keep the exact v1 random sequence
stone_tint=mat('Rally_sandstone_strata',(1,1,1),.92)
_strata=stone_tint.node_tree.nodes.new('ShaderNodeVertexColor');_strata.layer_name='Col'
stone_tint.node_tree.links.new(_strata.outputs['Color'],stone_tint.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
bands=[(0.35,.16,.08),(.43,.22,.115),(.58,.36,.22),(.39,.19,.095),(.47,.26,.15),(.33,.15,.075),(.62,.42,.27),(.44,.235,.13),(.37,.18,.09)]
BOX=(1.75,1.15)  # collider half extents, kit units (x, depth)

def rounded_rect(ax,az,c,t,alloc=None):
    """Point and outward normal at perimeter fraction t of a rounded rectangle (half extents ax, az, corner radius c),
    starting mid +x face, counter-clockwise in (x, depth)."""
    c=max(1e-4,min(c,ax*.95,az*.95));sx,sz=ax-c,az-c;q=math.pi*c/2
    segs=[(sz,lambda f:(ax,f*sz,1,0)),(q,lambda f:(sx+c*math.cos(f*math.pi/2),sz+c*math.sin(f*math.pi/2),math.cos(f*math.pi/2),math.sin(f*math.pi/2))),
          (2*sx,lambda f:(sx-2*sx*f,az,0,1)),(q,lambda f:(-sx+c*math.cos(math.pi/2+f*math.pi/2),sz+c*math.sin(math.pi/2+f*math.pi/2),math.cos(math.pi/2+f*math.pi/2),math.sin(math.pi/2+f*math.pi/2))),
          (2*sz,lambda f:(-ax,sz-2*sz*f,-1,0)),(q,lambda f:(-sx+c*math.cos(math.pi+f*math.pi/2),-sz+c*math.sin(math.pi+f*math.pi/2),math.cos(math.pi+f*math.pi/2),math.sin(math.pi+f*math.pi/2))),
          (2*sx,lambda f:(-sx+2*sx*f,-az,0,-1)),(q,lambda f:(sx+c*math.cos(1.5*math.pi+f*math.pi/2),-sz+c*math.sin(1.5*math.pi+f*math.pi/2),math.cos(1.5*math.pi+f*math.pi/2),math.sin(1.5*math.pi+f*math.pi/2))),
          (sz,lambda f:(ax,-sz+sz*f,1,0))]
    # A fixed share of the samples per side and corner (alloc), so every ring has vertices in each corner and the walls
    # between them are exactly straight; by arc length a sharp corner could fall between two samples and be cut off.
    L=sum(s[0] for s in segs);fr=alloc or [s[0]/L for s in segs];t=t%1
    for (n,fn),f in zip(segs,fr):
        if t<=f:return fn(t/max(f,1e-9))
        t-=f
    return segs[-1][1](1)
def allocation(n,corner,x_face):
    z_face=(n-4*corner-2*x_face)/2
    return [x_face/2/n,corner/n,z_face/n,corner/n,x_face/n,corner/n,z_face/n,corner/n,x_face/2/n]
BUTTE_ALLOC=allocation(44,4,6)
MESA_ALLOC=allocation(60,3,10)

def tol(y):
    """Allowed deviation from the box at kit height y (units), from the placements' scales: 0.3 m at the largest scale
    whose car-height band (up to 2.5 m above the box foot on quarry rocks, 1.7 m on small ones) reaches this height."""
    if y<=.74:return .089
    if y<=2.04:return .12*y
    return .176*y

def build_rock(name,rings,n,outline,colour_seed,variant,cap_height,dip=None):
    verts=[];faces=[];colors=[]
    for j,y in enumerate(rings):
        for i in range(n):
            t=(i+.5)/n;x,z,nx,nz=outline(t,y);verts.append((x,-z,y+(dip(t,y) if dip else 0)))
            bed=int((y+.3*noise3(t*7,y,variant,2.1))/.9)
            c=bands[(bed+variant+colour_seed)%len(bands)];shade=.84+.16*((y%.9)/.9)+.05*noise3(t*19,y*7,variant,4.2)
            varnish=1-.18*max(0,math.sin(t*math.pi*2*11+variant))**6*max(0,1-y/6)
            colors.append(tuple(max(0,min(1,ch*shade*varnish)) for ch in c))
    for j in range(len(rings)-1):
        for i in range(n):faces.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    top=len(verts);last=(len(rings)-1)*n
    verts.append((sum(v[0] for v in verts[last:])/n,sum(v[1] for v in verts[last:])/n,cap_height+sum(v[2]-rings[-1] for v in verts[last:])/n));colors.append(bands[(len(rings)+variant+colour_seed)%len(bands)])
    for i in range(n):faces.append((last+i,last+(i+1)%n,top))
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
    for p in mesh.polygons:p.use_smooth=True
    attr=mesh.color_attributes.new('Col','FLOAT_COLOR','POINT')
    for k,c in enumerate(colors):attr.data[k].color=(*c,1)
    o=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(o);current.append(o);mesh.materials.append(stone_tint)
    return o

for variant in range(3):
    random.seed(291026+variant*17)
    # Joint pattern along the outline: blocks standing slightly proud or recessed, with narrow vertical joints between.
    joints=sorted(random.uniform(0,1) for _ in range(9+variant*2));blocks=[random.uniform(-1,1) for _ in joints]
    # Hard cap-rock ledges (height, how far they stand out as a share of the allowed deviation), each over a softer bed
    # recessed in shadow, with thin bedding grooves between; more relief the higher it goes, where no car reaches.
    ledges=[(1.55,.5),(2.6,.7),(3.7,.75),(4.8,.8)] if variant==0 else [(2.0,.6),(3.3,.8),(4.6,.8)] if variant==1 else [(1.35,.45),(2.3,.65),(3.3,.75),(4.4,.8)]
    grooves=[y for y in (1.0,1.8,2.95,4.0,5.3) if all(abs(y-h)>.35 for h,_ in ledges)][:3 if variant==1 else 2]
    top_y=[6.05,6.3,5.75][variant]
    def relief(t):
        k=0
        while k<len(joints) and joints[k]<t:k+=1
        b=blocks[k%len(blocks)];d=min(abs(t-j) for j in joints+[joints[0]+1,joints[-1]-1])
        return .55*b-1.0*max(0,1-d/.012)
    lip_phase=[(random.uniform(0,1),random.uniform(0,1),random.choice((2,3))) for _ in ledges]
    def lip(t,k):
        a,b2,f=lip_phase[k];return max(0,min(1,.5+1.4*(math.sin(2*math.pi*(t*f+a))+.55*math.sin(2*math.pi*(t*(f*2+1)+b2)))))
    def ledge(y,t):
        v=0
        for k,(h,a) in enumerate(ledges):
            l=lip(t,k)
            if h-.45<y<h-.06:v-=.3*a*(.4+.6*l)*math.sin((y-(h-.45))/.39*math.pi)   # softer bed recessed under the cap rock
            elif h-.06<=y<=h+.14:v+=a*l                                # hard cap-rock lip, broken along the outline
            elif h+.14<y<h+.42:v+=a*l*(1-(y-h-.14)/.28)
        for g in grooves:
            if abs(y-g)<.06:v-=.2
        return v
    def outline(t,y):
        T=tol(max(y,0));taper=.35*max(0,T-.089) if y>.74 else 0
        lean=.08*max(0,y-1)*math.sin(variant*2.1+1.3)
        a=(min(.08,.15*T) if y<2 else min(.16,.22*T))*relief(t)+.03*T*noise3(t*31,y*2.3,variant,1.1)
        c=min(.15*T/.089 if y<=.74 else .15*T+.1,max(.02,(T-.03)/.45)) if y<=top_y-.3 else min(.3,.3*T)
        ax,az=BOX[0]-taper,BOX[1]-taper*.85
        x,z,nx,nz=rounded_rect(ax,az,c,t,BUTTE_ALLOC);off=a+ledge(y,t)*T
        if y>=top_y-.14:off+=.2*T if y<top_y-.02 else -.08   # flat cap-rock top with a slight lip
        return x+nx*off+lean,z+nz*off,nx,nz
    dip_dir=random.uniform(0,1)
    def dip(t,y):return .12*math.sin(2*math.pi*(t+dip_dir))*max(0,min(1,(y-1.4)/.8))
    rings=[-.35,0,.37,.74]
    for h,_ in ledges:rings+=[h-.45,h-.06,h+.14,h+.42]
    for g in grooves:rings+=[g-.06,g,g+.06]
    rings+=[top_y-.3,top_y-.14,top_y-.02,top_y]
    rings=sorted(set(round(r,3) for r in rings if r<=top_y))
    build_rock('redstone_'+str(variant),rings,44,outline,0,variant,top_y+.02,dip)
    finish('redstone-'+str(variant))

# Far mesas: authored for level ground; src/rally/mesas.ts carries each one's foot onto its own ground (which climbs up
# to 22 m across a footprint), so only the lowest 0.3 units (at least 2.2 m at the smallest scale) stand on the box.
# Above the foot a talus apron climbs inward to a jointed lower cliff, a bench, an upper cliff, a cap-rock band and rim.
mesas=[]
MESA_FOOT=.3   # src/rally/mesas.ts: MESA_FOOT
for variant in range(3):
    random.seed(9183+variant*31)
    phases=[random.uniform(0,6.3) for _ in range(6)]
    def wave(t,f,k):return math.sin(t*math.pi*2*f+phases[k])
    talus,b1,b2=[.34,.42,.3][variant],[.22,.3,.18][variant],[.2,.14,.26][variant]
    # Buttresses and gullies between vertical joints: each column of outline samples stands out or back on the cliffs,
    # so the long walls break into lit and shaded facets instead of one flat plane.
    ribs=[random.uniform(-1,1) for _ in range(60)];ribs=[(ribs[k-1]+2*ribs[k]+ribs[(k+1)%60])/4 for k in range(60)]
    end=random.uniform(0,1)
    def mesa_outline(t,y):
        if y<=MESA_FOOT:return (*rounded_rect(BOX[0],BOX[1],.006,t,MESA_ALLOC)[:2],0,0)
        toe=talus*(1+.3*wave(t,3,0)+.15*wave(t,8,1))
        rib=.11*ribs[int(t*60)%60]
        ledge=(.05 if y>=2.42 else 0)+(.05 if y>=4.37 else 0)   # two thin hard beds: pale lines where their tops catch the sky
        if y<=1.45:s=toe*((y-MESA_FOOT)/(1.45-MESA_FOOT))**.75
        elif y<=3.55:s=toe+rib*min(1,(y-1.45)/.15)+ledge
        elif y<=3.75:s=toe+rib+ledge+b1*(1+.5*wave(t,5,4))*(y-3.55)/.2
        elif y<=5.05:s=toe+rib*.7+ledge+b1*(1+.5*wave(t,5,4))
        elif y<=5.2:s=toe+rib*.7+ledge+b1*(1+.5*wave(t,5,4))+b2*(1+.4*wave(t,7,5))*(y-5.05)/.15
        else:s=toe+rib*.4+ledge+b1*(1+.5*wave(t,5,4))+b2*(1+.4*wave(t,7,5))-(.05 if 5.85<y<5.95 else 0)
        x,z,nx,nz=rounded_rect(BOX[0],BOX[1],min(.25,.006+.08*(y-MESA_FOOT)),t,MESA_ALLOC);return x-nx*s,z-nz*s,nx,nz
    # One end of each mesa steps down: the upper cliff and cap sink toward it, so the skyline is not a level box.
    def mesa_dip(t,y):return -.9*max(0,math.cos(2*math.pi*(t-end)))**2*max(0,min(1,(y-3.6)/2))
    rings=[-.8,0,MESA_FOOT,.6,1.0,1.45,1.6,2.35,2.42,3.0,3.55,3.75,4.3,4.37,4.9,5.05,5.2,5.85,5.95,6.0]
    mesas.append(build_rock('mesa_'+str(variant),rings,60,mesa_outline,3,variant,6.0,mesa_dip))
finish('redstone-mesas')
random.setstate(_later)
for _ in range(3*(11+10*11)):random.random()  # v1's rock loop drew 363 values

# Authored needle atlas: fine individual needles on an asymmetric branch, with an alpha cutout.
import numpy as np
size=512; pixels=np.zeros((size,size,4),dtype=np.float32)
def stroke(a,b,width,color):
    ax,ay=a;bx,by=b;steps=max(1,int(math.hypot(bx-ax,by-ay)*1.7))
    for i in range(steps+1):
        t=i/steps;x=int(ax+(bx-ax)*t);y=int(ay+(by-ay)*t)
        for dy in range(-width,width+1):
            for dx in range(-width,width+1):
                if 0<=x+dx<size and 0<=y+dy<size:pixels[y+dy,x+dx]=(*color,1)
stroke((248,28),(265,480),2,(.25,.20,.10))
for j in range(17):
    y=65+j*23;span=145*(1-j/21)
    for side in [-1,1]:
        x0=249+j;end=(x0+side*span,y+random.uniform(15,40))
        stroke((x0,y),end,1,(.16,.24,.12))
        for k in range(24):
            t=k/24;x=x0+(end[0]-x0)*t;yy=y+(end[1]-y)*t
            for sign in [-1,1]:
                length=random.uniform(15,35)*(1-t*.25);green=random.uniform(.20,.34)
                stroke((x,yy),(x+side*length*.25,yy+sign*length),0,(green*.64,green,green*.48))
image=bpy.data.images.new('Redstone pine needles',width=size,height=size,alpha=True)
image.pixels.foreach_set(pixels.flatten());image.filepath_raw=str(OUT/'pine-needles.png');image.file_format='PNG';image.save();image.pack()
needles=mat('Rally_pine_needles',(.28,.38,.18));nodes=needles.node_tree.nodes;tex=nodes.new('ShaderNodeTexImage');tex.image=image
shader=nodes.get('Principled BSDF');needles.node_tree.links.new(tex.outputs['Color'],shader.inputs['Base Color']);needles.node_tree.links.new(tex.outputs['Alpha'],shader.inputs['Alpha']);needles.surface_render_method='DITHERED';needles.use_backface_culling=False
for variant in range(2):
    beam('Fluted trunk',(0,0,0),(.08,-.12,12),.26,bark,9,.025)
    for tier in range(10):
        z=2.3+tier*.95;r=3.4*(1-tier/11)*random.uniform(.85,1.05)
        for branch in range(6):
            a=branch*math.tau/6+tier*1.7+variant*.6+random.uniform(-.2,.2)
            end=(math.cos(a)*r,math.sin(a)*r,z+.35)
            beam('Branch',(0,0,z+.10),end,.043,bark,5,.008)
            for k in range(2):
                bpy.ops.mesh.primitive_plane_add(size=1,location=(end[0]*.66,end[1]*.66,z+.25))
                o=bpy.context.object;o.name='Pine needle spray';o.scale=(r*.88,r*1.05,1);o.rotation_euler=(.18+k*.95,random.uniform(-.2,.2),a-math.pi/2);keep(o,needles)
    finish('ponderosa-'+str(variant))

beam('Snag',(0,0,0),(.5,.1,7.5),.32,bark,8,.06)
for i in range(6):
    a=i*2.2;z=2+i*.7;beam('Broken limb',(z*.06,0,z),(math.cos(a)*1.3,math.sin(a)*1.3,z+.7),.085,bark,6,.015)
finish('deadwood')

for i in range(5):
    x=(i%3-1)*.6;z=.31+(i//3)*.52
    beam('Stacked log',(x,-2.2,z),(x,2.2,z),.30,bark,10)
    beam('End grain',(x,-2.21,z),(x,-2.22,z),.275,wood,10)
    beam('End grain',(x,2.21,z),(x,2.22,z),.275,wood,10)
finish('log-stack')

# Trackside marshal hut with raised sill, plank siding, roof ribs and a porch.
box('Raised hut', (0,0,1.4),(4.4,3.6,2.7),wood,.05)
for i in range(17):box('Vertical siding',(-2.12+i*.265,-1.82,1.5),(.20,.08,2.55),bark)
box('Door',(.9,-1.89,1.12),(1.0,.08,2.15),dark)
box('Window',(-.85,-1.91,1.85),(1.15,.07,.75),dark)
for x in [-1.5,-.2]:box('Window trim',(x,-1.96,1.85),(.08,.08,.9),cream)
box('Porch',(0,-2.6,.18),(5,1.7,.3),wood)
for x in [-2.35,2.35]:beam('Porch column',(x,-3.25,.2),(x,-3.25,2.6),.09,bark)
for i in range(22):
    r=box('Corrugated roof',(-2.7+i*.255,-.5,2.95),(.25,6.1,.10),roof);r.rotation_euler[0]=.10
finish('marshal-hut')

# Rusted quarry conveyor gantry, diagonals and small headhouse.
for x in [-3.6,3.6]:
    for y in [-2.2,2.2]:
        beam('Gantry leg',(x,y,0),(x*.82,y*.82,10),.16,red,6)
        beam('Cross brace',(x,y,1),(-x*.82,y*.82,8),.065,dark,5)
        box('Footing',(x,y,.2),(1,1,.4),stone[3])
box('Quarry headhouse',(0,0,10.2),(8,5,2),red,.08)
box('Headhouse roof',(0,0,11.3),(8.6,5.6,.18),roof)
for x in [-2.8,-1.4,0,1.4,2.8]:box('Window',(x,-2.52,10.3),(1,.05,.7),dark)
for y in [-.8,.8]:beam('Conveyor frame',(0,y,8),(17,y,2),.12,dark,6)
for i in range(18):box('Conveyor slats',(i,-.0,8-i*6/17),(.25,1.8,.14),roof)
finish('quarry-gantry')

bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'redstone-scenery.blend'))
manifest={"version":1,"author":"Original procedural Blender models for Redstone Rally","source":"scripts/build-rally-scenery.py","assets":[{"file":p.name,"bytes":p.stat().st_size} for p in sorted(OUT.glob('*.glb'))]}
(OUT/'scenery.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(json.dumps(manifest))
