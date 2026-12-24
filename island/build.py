"""Models Veer's island, lights it at sunset and at night, and bakes the light. Usage: python build.py preview|bake|crops|places|falls"""
import bpy, bmesh, math, random, sys, json, os
import numpy as np
from mathutils import Vector, Matrix, noise
MODE=sys.argv[1] if len(sys.argv)>1 else 'preview'; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; OUT=HERE+'out/'; os.makedirs(OUT,exist_ok=True)
random.seed(7); bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
S.render.engine='CYCLES'; S.cycles.device='CPU'; S.render.threads_mode='FIXED'; S.render.threads=2
# ------------------------------------------------------------ ground
def fbm(x,y,o=5,s=1.0,seed=0):
    v=0;a=.5;f=s
    for i in range(o): v+=a*noise.noise((x*f+seed,y*f-seed,seed*.37+i*7.1)); a*=.5; f*=2.03
    return v
sm=lambda e0,e1,x:(lambda t:t*t*(3-2*t))(max(0,min(1,(x-e0)/(e1-e0))))
SITES={'plaza':(0,-1.0,1.05,1.75),'dojo':(5.3,-3.0,1.15,2.0),'farm':(-5.3,-3.5,.95,2.25),'dome':(-3.7,4.2,3.5,1.35),'city':(5.0,3.4,1.7,2.35),'mast':(.6,5.9,4.55,.95)}
def shore(a): return 9.6+1.5*fbm(math.cos(a)*1.3,math.sin(a)*1.3,4,1,3)*1.6+.5*math.sin(2*a+.6)
def raw(x,y):
    r=math.hypot(x,y); a=math.atan2(y,x); R=shore(a); d=R-r
    south=sm(.35,-.75,math.sin(a))            # gentle beach to the south, cliffs behind
    edge=.28+(1-south)*0; rise=sm(-.2,1.1+1.9*south,d)
    low=(.95+.4*fbm(x,y,4,.22,11))*rise
    if d<0: low=-.55*sm(0,1.6,-d)*3 - .15*(-d)
    ridge=3.4*math.exp(-((x+3.4)**2/9+(y-4.6)**2/7))+4.0*math.exp(-((x-.5)**2/7+(y-6.4)**2/5))+1.1*math.exp(-((x-5)**2/12+(y-4)**2/9))
    rough=fbm(x,y,6,.55,21)
    crag=1-abs(fbm(x,y,5,.42,61))*2.4
    hill=ridge*(1+.6*rough)*(.74+.34*crag)*sm(.0,1.5,d)
    return low+hill+.10*fbm(x,y,4,1.9,31)*sm(-.3,1,d)
def ground(x,y):
    h=raw(x,y)
    for sx,sy,sh,sr in SITES.values():
        w=1-sm(sr*.82,sr*1.5,math.hypot(x-sx,y-sy)); h=h*(1-w)+sh*w
    return h
# footpaths between places
def curve(p,n=60):
    pts=[]; P=[p[0]]+p+[p[-1]]
    for i in range(1,len(P)-2):
        a,b,c,d=[Vector(q) for q in P[i-1:i+3]]
        for k in range(n): t=k/n; pts.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return pts
PATHS=[curve(p) for p in ([(1.2,-9.2),(1.0,-6.8),(.2,-4.6),(0,-2.4)],[(1.5,-1.4),(3.0,-2.4),(3.9,-2.9)],[(-1.5,-1.4),(-2.9,-2.0),(-3.7,-2.7)],[(-1.0,.3),(-1.4,1.8),(-3.4,2.2),(-3.9,3.2)],[(1.2,.1),(2.2,1.6),(3.3,2.3)],[(-.2,.7),(.9,2.4),(-.7,3.6),(.4,5.2)])]
PP=np.array([(p.x,p.y) for c in PATHS for p in c])
def pathness(x,y): return 1-sm(.13,.26,float(np.sqrt(((PP-(x,y))**2).sum(1).min())))
N=210; L=12.6; grid={}; verts=[]; faces=[]; pw=[]
for j in range(N):
    for i in range(N):
        x=(i/(N-1)*2-1)*L; y=(j/(N-1)*2-1)*L; a=math.atan2(y,x)
        if math.hypot(x,y)<shore(a)+1.3: grid[i,j]=len(verts); verts.append((x,y,ground(x,y)-.03*pathness(x,y))); pw.append(pathness(x,y))
for (i,j) in list(grid):
    q=[(i,j),(i+1,j),(i+1,j+1),(i,j+1)]
    if all(k in grid for k in q): faces.append([grid[k] for k in q])
