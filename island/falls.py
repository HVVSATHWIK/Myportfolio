"""The waterfall on the plaza: a cliff, its pool and the paving round it. Run with: python build.py falls [look|<spp>]"""
import bmesh as _b, time
from skimage import measure
from scipy.ndimage import gaussian_filter
PX,PY,PZ=SITES['plaza'][:3]
# the old plaza leaves the buildings
old=build.data; cen=np.array([p.center for p in old.polygons]); gone_=(np.hypot(cen[:,0]-PX,cen[:,1]-PY)<1.68)&(cen[:,2]>PZ-.12)&(cen[:,2]<PZ+.42)
old.calc_loop_triangles(); np.save(OUT+'falls_mask.npy',np.array([gone_[t.polygon_index] for t in old.loop_triangles])); print('old plaza faces',gone_.sum(),flush=True)
bm=_b.new(); bm.from_mesh(old); bm.faces.ensure_lookup_table(); _b.ops.delete(bm,geom=[bm.faces[i] for i in np.nonzero(gone_)[0]],context='FACES'); bm.to_mesh(old); bm.free()
# ---- the rock, as a solid field turned into a surface
st=.042; gx=np.arange(-2.15,2.15,st); gy=np.arange(-1.55,1.45,st); gz=np.arange(-.30,3.75,st); X_,Y_,Z_=np.meshgrid(gx,gy,gz,indexing='ij'); rg=np.random.default_rng(12)
def cloud(s): a=gaussian_filter(rg.normal(size=X_.shape),s,mode='wrap'); return a/a.std()
smx=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def rbox(cx,cy,cz,hx,hy,hz,r): q=np.stack([np.abs(X_-cx)-hx+r,np.abs(Y_-cy)-hy+r,np.abs(Z_-cz)-hz+r]); return np.linalg.norm(np.maximum(q,0),axis=0)+np.minimum(q.max(0),0)-r
def su(a,b,k=.10): h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
taper=1+.10*Z_
body=rbox(0,.34,1.35,1.30,.36,1.62,.12); left=rbox(-1.44,.10,1.10,.27,.58,1.55,.12); right=rbox(1.46,.12,1.22,.25,.56,1.60,.12); f=su(body,su(left,right))
f=su(f,rbox(0,.10,3.00,1.55,.50,.26,.08),.06); f=su(f,rbox(-.95,.45,3.10,.62,.40,.28,.12)); f=su(f,rbox(.85,.55,3.18,.55,.32,.30,.12))
f=su(f,rbox(-1.62,.05,.35,.36,.62,.62,.15)); f=su(f,rbox(1.66,.10,.42,.32,.60,.70,.15)); f=su(f,rbox(-.1,.80,1.2,1.3,.34,1.5,.2))
for cx,cy,cz,r in((-1.52,-.62,.12,.30),(1.55,-.55,.10,.27),(-1.22,-.98,.05,.17),(1.86,.1,.05,.26),(-1.9,.25,.08,.30),(.5,1.2,.1,.36),(-.8,1.25,.06,.30),(-.62,-.05,.10,.20),(.72,-.10,.08,.16)): f=su(f,np.sqrt((X_-cx)**2+(Y_-cy)**2+((Z_-cz)*1.25)**2)-r,.05)
slot=np.maximum(np.maximum(np.abs(X_)-1.20,Z_-2.86),2.70-Z_); slot=np.maximum(slot,Y_-.16); f=np.maximum(f,-slot)                             # the channel the water runs through
n1,n2=cloud((9,9,6)),cloud((3.2,3.2,2.4)); strata=Z_*5.2+.55*X_*.6+.6*cloud((12,12,8)); layer=np.sin(strata*2*np.pi*.5); step=np.tanh(layer*3); crack=np.exp(-(cloud((5,5,10))/.16)**2)
keep=smx(.0,.12,np.abs(Z_-2.90)); calm=1-.65*smx(2.5,3.0,Z_); f=f-.055*n1*keep*calm-.016*n2*keep-.045*step*keep*calm+.050*crack*keep*calm
f=np.maximum(f,-(np.maximum(np.maximum(np.abs(X_)-1.27,Z_-2.66),np.maximum(-.02-Y_ -9,Y_-(.02+.05*n1)))))                                     # behind the curtain it stays clear
rim=np.abs(np.hypot(X_/1.42,(Y_+.30)/.98)-1)*1.15-.085+.018*n2+.01*n1; rim=np.maximum(rim,Z_-.225-.02*n2); rim=np.maximum(rim,Y_-.05); f=np.minimum(f,rim)
f[:, :, 0]=1
from scipy.ndimage import label
lb,_n=label(f<0); big=np.argmax(np.bincount(lb.ravel())[1:])+1; f=np.where((lb>0)&(lb!=big)&(Z_>.4),.05,f)          # no loose chips in the air
v,fc,_,_=measure.marching_cubes(f,0,spacing=(st,)*3); v+=[gx[0],gy[0],gz[0]]
rock_m=bpy.data.materials.new('falls'); rock_m.use_nodes=True; nt=rock_m.node_tree; n=nt.nodes; k=nt.links; bs=n['Principled BSDF']; bs.inputs['Roughness'].default_value=.85; at=n.new('ShaderNodeAttribute'); at.attribute_name='albedo'; k.new(at.outputs['Color'],bs.inputs['Base Color'])
rk=obj('cliff',[tuple(p) for p in v],[tuple(map(int,q[::-1])) for q in fc],rock_m); m=rk.modifiers.new('d','DECIMATE'); m.ratio=min(1,11000/len(fc)); 
dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(rk.evaluated_get(dg)); rk.modifiers.clear(); rk.data=me; me.materials.clear(); me.materials.append(rock_m)
me.update(); 
if sum(p.normal.z*p.area for p in me.polygons if p.center.z>3.1)<0: me.flip_normals()
def paint(me,fn):
    a=me.color_attributes.get('albedo') or me.color_attributes.new('albedo','FLOAT_COLOR','CORNER'); nr=[c.vector for c in me.corner_normals]; out=np.empty((len(me.loops),4),np.float32)
    for l in me.loops: c=me.vertices[l.vertex_index].co; out[l.index]=(*fn(c,nr[l.index]),1)
    a.data.foreach_set('color',out.ravel())
