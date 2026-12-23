"""Grows real leaves where the plain crop shapes stood, and bakes only them. Run with: python build.py crops"""
import time
ci=[k for k,m in enumerate(build.data.materials) if m.name.startswith('crop')][0]; me=build.data; me.calc_loop_triangles()
mask=np.array([t.material_index==ci for t in me.loop_triangles]); np.save(OUT+'crop_mask.npy',mask); print('crop triangles',mask.sum(),'of',len(mask))
VV=np.array([v.co for v in me.vertices]); link={}
for p in me.polygons:                                   # every old crop is its own little piece
    if p.material_index==ci and len(p.vertices)>4: link[min(p.vertices)]=len(p.vertices)
rng=random.Random(8); V=[];F=[];C=[]
def leaf_(c,az,L,w,rise,droop,tint):
    b=len(V); ca,sa=math.cos(az),math.sin(az)
    for t,k in((0,.16),(.38,1),(.74,.72)):
        r=L*t; z=L*(rise*t-droop*t*t)
        for s in(-1,0,1):
            V.append((c[0]+ca*r-sa*s*w*k,c[1]+sa*r+ca*s*w*k,c[2]+z+(.34*w*k if s else 0)+rng.uniform(-.08,.08)*w)); g=(.16,.30,.075) if s==0 else (.075,.20,.028); q=(.55+.55*t)*tint; C.append((g[0]*q*(1+.25*t),g[1]*q,g[2]*q))
    V.append((c[0]+ca*L,c[1]+sa*L,c[2]+L*(rise-droop))); C.append((.15*tint,.27*tint,.05*tint))
    for k in(0,3): F.extend([(b+k,b+k+3,b+k+4,b+k+1),(b+k+1,b+k+4,b+k+5,b+k+2)])
    F.extend([(b+6,b+9,b+7),(b+7,b+9,b+8)])
def fruit(c,r):
    b=len(V); V.extend([(c[0]+x*r,c[1]+y*r,c[2]+z*r) for x,y,z in((1,0,0),(0,1,0),(-1,0,0),(0,-1,0),(0,0,1),(0,0,-1))]); C.extend([(.62,.055,.02)]*6)
    for k in range(4): F.extend([(b+k,b+(k+1)%4,b+4),(b+(k+1)%4,b+k,b+5)])
for top,n in sorted(link.items()):                      # `top` is the first point of the upper ring, so the lower ring is just before it
    lo=VV[top-n:top]; hi=VV[top:top+n]; c=lo.mean(0); R=np.linalg.norm(hi-hi.mean(0),axis=1).mean(); H=np.linalg.norm(hi.mean(0)-c); tint=rng.uniform(.8,1.2); a0=rng.uniform(0,6.3)
    if n==6:                                            # greenhouse: tall and bushy, some with fruit
        for k in range(13): h=k/12; leaf_((c[0],c[1],c[2]+H*(.10+.72*h)),a0+k*2.4,R*rng.uniform(1.5,1.9)*(1.12-.45*h),R*rng.uniform(.36,.46),.55+.75*h,.65+.2*h,tint*(.8+.35*h))
        if rng.random()<.4:
            for k in range(3): a=rng.uniform(0,6.3); fruit((c[0]+math.cos(a)*R*.85,c[1]+math.sin(a)*R*.85,c[2]+H*rng.uniform(.3,.75)),R*.17)
    else:                                               # field: low leafy rosettes
        for k in range(8): h=k/7; leaf_((c[0],c[1],c[2]+.004),a0+k*2.4,R*rng.uniform(1.55,1.95)*(1.08-.35*h),R*rng.uniform(.42,.54),.55+1.15*h,.55+.25*h,tint*(.78+.4*h))
m=bpy.data.materials.new('leafy'); m.use_nodes=True; n=m.node_tree.nodes; at=n.new('ShaderNodeAttribute'); at.attribute_name='tint'; m.node_tree.links.new(at.outputs['Color'],n['Principled BSDF'].inputs['Base Color']); n['Principled BSDF'].inputs['Roughness'].default_value=.75
crops=obj('crops',V,F,m); S.collection.objects.link(crops) if crops.name not in S.collection.objects else None
ca=crops.data.color_attributes.new('tint','FLOAT_COLOR','POINT'); ca.data.foreach_set('color',np.concatenate([np.array(C),np.ones((len(C),1))],1).astype(np.float32).ravel())
for p in crops.data.polygons: p.use_smooth=True
bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index==ci],context='FACES'); bm.to_mesh(me); bm.free()
print('plants',len(link),'faces',len(F),'up',np.mean([p.normal.z for p in crops.data.polygons]),flush=True)
src=open(HERE+'bake.py').read()
exec(src[src.index('S.cycles.use_adaptive'):src.index('# flat map')]); exec(src[src.index('def bake_vert'):src.index("for o,n in((terrain")]); export(crops,'crops')
if len(sys.argv)>2 and sys.argv[2]=='look':
    cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera=cam; cam.data.lens=50; S.cycles.samples=20; S.render.resolution_x=900; S.render.resolution_y=500; S.view_settings.view_transform='AgX'; light('day')
    cam.location=(-8.2,-7.2,2.9); cam.rotation_euler=(Vector((-5.2,-3.6,1.2))-cam.location).to_track_quat('-Z','Y').to_euler(); S.render.filepath=OUT+'crops.png'; bpy.ops.render.render(write_still=True); sys.exit()
for when in('day','night'): light(when); bake_vert(crops,'crops_'+when,160)
print('DONE',flush=True)