# ------------------------------------------------------------ materials
glow=[]
def mat(name,color,rough=.8,bump=0,scale=8,vary=.25,color2=None,metal=0,emit=None):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; n=nt.nodes; b=n['Principled BSDF']; b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    tc=n.new('ShaderNodeTexCoord'); nz=n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=scale; nz.inputs['Detail'].default_value=8; nt.links.new(tc.outputs['Object'],nz.inputs['Vector'])
    r=n.new('ShaderNodeValToRGB'); c2=color2 or [c*(1-vary) for c in color]; r.color_ramp.elements[0].position=.35; r.color_ramp.elements[1].position=.68; r.color_ramp.elements[0].color=(*c2,1); r.color_ramp.elements[1].color=(*color,1)
    nt.links.new(nz.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],b.inputs['Base Color'])
    if bump: bp=n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=.05; nt.links.new(nz.outputs[0],bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal'])
    if emit: b.inputs['Emission Color'].default_value=(*emit[0],1); glow.append((b.inputs['Emission Strength'],emit[1],emit[2]))
    return m
def ground_mat():
    m=bpy.data.materials.new('ground'); m.use_nodes=True; nt=m.node_tree; n=nt.nodes; l=nt.links; b=n['Principled BSDF']; b.inputs['Roughness'].default_value=.95
    def ns(s,d=8):
        x=n.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value=s; x.inputs['Detail'].default_value=d; l.new(tc.outputs['Object'],x.inputs['Vector']); return x.outputs[0]
    def ramp(f,stops):
        r=n.new('ShaderNodeValToRGB'); e=r.color_ramp.elements
        while len(e)<len(stops): e.new(.5)
        for k,(p,c) in enumerate(stops): e[k].position=p; e[k].color=(*c,1)
        l.new(f,r.inputs[0]); return r.outputs[0]
    def mix(f,a,bb):
        x=n.new('ShaderNodeMix'); x.data_type='RGBA'; l.new(f,x.inputs[0]); l.new(a,x.inputs[6]); l.new(bb,x.inputs[7]); return x.outputs[2]
    def math_(op,a,c,cl=False):
        x=n.new('ShaderNodeMath'); x.operation=op; x.use_clamp=cl
        for k,v in enumerate((a,c)):
            if isinstance(v,(int,float)): x.inputs[k].default_value=v
            else: l.new(v,x.inputs[k])
        return x.outputs[0]
    def step(v,a,c): return math_('MULTIPLY',math_('SUBTRACT',v,a),1/(c-a),True)
    tc=n.new('ShaderNodeTexCoord'); geo=n.new('ShaderNodeNewGeometry'); s1=n.new('ShaderNodeSeparateXYZ'); s2=n.new('ShaderNodeSeparateXYZ'); l.new(geo.outputs['Normal'],s1.inputs[0]); l.new(geo.outputs['Position'],s2.inputs[0])
    big,mid,fine=ns(.55),ns(3.2),ns(17)
    grass=ramp(math_('ADD',math_('MULTIPLY',big,.6),math_('MULTIPLY',fine,.4)),[(.36,(.030,.050,.012)),(.5,(.070,.098,.022)),(.64,(.145,.150,.045))])
    # ---- rock: broad colour, faint tilted layers, water streaks, cracks, dark crevices and pale edges
    def stretched(scale,turn,s,d,dist=0):
        q=n.new('ShaderNodeMapping'); q.inputs['Scale'].default_value=scale; q.inputs['Rotation'].default_value=turn; l.new(tc.outputs['Object'],q.inputs['Vector'])
        x=n.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value=s; x.inputs['Detail'].default_value=d; x.inputs['Roughness'].default_value=.62; x.inputs['Distortion'].default_value=dist; l.new(q.outputs[0],x.inputs['Vector']); return x.outputs[0]
    warp=n.new('ShaderNodeTexNoise'); warp.inputs['Scale'].default_value=1.7; warp.inputs['Detail'].default_value=5; l.new(tc.outputs['Object'],warp.inputs['Vector'])
    def cracks(scale,amount,squash):
        v=n.new('ShaderNodeVectorMath'); v.operation='MULTIPLY_ADD'; l.new(warp.outputs[1],v.inputs[0]); v.inputs[1].default_value=(amount,)*3; l.new(tc.outputs['Object'],v.inputs[2])
        q=n.new('ShaderNodeMapping'); q.inputs['Scale'].default_value=squash; q.inputs['Rotation'].default_value=(.25,.18,.4); l.new(v.outputs[0],q.inputs['Vector'])
        x=n.new('ShaderNodeTexVoronoi'); x.feature='DISTANCE_TO_EDGE'; x.inputs['Scale'].default_value=scale; l.new(q.outputs[0],x.inputs['Vector']); return x.outputs[0]
    layers=stretched((.30,.30,4.6),(.16,.10,0),1.5,7,.25); streaks=stretched((3.2,3.2,.42),(0,0,0),1.5,6,.4); grit=ns(42,5); lumps=ns(1.35,9)
    big_crack=cracks(1.0,1.15,(1.25,1.25,.36)); small_crack=cracks(2.9,.75,(1.3,1.3,.42)); flaw=stretched((1,1,.6),(.3,.1,.2),1.15,5,.6)
    here=step(flaw,.50,.60); here2=step(flaw,.52,.42)            # cracks fade in and out instead of joining into a net
    tone=math_('ADD',math_('ADD',math_('MULTIPLY',lumps,.30),math_('MULTIPLY',layers,.36)),math_('ADD',math_('MULTIPLY',mid,.16),math_('MULTIPLY',grit,.18)))
    rock=ramp(tone,[(.36,(.085,.078,.072)),(.46,(.165,.150,.135)),(.54,(.255,.232,.205)),(.66,(.40,.372,.335))])
    warm=n.new('ShaderNodeRGB'); warm.outputs[0].default_value=(.235,.165,.105,1); rock=mix(math_('MULTIPLY',step(big,.52,.66),.38),rock,warm.outputs[0])        # rusty patches
    def darken(f,c,amount): x=n.new('ShaderNodeRGB'); x.outputs[0].default_value=(*amount,1); return mix(f,c,x.outputs[0])
    steep=step(s1.outputs[2],.80,.45)
    rock=darken(math_('MULTIPLY',math_('MULTIPLY',step(streaks,.53,.68),steep),.55),rock,(.050,.047,.045))
    rock=darken(math_('MULTIPLY',math_('MULTIPLY',step(big_crack,.034,.004),here),.78),rock,(.030,.028,.026)); rock=darken(math_('MULTIPLY',math_('MULTIPLY',step(small_crack,.030,.004),here2),.42),rock,(.050,.046,.042))
    pt=geo.outputs['Pointiness']; rock=darken(math_('MULTIPLY',step(pt,.492,.455),.55),rock,(.040,.038,.036)); rock=darken(math_('MULTIPLY',step(pt,.510,.550),.40),rock,(.47,.44,.40))
    rock=darken(math_('MULTIPLY',math_('MULTIPLY',step(s1.outputs[2],.55,.78),step(math_('ADD',math_('MULTIPLY',mid,.6),math_('MULTIPLY',fine,.4)),.47,.58)),.75),rock,(.060,.080,.022))   # moss on ledges
    sand=ramp(fine,[(.35,(.40,.30,.19)),(.65,(.58,.46,.31))])
    slope=step(math_('ADD',s1.outputs[2],math_('MULTIPLY',mid,.16)),.96,.80)
    col=mix(slope,grass,rock); beach=step(math_('ADD',s2.outputs[2],math_('MULTIPLY',mid,-.22)),.36,.16)
    flat=step(s1.outputs[2],.80,.90); col=mix(math_('MULTIPLY',beach,flat),col,sand)
    at=n.new('ShaderNodeAttribute'); at.attribute_name='path'; stone=ramp(fine,[(.35,(.26,.21,.155)),(.65,(.45,.375,.28))]); col=mix(step(math_('ADD',at.outputs['Fac'],math_('MULTIPLY',fine,.35)),.55,.8),col,stone)
    wet=step(s2.outputs[2],.12,-.02); dark=n.new('ShaderNodeRGB'); dark.outputs[0].default_value=(.045,.05,.045,1); col=mix(math_('MULTIPLY',wet,.75),col,dark.outputs[0])
    l.new(col,b.inputs['Base Color']); bp=n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.9; bp.inputs['Distance'].default_value=.06; rocky=math_('ADD',math_('ADD',math_('MULTIPLY',lumps,1.6),math_('MULTIPLY',layers,1.9)),math_('ADD',math_('MULTIPLY',math_('MULTIPLY',step(big_crack,.05,0),here),-.85),math_('ADD',math_('MULTIPLY',math_('MULTIPLY',step(small_crack,.05,0),here2),-.34),math_('ADD',math_('MULTIPLY',grit,.34),math_('MULTIPLY',streaks,.55)))))
    soft=math_('ADD',mid,math_('MULTIPLY',fine,.5)); height_=math_('ADD',math_('MULTIPLY',soft,math_('SUBTRACT',1,slope)),math_('MULTIPLY',rocky,math_('MULTIPLY',slope,1.35))); l.new(height_,bp.inputs['Height']); l.new(bp.outputs[0],b.inputs['Normal'])
    return m
def obj(name,v,f,m,smooth=False):
    me=bpy.data.meshes.new(name); me.from_pydata(v,[],f); me.update(); o=bpy.data.objects.new(name,me); S.collection.objects.link(o); me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    return o
def craggy():
    """Breaks steep faces into ledges and blocks. Flat ground, paths and building sites stay as they are."""
    V=np.array(verts); me=bpy.data.meshes.new('tmp'); me.from_pydata(verts,[],faces); me.update(); nn=np.array([v.normal for v in me.vertices]); bpy.data.meshes.remove(me)
    for k,(p,q) in enumerate(zip(V,nn)):
        w=sm(.86,.62,q[2])*(1-pw[k])*sm(-.35,.15,p[2])
        for sx,sy,sh,sr in SITES.values(): w*=sm(sr*.95,sr*1.25,math.hypot(p[0]-sx,p[1]-sy))
        if w<=0: continue
        a=Vector((p[0]*1.25,p[1]*1.25,p[2]*.95)); d=noise.voronoi(a+noise.noise_vector(a*1.4)*.35)[0]; block=min(d[1]-d[0],.6)/.6
        led=p[2]*3.1+noise.noise(Vector((p[0]*.7,p[1]*.7,0)))*1.5; led=led-math.floor(led); led=sm(0,.35,led)-sm(.75,1,led)
        m=.11*(block-.45)+.10*(led-.5)+.12*noise.fractal(a*2.4,1,2,4)
        verts[k]=(p[0]+q[0]*m*w,p[1]+q[1]*m*w,p[2]+q[2]*m*w)
craggy()
terrain=obj('terrain',verts,faces,ground_mat(),True); at=terrain.data.attributes.new('path','FLOAT','POINT'); at.data.foreach_set('value',pw)
BUILD=[]; PLANTS=[]
def add(o,where=BUILD): where.append(o); return o
def box(c,s,m,rot=0,taper=1,where=BUILD):
    x,y,z=[k/2 for k in s]; v=[(sx*x*(taper if sz>0 else 1),sy*y*(taper if sz>0 else 1),sz*z) for sz in(-1,1) for sx,sy in((-1,-1),(1,-1),(1,1),(-1,1))]
    f=[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]; o=obj('b',v,f,m); o.location=c; o.rotation_euler[2]=rot; return add(o,where)
def cyl(c,r,h,m,n=24,r2=None,smooth=True,where=BUILD):
    r2=r if r2 is None else r2; v=[(math.cos(2*math.pi*k/n)*q,math.sin(2*math.pi*k/n)*q,z) for q,z in((r,0),(r2,h)) for k in range(n)]
    f=[(k,(k+1)%n,n+(k+1)%n,n+k) for k in range(n)]+[tuple(range(n,2*n))]; o=obj('c',v,f,m); o.location=c
    if smooth:
        for p in o.data.polygons[:-1]: p.use_smooth=True
    return add(o,where)
def beam(a,b,w,m,where=BUILD):
    a,b=Vector(a),Vector(b); o=box((0,0,0),(w,w,(b-a).length),m,where=where); o.matrix_world=Matrix.Translation((a+b)/2)@(b-a).to_track_quat('Z','Y').to_matrix().to_4x4(); return o
def place(first,c,rot):
    """Turns everything added since `first` about the site, then moves it there."""
    bpy.context.view_layer.update(); M=Matrix.Translation(c)@Matrix.Rotation(rot,4,'Z')
    for o in BUILD[first:]: o.matrix_world=M@o.matrix_world
stone=mat('stone',(.46,.41,.35),.85,.5,14); pale=mat('pale',(.62,.58,.52),.8,.3,10); dark=mat('dark',(.10,.09,.085),.6,.3,12); wood=mat('wood',(.20,.105,.055),.7,.4,20); beamw=mat('beam',(.085,.042,.026),.6,.3,20)
plaster=mat('plaster',(.72,.67,.58),.9,.15,8,.1); roof=mat('roof',(.075,.085,.095),.55,.5,24); bronze=mat('bronze',(.30,.19,.10),.35,.2,10,metal=.7); steel=mat('steel',(.38,.40,.42),.4,.1,10,metal=.5); leaf=mat('crop',(.10,.21,.04),.8,.6,18)
WARM=(1,.56,.22); lamp=mat('lamp',(1,.8,.5),emit=(WARM,6,34)); shoji=mat('shoji',(.8,.66,.45),emit=((1,.60,.27),1.1,5.5)); window=mat('window',(.10,.13,.17),.15,emit=((1,.66,.34),.2,2.6)); windowc=mat('windowc',(.10,.13,.17),.15,emit=((.66,.82,1),.12,1.5)); wdark=mat('wdark',(.055,.07,.09),.12); red=mat('red',(.6,.05,.03),emit=((1,.06,.03),8,60)); cyan=mat('cyan',(.2,.7,.8),emit=((.16,.80,1),2,7)); grow=mat('grow',(.8,.7,.5),emit=((1,.72,.38),1.5,9))
def lamps(pts):
    for x,y in pts:
        z=ground(x,y); cyl((x,y,z),.022,.42,dark,8); o=cyl((x,y,z+.42),.055,.10,lamp,8)
# ---- plaza and projector
z=SITES['plaza'][2]; px,py=SITES['plaza'][:2]; first=len(BUILD)
cyl((0,0,-.05),1.62,.09,stone,56); cyl((0,0,.04),1.2,.09,pale,56); cyl((0,0,.13),.74,.10,dark,48); cyl((0,0,.23),.66,.05,bronze,48,.6); cyl((0,0,.28),.55,.02,cyan,48); cyl((0,0,.285),.47,.025,dark,48); cyl((0,0,.29),.24,.03,cyan,40); cyl((0,0,.295),.20,.035,dark,40)
for k in range(12): a=k/12*2*math.pi; box((math.cos(a)*1.42,math.sin(a)*1.42,.1),(.10,.20,.16),dark,a)
place(first,(px,py,z),0)
# ---- dojo
first=len(BUILD)
def hip(w,d,h,z,over,m,n=9,curl=.16):
    v=[];f=[]
    for k in range(n+1):
        t=k/n; s=(1-t)**1.35; ww=(w/2+over)*s+w*.27*(1-s); dd=(d/2+over)*s; zz=z+h*t
        ring=[]
        for sx,sy,ax in((-1,-1,0),(1,-1,1),(1,1,0),(-1,1,1)):
            for q in range(6):
                u=q/6; 
                if ax==0: x,y=sx*ww*(1-2*u),sy*dd
                else: x,y=sx*ww,sy*dd*(1-2*u)
                c=(abs(2*u-1))**3*curl*(1-t)**3; ring.append((x,y,zz+c))
        v+=ring
    r=24
    for k in range(n):
        for q in range(r): f.append((k*r+q,k*r+(q+1)%r,(k+1)*r+(q+1)%r,(k+1)*r+q))
    o=obj('roof',v,f,m); add(o); sol=o.modifiers.new('s','SOLIDIFY'); sol.thickness=.05; return o
box((0,0,.10),(3.0,2.4,.24),stone); box((0,0,.25),(2.75,2.15,.07),wood)
for sx in np.linspace(-1.22,1.22,6):
    for sy in(-.93,.93): box((sx,sy,.72),(.085,.085,.9),beamw)
for sy in np.linspace(-.93,.93,5)[1:-1]:
    for sx in(-1.22,1.22): box((sx,sy,.72),(.085,.085,.9),beamw)
box((0,0,.71),(2.2,1.6,.85),shoji)
for sx in np.linspace(-1.1,1.1,12): box((sx,-.81,.71),(.025,.03,.86),beamw); box((sx,.81,.71),(.025,.03,.86),beamw)
for sy in np.linspace(-.8,.8,9): box((1.11,sy,.71),(.03,.025,.86),beamw); box((-1.11,sy,.71),(.03,.025,.86),beamw)
for zz in(.33,.52,.71,.9,1.09): box((0,0,zz),(2.24,1.64,.022),beamw)
box((0,0,1.17),(2.62,2.04,.09),beamw); hip(2.6,2.0,.62,1.2,.42,roof); box((0,0,1.92),(1.35,1.0,.36),plaster); box((0,0,1.92),(1.37,1.02,.07),beamw); hip(1.4,1.05,.62,2.08,.36,roof); box((0,0,2.72),(.86,.09,.10),roof)
for k in range(3): box((0,-1.28-k*.13,.13-k*.06),(.95,.15,.08),stone)
for sx in(-.75,.75): cyl((sx,-1.12,.92),.075,.17,lamp,10); 
place(first,(*SITES['dojo'][:2],SITES['dojo'][2]),-.28)
x,y=3.15,-4.15; z0=ground(x,y)   # gate
for s in(-.42,.42): cyl((x+s*.96,y+s*.28,z0),.05,1.0,mat('gate',(.42,.05,.03),.6),12)
beam((x-.62,y-.18,z0+1.0),(x+.62,y+.18,z0+1.0),.10,bpy.data.materials['gate']); beam((x-.48,y-.14,z0+.80),(x+.48,y+.14,z0+.80),.06,bpy.data.materials['gate'])
# ---- greenhouse and fields
first=len(BUILD); W,D,H=2.5,1.3,.62
box((0,0,.06),(W+.1,D+.1,.14),pale); ribs=11
for k in range(ribs):
    x=-W/2+W*k/(ribs-1); prev=None
    for q in range(9):
        a=math.pi*q/8; p=(x,-math.cos(a)*D/2,.12+H*.45+math.sin(a)*H*.75 if 0<q<8 else .12+H*.45)
        if prev: beam(prev,p,.026,plaster)
        prev=p
    for s in(-1,1): beam((x,s*D/2,.12),(x,s*D/2,.12+H*.45),.026,plaster)
for q in range(1,8,2):
    a=math.pi*q/8; beam((-W/2,-math.cos(a)*D/2,.12+H*.45+math.sin(a)*H*.75),(W/2,-math.cos(a)*D/2,.12+H*.45+math.sin(a)*H*.75),.02,plaster)
for s in(-1,1): beam((-W/2,s*D/2,.12+H*.45),(W/2,s*D/2,.12+H*.45),.03,plaster)
for s in(-.42,0,.42):
    box((0,s,.18),(W-.25,.2,.12),wood)
    for k in range(20): x=-W/2+.2+k*(W-.4)/19; r=random.uniform(.055,.10); o=cyl((x,s,.24),r*.6,r*2.4,leaf,6,r,False); o.rotation_euler=(random.uniform(-.2,.2),random.uniform(-.2,.2),k)
for s in(-.21,.21): box((0,s,.78),(W-.4,.05,.03),grow)
place(first,(-5.5,-2.9,SITES['farm'][2]),.35)
first=len(BUILD)
for r in range(8):
    box((0,-.62+r*.19,.0),(2.4,.10,.07),mat('soil',(.09,.05,.03),1,.6,20) if r==0 else bpy.data.materials['soil'])
    for k in range(24): x=-1.12+k*.0975+random.uniform(-.02,.02); q=random.uniform(.04,.075); cyl((x,-.62+r*.19,.03),q*.35,q*2,leaf,5,q,False)
place(first,(-5.0,-4.55,SITES['farm'][2]),.35)
# ---- observatory
first=len(BUILD); cyl((0,0,-.2),1.1,.3,stone,40); cyl((0,0,.1),.80,.72,plaster,40); cyl((0,0,.80),.86,.07,dark,40)
v=[];f=[];n=40;mm=12
for j in range(mm+1):
    for k in range(n): a=2*math.pi*k/n; b=j/mm*math.pi/2; v.append((math.cos(a)*math.cos(b)*.80,math.sin(a)*math.cos(b)*.80,.87+math.sin(b)*.80))
slot=[]
for j in range(mm):
    for k in range(n):
        (slot if k in(28,29,30,31) and j>1 else f).append((j*n+k,j*n+(k+1)%n,(j+1)*n+(k+1)%n,(j+1)*n+k))
add(obj('dome',v,f,pale,True)).modifiers.new('s','SOLIDIFY').thickness=.05
cyl((0,0,.9),.45,.05,window,20); t=cyl((0,0,0),.10,.98,steel,16,.125); t.matrix_world=Matrix.Translation((0,.18,.98))@Matrix.Rotation(.78,4,'X')
for k in range(8): a=k/8*2*math.pi+.2; box((math.cos(a)*.80,math.sin(a)*.80,.5),(.05,.17,.34),window,a)
place(first,(*SITES['dome'][:2],SITES['dome'][2]),.12)
# ---- city
first=len(BUILD); box((0,0,.0),(3.5,3.1,.12),dark)
R=random.Random(4)
for gx in range(5):
    for gy in range(4):
        cx,cy=-1.36+gx*.68,-1.1+gy*.73; c=1-math.hypot(cx*.55,(cy-.1)*.62); h=max(.35,(.55+1.75*max(0,c)**1.5)*R.uniform(.7,1.3)); w=R.uniform(.34,.44); d=R.uniform(.34,.46)
        body=R.choice([steel,dark,pale,dark]); box((cx,cy,.06+h/2),(w,d,h),body); fl=int(h/.105)
        for q in range(fl):
            zz=.14+q*.105
            for face in range(4):
                nn=4
                for u in range(nn):
                    m=R.choices([window,windowc,wdark],[.27,.08,.65])[0]; off=(u-(nn-1)/2)*.092
                    if face<2: s=1 if face else -1; X=cx+off*w/.40; Y=cy+(d/2+.004)*s; e=(.034*s,0)
                    else: s=1 if face==2 else -1; X=cx+(w/2+.004)*s; Y=cy+off*d/.42; e=(0,.034*s)
                    # one flat pane, facing out
                    k=-1 if face<2 else 1; add(obj('q',[(X-e[0]*k,Y-e[1]*k,zz-.034),(X+e[0]*k,Y+e[1]*k,zz-.034),(X+e[0]*k,Y+e[1]*k,zz+.034),(X-e[0]*k,Y-e[1]*k,zz+.034)],[(0,1,2,3)],m))
        box((cx,cy,.06+h+.03),(w*.55,d*.55,.07),dark)
        if h>1.7: beam((cx,cy,h),(cx,cy,h+.5),.02,steel); box((cx,cy,h+.52),(.04,.04,.04),red)
place(first,(*SITES['city'][:2],SITES['city'][2]),-.12)
# ---- control station and mast
first=len(BUILD); box((-.35,0,.2),(.8,.6,.45),plaster); box((-.35,0,.45),(.9,.7,.06),dark); box((-.35,-.305,.25),(.62,.02,.17),windowc); box((-.75-.005,0,.25),(.02,.4,.17),windowc)
top=2.5; legs=[(.42+dx*.24,dy*.24) for dx,dy in((-1,-1),(1,-1),(1,1),(-1,1))]; tip=(.42,0)
at=lambda i,t:(legs[i][0]+(tip[0]-legs[i][0])*t*.85,legs[i][1]*(1-t*.85),t*top)
for i in range(4):
    beam(at(i,0),at(i,1),.03,steel)
    for k in range(8): beam(at(i,k/8),at((i+1)%4,(k+1)/8),.016,steel); beam(at(i,k/8),at((i+1)%4,k/8),.016,steel)
beam((.42,0,top),(.42,0,top+.5),.025,steel); cyl((.42,0,top+.5),.045,.08,red,8)
for zz,a in((1.5,-1.9),(1.95,-.9)): o=cyl((0,0,0),.03,.10,pale,20,.19); o.matrix_world=Matrix.Translation((.42+math.cos(a)*.16,math.sin(a)*.16,zz))@Vector((math.cos(a),math.sin(a),.12)).to_track_quat('Z','Y').to_matrix().to_4x4()
place(first,(*SITES['mast'][:2],SITES['mast'][2]),0)
# ---- pier and boat
for k in range(17): box((1.25+.02*k,-8.7-k*.17,.30),(.62,.13,.035),wood,.02*random.uniform(-1,1))
for k in range(5):
    for s in(-.27,.27): cyl((1.27+.085*k+s,-8.8-k*.65,-.8),.04,1.25,beamw,8)
cyl((1.88,-11.42,.31),.02,.42,dark,8); cyl((1.88,-11.42,.72),.055,.10,lamp,8)
v=[];f=[]
for j in range(9):
    t=j/8*2-1; w=.21*(1-abs(t)**2.6); 
    for q in range(7): a=math.pi*q/6; v.append((t*.62,-math.cos(a)*w,.12-math.sin(a)*.17*(1-.5*abs(t)**3)+.05*t*t))
for j in range(8):
    for q in range(6): f.append((j*7+q,(j+1)*7+q,(j+1)*7+q+1,j*7+q+1))
b=add(obj('boat',v,f,plaster,True)); b.modifiers.new('s','SOLIDIFY').thickness=.025; b.location=(2.35,-10.2,0); b.rotation_euler[2]=1.35
for t in(-.2,.2): o=box((2.35+t*math.cos(1.35),-10.2+t*math.sin(1.35),.08),(.1,.36,.02),wood,1.35)
lamps([(.5,-6.9),(1.15,-5.6),(-.25,-4.9),(.4,-3.6),(2.4,-1.75),(-2.3,-1.35),(-3.2,-2.75),(3.5,-2.1),(1.4,1.1),(2.4,2.3),(-1.0,1.2),(-2.6,1.75),(.95,2.0),(-.9,3.2)])
# ------------------------------------------------------------ trees and rocks
pine=[mat('pine%d'%k,c,.9,0,6,.45) for k,c in enumerate([(.030,.058,.022),(.042,.070,.024),(.028,.050,.026)])]; broad=[mat('broad%d'%k,c,.9,0,5,.45) for k,c in enumerate([(.075,.105,.022),(.11,.115,.026),(.055,.088,.022)])]; bark=mat('bark',(.075,.048,.03),.95,0,20); rk=mat('rk',(.21,.18,.155),.95,.8,5,.6)
def pine_at(x,y,z,s):
    n=11; v=[];f=[]; layers=6; phase=random.random()*9
    for k in range(layers):
        t=k/layers; r=s*.27*(1-t)**.85+.012; z0=s*(.16+.80*t); zt=z0+s*.27*(1-t*.45); base=len(v); v.append((0,0,zt))
        for q in range(n*2): a=math.pi*q/n+phase+k; rr=r*(1 if q%2 else .58)*random.uniform(.82,1.15); v.append((math.cos(a)*rr,math.sin(a)*rr,z0-(.05*s if q%2 else -.02*s)*random.uniform(.6,1.3)))
        rim=v[base+1:]; low=len(v); v+=rim; v.append((0,0,z0+s*.07)); m=len(v)-1   # the underside gets its own points, so its shade stays there
        for q in range(n*2): f.append((base,base+1+q,base+1+(q+1)%(n*2))); f.append((m,low+(q+1)%(n*2),low+q))
    o=add(obj('p',v,f,random.choice(pine)),PLANTS); o.location=(x,y,z); cyl((x,y,z-.05),s*.022,s*.3,bark,5,where=PLANTS)
def broad_at(x,y,z,s):
    cyl((x,y,z-.05),s*.035,s*.45,bark,5,s*.02,where=PLANTS); m=random.choice(broad)
    v=[];f=[]
    for k in range(6):
        a=k*1.26; q=0 if k==0 else .20*s; c=Vector((math.cos(a)*q,math.sin(a)*q,s*(.70 if k==0 else .50+.07*(k%3)))); R=s*(.25 if k==0 else .185)
        for _ in range(95 if k==0 else 62):
            d=Vector((random.gauss(0,1),random.gauss(0,1),random.gauss(.25,1))).normalized(); p=c+d*R*random.uniform(.62,1.08); w=s*random.uniform(.030,.058)
            nrm=(d+Vector((random.uniform(-.6,.6),random.uniform(-.6,.6),random.uniform(-.2,.8)))).normalized(); u=nrm.orthogonal().normalized(); u.rotate(Matrix.Rotation(random.random()*6.28,3,nrm)); r=nrm.cross(u); n0=len(v)
            v+=[p-u*w*1.5,p+r*w*.8,p+u*w*1.5-nrm*w*.5,p-r*w*.8]; f.append((n0+3,n0+2,n0+1,n0))
    o=add(obj('l',v,f,m),PLANTS); o.location=(x,y,z)
    bm=bmesh.new()
    for k in range(6):
        a=k*1.26; q=0 if k==0 else .20*s; g=bmesh.ops.create_icosphere(bm,subdivisions=1,radius=s*(.21 if k==0 else .15)); bmesh.ops.translate(bm,verts=g['verts'],vec=(math.cos(a)*q,math.sin(a)*q,s*(.70 if k==0 else .50+.07*(k%3))))
    me=bpy.data.meshes.new('k'); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new('k',me); S.collection.objects.link(o); me.materials.append(broad[2]); o.location=(x,y,z); add(o,PLANTS)
def rock_at(x,y,z,s):
    bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=2,radius=s); sd=random.random()*50
    for w in bm.verts: k=1+.7*noise.noise(w.co*(1.6/s)+Vector((sd,0,0))); w.co=Vector((w.co.x*k*1.2,w.co.y*k,w.co.z*k*.75))
    me=bpy.data.meshes.new('r'); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new('r',me); S.collection.objects.link(o); me.materials.append(rk); o.location=(x,y,z); o.rotation_euler[2]=sd; add(o,PLANTS)