N3=lambda c,s,o=0:noise.noise(Vector((c.x*s+o,c.y*s,c.z*s)))
def rockc(c,nn):
    t=.5+.5*N3(c,1.6); u=.5+.5*N3(c,5,3); a=Vector((.33,.285,.235)).lerp(Vector((.205,.185,.170)),max(0,min(1,t*1.2-.1))); a*=.80+.40*u; moss=max(0,min(1,(nn.z-.45)*2.2))*max(0,min(1,.55+1.6*N3(c,2.3,9)))*(c.z>.24); a=a.lerp(Vector((.095,.125,.032))*(.8+.5*u),moss*.85)
    wet=(abs(c.x)<1.36)*max(0,min(1,(.30-c.y)*3))*(c.z<2.9)*(c.z>.2); a*=1-.66*wet; return a
for p in me.polygons: p.use_smooth=False
paint(me,rockc)
# paving, as before but without the pedestal, and with a dark pool floor
parts=[rk]; keep_=len(BUILD); 
def disc(r0,r1,z0,z1,col,seg=64):
    a=[2*math.pi*i/seg for i in range(seg)]; vv=[(math.cos(t)*r,math.sin(t)*r,z) for r,z in((r1,z0),(r1,z1),(r0,z1)) for t in a]; ff=[]
    for r in range(2):
        for i in range(seg): j=(i+1)%seg; ff.append((r*seg+i,r*seg+j,(r+1)*seg+j,(r+1)*seg+i))
    if r0<.01: pass
    o=obj('disc',vv,ff,rock_m); paint(o.data,lambda c,nn:Vector(col)*(.86+.28*(.5+.5*N3(c,3)))*(.93+.07*(math.sin(math.atan2(c.y,c.x)*28)>-.93))); return o
