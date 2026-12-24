"""Small preview renderer: head or body, from given angles."""
import bpy, numpy as np, math
from mathutils import Vector
def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; S.render.engine='CYCLES'; S.cycles.samples=12; S.cycles.use_denoising=True; S.render.threads_mode='FIXED'; S.render.threads=2
    w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.75,.8,.9,1); w.node_tree.nodes['Background'].inputs[1].default_value=.75
    S.view_settings.view_transform='Standard'; l=bpy.data.lights.new('s','SUN'); l.energy=2.2; l.angle=.2; o=bpy.data.objects.new('s',l); o.rotation_euler=(math.radians(50),0,math.radians(-35)); S.collection.objects.link(o); return S
def mesh(name,V,F,uv=None,img=None,col=(.5,.33,.24),smooth=True,vcol=None,rough=.6):       # MakeHuman is y up, facing z; here z up, facing -y
    me=bpy.data.meshes.new(name); W=np.stack([V[:,0],-V[:,2],V[:,1]],1); me.from_pydata(W.tolist(),[],[list(map(int,f)) for f in F]); o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o)
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough
    if uv is not None:
        u=me.uv_layers.new(name='u'); u.data.foreach_set('uv',np.asarray(uv,np.float32).ravel()); t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(img,check_existing=False); m.node_tree.links.new(t.outputs[0],b.inputs['Base Color'])
    if vcol is not None:
        a=me.color_attributes.new('c','FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.concatenate([vcol,np.ones((len(vcol),1))],1).astype(np.float32).ravel()); t=m.node_tree.nodes.new('ShaderNodeVertexColor'); t.layer_name='c'; m.node_tree.links.new(t.outputs[0],b.inputs['Base Color'])
    me.materials.append(m); return o
def shoot(path,at,size,yaw=0,pitch=0,w=600,h=760,ortho=True,dist=60):
    S=bpy.context.scene; c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); S.collection.objects.link(o); at=Vector((at[0],-at[2],at[1])); d=Vector((math.sin(yaw)*math.cos(pitch),-math.cos(yaw)*math.cos(pitch),math.sin(pitch)))
    if ortho: c.type='ORTHO'; c.ortho_scale=size
    else: c.lens=50; dist=size*1.6
    c.clip_end=500; o.location=at+d*dist; o.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler(); S.camera=o; S.render.resolution_x=w; S.render.resolution_y=h; S.render.filepath=path; bpy.ops.render.render(write_still=True)