def free(x,y,pad): return all(math.hypot(x-a,y-b)>r*1.02+pad for a,b,_,r in SITES.values()) and float(np.sqrt(((PP-(x,y))**2).sum(1).min()))>.32+pad*.4
spots=[]; tries=0
while len(spots)<175 and tries<9000:
    tries+=1; a=random.uniform(0,2*math.pi); r=11*math.sqrt(random.random()); x,y=math.cos(a)*r,math.sin(a)*r
    if r>shore(a)-.9 or not free(x,y,.12): continue
    if abs(x-.3)<1.5 and -8.8<y<-2.2: continue          # keep the walk up to the plaza open
    if 2.6<x<6.6 and -7.4<y<-4.6: continue
    if -7<x<-3.4 and -7.2<y<-5: continue
    h=ground(x,y); sl=math.hypot(ground(x+.1,y)-h,ground(x,y+.1)-h)/.1
    if h<.45 or sl>1.15 or fbm(x,y,3,.33,77)<-.12: continue
    if any((x-p)**2+(y-q)**2<.17 for p,q in spots): continue
    spots.append((x,y)); (pine_at if h>1.5 or fbm(x,y,2,.4,5)>.02 else broad_at)(x,y,h,random.uniform(.75,1.35)*(1 if h<2.6 else .75))
