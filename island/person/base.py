import os, sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; sys.path.insert(0,HERE); os.chdir(HERE)
from rend import *; from mh import *
V,VT,F,FT,G=person(); keep=[i for i,g in enumerate(G) if g=='body' and V[F[i]][:,1].min()>5.9]; eyes=[i for i,g in enumerate(G) if g in('helper-l-eye','helper-r-eye')]
S=fresh(); mesh('h',V,[F[i] for i in keep]); mesh('e',V,[F[i] for i in eyes],col=(.75,.72,.70)); 
i=np.unique(sum([F[i] for i in eyes],[])); from numpy import array
for s in(-1,1): 
    e=V[i][V[i][:,0]*s>0]; c=e.mean(0); fr=e[:,2].max(); bpy.ops.mesh.primitive_uv_sphere_add(radius=.075,location=(c[0],-fr+.06,c[1])); m=bpy.data.materials.new('p'); m.use_nodes=True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.03,.02,.015,1); bpy.context.object.data.materials.append(m)
shoot(HERE+'base0.png',(0,7.9,0),3.2,w=700,h=900); shoot(HERE+'base1.png',(0,7.9,0),3.2,yaw=1.2,w=700,h=900)