parts+=[disc(1.30,1.62,-.05,.04,(.52,.48,.42)),disc(.02,1.30,.04,.085,(.66,.62,.55))]
fl=obj('floor',[(math.cos(t)*1.36*1,-.30+min(0,math.sin(t))*.93,.095) for t in np.linspace(math.pi,2*math.pi,33)]+[(1.3,.0,.095),(-1.3,.0,.095)],[tuple(range(35))],rock_m); paint(fl.data,lambda c,nn:(.05,.085,.095)); parts.append(fl)
for i in range(12):
    a=i/12*2*math.pi+math.radians(15)
    if -math.pi*.93<math.atan2(math.sin(a),math.cos(a))<-.07*math.pi or abs(math.cos(a))<.72: continue
    bpy.ops.mesh.primitive_cube_add(size=1,location=(math.cos(a)*1.45,math.sin(a)*1.45,.12)); o=bpy.context.object; o.scale=(.10,.20,.16); o.rotation_euler=(0,0,a); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True); o.data.materials.append(rock_m); paint(o.data,lambda c,nn:(.30,.27,.24)); parts.append(o)
falls=join(parts,'falls'); falls.location=(PX,PY,PZ); bpy.ops.object.select_all(action='DESELECT'); falls.select_set(True); bpy.context.view_layer.objects.active=falls; bpy.ops.object.transform_apply(location=True,rotation=False,scale=False); print('waterfall',len(falls.data.polygons),'faces',flush=True)
bpy.data.objects.remove(holo); under=[]
for x,y,z_,e,c in((-.7,-.85,.32,5.0,(.35,.80,1)),(.7,-.85,.32,5.0,(.35,.80,1)),(0,-.95,.40,5.0,(.45,.86,1)),(0,-.55,1.7,3.5,(.55,.88,1))):
    l=bpy.data.lights.new('u','POINT'); l.energy=e; l.color=c; l.shadow_soft_size=.18; q=bpy.data.objects.new('u',l); S.collection.objects.link(q); q.location=(PX+x,PY+y,PZ+z_); under.append(q)
class _H:                                              # stands in for the old hologram lamp, which light() still sets
    class data: energy=0
holo=_H
def when_(w_):
    light(w_)
    for q in under: q.hide_render=w_=='day'
if len(sys.argv)>2 and sys.argv[2]=='look':
    cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera=cam; cam.data.lens=38; S.cycles.samples=20; S.cycles.use_denoising=True; S.render.resolution_x=760; S.render.resolution_y=560; S.view_settings.view_transform='AgX'; S.view_settings.exposure=.5
    for i,(w_,c,t) in enumerate((('day',(1.6,-8.2,3.0),(0,-1,2.5)),('night',(1.0,-7.2,2.0),(0,-1,2.5)),('day',(5.5,3.0,3.6),(0,-1,2.3)))): when_(w_); cam.location=c; cam.rotation_euler=(Vector(t)-Vector(c)).to_track_quat('-Z','Y').to_euler(); S.render.filepath=f'{OUT}f{i}.png'; bpy.ops.render.render(write_still=True)
    sys.exit()
spp=int(sys.argv[2]) if len(sys.argv)>2 else 56
src=open(HERE+'bake.py').read(); exec(src[:src.index('bpy.ops.object.select_all')]); exec(src[src.index('def bake_tex'):src.index('def bake_vert')]); exec(src[src.index('def export'):src.index('for o,n in((terrain')])
bpy.ops.object.select_all(action='DESELECT'); falls.select_set(True); bpy.context.view_layer.objects.active=falls
while falls.data.uv_layers: falls.data.uv_layers.remove(falls.data.uv_layers[0])
falls.data.uv_layers.new(name='UV'); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15,island_margin=.003,area_weight=0,scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT'); export(falls,'falls')
for w_ in('day','night'): when_(w_); bake_tex(falls,'falls_'+w_,1024,spp*2)
print('FALLS',flush=True); export(terrain,'terrain')
for w_ in('day','night'): when_(w_); bake_tex(terrain,'terrain_'+w_,2048,spp)
print('DONE',flush=True)