for _ in range(1500):
    if len([o for o in PLANTS if o.name.startswith('r')])>75: break
    a=random.uniform(0,2*math.pi); r=shore(a)+random.uniform(-1.3,.75); x,y=math.cos(a)*r,math.sin(a)*r
    if abs(x-1.4)<1.3 and y<-7: continue
    if not free(x,y,0): continue
    rock_at(x,y,ground(x,y),random.choice([.08,.12,.17,.26,.38]))
print('trees',len(spots),'plants',len(PLANTS),'build',len(BUILD),flush=True)
def join(objs,name):
    dg=bpy.context.evaluated_depsgraph_get()
    for o in objs:
        if o.modifiers: me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data=me
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join(); o=objs[0]; o.name=name; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True); return o
build=join(BUILD,'build'); plants=join(PLANTS,'plants')
# ------------------------------------------------------------ light
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; nt=w.node_tree; bg=nt.nodes['Background']; tc=nt.nodes.new('ShaderNodeTexCoord'); sp=nt.nodes.new('ShaderNodeSeparateXYZ'); rp=nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(tc.outputs['Generated'],sp.inputs[0]); mr=nt.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value=-1; nt.links.new(sp.outputs[2],mr.inputs[0]); nt.links.new(mr.outputs[0],rp.inputs[0]); nt.links.new(rp.outputs[0],bg.inputs[0]); rp.color_ramp.elements.new(.6)
sun=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); S.collection.objects.link(sun)
holo=bpy.data.objects.new('holo',bpy.data.lights.new('holo','POINT')); S.collection.objects.link(holo); holo.location=(px,py,z+1.5+.4); holo.data.color=(.2,.78,1); holo.data.shadow_soft_size=.5
sea=obj('sea',[(-80,-80,0),(80,-80,0),(80,80,0),(-80,80,0)],[(0,1,2,3)],mat('sea',(.012,.035,.05),.08))
def light(when):
    day=when=='day'; e=rp.color_ramp.elements
    for k,(p,c) in enumerate([(.5,(.95,.50,.27)),(.62,(.42,.40,.50)),(1,(.10,.20,.42))] if day else [(.5,(.045,.075,.15)),(.62,(.022,.040,.095)),(1,(.010,.018,.052))]): e[k].position=p; e[k].color=(*c,1)
    bg.inputs[1].default_value=1.25 if day else 1.5
    sun.data.energy=8.5 if day else .55; sun.data.color=(1,.63,.34) if day else (.55,.70,1); sun.data.angle=.02 if day else .03
    sun.rotation_euler=(math.radians(71),0,math.radians(-52)) if day else (math.radians(48),0,math.radians(38))
    holo.data.energy=0 if day else 26
    for s,a,b in glow: s.default_value=a if day else b
