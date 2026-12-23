import time
S.cycles.use_adaptive_sampling=False; S.cycles.max_bounces=4; S.cycles.use_denoising=True
B=S.render.bake; B.use_pass_direct=B.use_pass_indirect=True; B.use_pass_glossy=False; B.use_pass_transmission=False; B.use_pass_emit=True; B.use_pass_diffuse=True; B.use_clear=True
# flat map for the ground, spread a little by height so cliffs get their share
me=terrain.data; uv=me.uv_layers.new(name='UV').data
co=np.array([v.co for v in me.vertices]); rr=np.hypot(co[:,0],co[:,1]); k=(rr+np.where(rr>7,(1.2-co[:,2]).clip(-.5,2.0),0)*.35)/np.maximum(rr,1e-6); P=co[:,:2]*k[:,None]; ext=np.abs(P).max()*1.01; P=P/(2*ext)+.5
for l in me.loops: uv[l.index].uv=P[l.vertex_index]
bpy.ops.object.select_all(action='DESELECT'); build.select_set(True); bpy.context.view_layer.objects.active=build
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15,island_margin=.0008,area_weight=0,correct_aspect=True,scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
print('faces',len(terrain.data.polygons),len(build.data.polygons),len(plants.data.polygons),flush=True)
def bake_tex(o,name,size,spp):
    t0=time.time(); im=bpy.data.images.new(name,size,size,float_buffer=True); im.colorspace_settings.name='Linear Rec.709'
    for m in o.data.materials:
        n=m.node_tree.nodes; x=n.get('BAKE') or n.new('ShaderNodeTexImage'); x.name='BAKE'; x.image=im; n.active=x
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; S.cycles.samples=spp
    B.target='IMAGE_TEXTURES'; B.margin=6; bpy.ops.object.bake(type='COMBINED')
    a=np.empty(size*size*4,np.float32); im.pixels.foreach_get(a); np.save(OUT+name+'.npy',a.reshape(size,size,4)[::-1]); print(name,round(time.time()-t0),'s',flush=True)
def bake_vert(o,name,spp):
    t0=time.time(); at=o.data.color_attributes.get(name) or o.data.color_attributes.new(name,'FLOAT_COLOR','CORNER'); o.data.color_attributes.active_color=at; o.data.color_attributes.render_color_index=list(o.data.color_attributes).index(at)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; S.cycles.samples=spp; B.target='VERTEX_COLORS'; bpy.ops.object.bake(type='COMBINED')
    a=np.empty(len(at.data)*4,np.float32); at.data.foreach_get('color',a); a=a.reshape(-1,4)[:,:3]; V=np.empty(len(a),np.int32); o.data.loops.foreach_get('vertex_index',V); n=len(o.data.vertices)
    p=np.stack([np.bincount(V,a[:,k],n)/np.maximum(np.bincount(V,minlength=n),1) for k in range(3)],1); np.save(OUT+name+'.npy',p); print('zero',(p.sum(1)<1e-6).mean(),'mean',p.mean(),'p50/90',np.percentile(p.sum(1),[50,90])); print(name,round(time.time()-t0),'s',flush=True)
def export(o,name):
    m=o.data; m.calc_loop_triangles(); L=np.empty(len(m.loop_triangles)*3,np.int32); m.loop_triangles.foreach_get('loops',L); V=np.empty(len(m.loops),np.int32); m.loops.foreach_get('vertex_index',V)
    c=np.empty(len(m.vertices)*3,np.float32); m.vertices.foreach_get('co',c); d={'co':c.reshape(-1,3),'tri_loop':L.reshape(-1,3),'loop_vert':V}
    if m.uv_layers: u=np.empty(len(m.loops)*2,np.float32); m.uv_layers[0].data.foreach_get('uv',u); d['uv']=u.reshape(-1,2)
    np.savez(OUT+name+'.npz',**d)
for o,n in((terrain,'terrain'),(build,'build'),(plants,'plants')): export(o,n)
json.dump({'sites':{k:(v[0],v[1],v[2]) for k,v in SITES.items()}},open(OUT+'sites.json','w'))
q=float(sys.argv[2]) if len(sys.argv)>2 else 1
for when in('day','night'):
    light(when); bake_vert(plants,'plants_'+when,int(160*q)); bake_tex(terrain,'terrain_'+when,int(2048*min(1,q*2)),int(64*q)); bake_tex(build,'build_'+when,int(2048*min(1,q*2)),int(80*q))
print('DONE',flush=True)
