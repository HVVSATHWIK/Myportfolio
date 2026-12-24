"""Works out how much light falls on every wall and street, by day and by night (colour comes from the materials)."""
S.cycles.use_adaptive_sampling=False; S.cycles.use_denoising=True; B=S.render.bake; B.margin=6
only=sys.argv[3].split(',') if len(sys.argv)>3 else [p.name for p in ALL]
def export_place(P):
    o=P.o; me=o.data; me.calc_loop_triangles(); nl=len(me.loops); n=[len(f) for f in P.F]
    V=np.empty(nl,np.int32); me.loops.foreach_get('vertex_index',V); co=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',co); lm=np.empty(nl*2,np.float32); me.uv_layers['light'].data.foreach_get('uv',lm); nr=np.array([v.vector for v in me.corner_normals],np.float32)
    L=np.array([t.loops for t in me.loop_triangles],np.int32); rep=lambda a:np.repeat(np.array(a),n,0)
    np.savez(OUT+'place_'+P.name+'.npz',co=co.reshape(-1,3)[V],light=lm.reshape(-1,2),normal=nr,tri=L,uv=np.concatenate([np.array(u,np.float32) for u in P.UV]),layer=rep(P.layer),tint=rep(P.tint),glow=rep(P.glow),part=rep(P.part))
    json.dump(dict(parts=[p for p in P.parts[1:]],solids=P.solids,uses=P.uses,rot=P.W.to_euler().z,at=list(P.W.translation)),open(OUT+'place_'+P.name+'.json','w'))
IMG=nd.new('ShaderNodeTexImage')
for P in ALL:
    if P.name not in only: continue
    size={'dojo':2048,'dome':1536,'city':2048}[P.name]; o=P.o
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; uv=o.data.uv_layers.new(name='light'); o.data.uv_layers.active=uv
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15,island_margin=.0022,area_weight=0,scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT'); export_place(P)
    for w_ in('day','night'):
        t0=time.time(); when_(w_); im=bpy.data.images.new(P.name+w_,size,size,float_buffer=True); IMG.image=im; nd.active=IMG; S.cycles.samples=int(sys.argv[2]) if len(sys.argv)>2 and sys.argv[2].isdigit() else 40
        bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=6,use_clear=True); a=np.empty(size*size*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(size,size,4)[::-1,:,:3]; np.save(OUT+f'place_{P.name}_{w_}.npy',a); print(P.name,w_,round(time.time()-t0),'s p50/99',np.percentile(a.max(-1),[50,99]).round(2),flush=True)
print('DONE',flush=True)