def tone(c):
    c=np.maximum(c,0); a=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); a=np.clip(a,0,1); return np.where(a<.0031308,a*12.92,1.055*a**(1/2.4)-.055)
if MODE=='preview':
    cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera=cam; cam.data.lens=38
    S.cycles.samples=24; S.cycles.use_denoising=True; S.render.resolution_x=800; S.render.resolution_y=450; S.view_settings.view_transform='AgX'
    shots={'day':[((6,-31,9),(0,0,1.2))],'night':[((6,-31,9),(0,0,1.2)),((1.5,-7.5,3),(0,-1,1.7))]} if len(sys.argv)<3 else {'night':[((1.0,-8.2,2.6),(0,-1,1.7))],'day':[((6,-31,9),(0,0,1.2)),((9.5,-9,3.6),(5.2,-2.6,1.8)),((-9.5,-9,3.6),(-5.2,-3,1.2)),((9,-4.6,5),(5,3.4,2.7)),((-3,-3.4,6),(-1.6,5,4.2))]}
    k=0
    for when,cams in shots.items():
        light(when)
        for c,t in cams:
            cam.location=c; cam.rotation_euler=(Vector(t)-Vector(c)).to_track_quat('-Z','Y').to_euler(); S.render.filepath=f'{OUT}p{k}.png'; bpy.ops.render.render(write_still=True); k+=1
    sys.exit()
bpy.ops.wm.save_as_mainfile(filepath=OUT+'isle.blend')
exec(open(HERE+({'crops':'crops.py','rock':'rock.py','places':'places.py','falls':'falls.py'}.get(MODE,'bake.py'))).read())
