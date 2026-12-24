"""Poses the body and tailors the clothes: olive jacket, white tee, dark trousers, white sneakers. Writes parts.npz"""
import os, sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; sys.path.insert(0,HERE); os.chdir(HERE)
from rend import *; from mh import *; import json, bmesh
from mathutils import Matrix, noise
from scipy.spatial import cKDTree, ConvexHull
V,VT,F,FT,G=person(); V=np.load('head.npz')['V']; W=json.load(open(D+'rigs/default_weights.mhw'))['weights']; NV=len(V)
names={'shoulder01':'U','upperarm01':'U','upperarm02':'U','lowerarm01':'A','lowerarm02':'A','upperleg01':'T','upperleg02':'T','lowerleg01':'S','lowerleg02':'S','foot':'S'}
B={}
for b,l in W.items():
    base,side=(b.split('.')+[''])[:2]; k=names.get(base)
    if k: k+=side
    elif base[:6]=='finger' or base[:4]in('meta','wris'): k='A'+side
    elif base[:3]=='toe': k='S'+side
    elif base in('neck02','neck03','head','jaw','eye','special04','special05')or base[:4]in('levа','leva','ocul','orbi','oris','riso','tong')or base=='special04': k='head'
    else: k='body'
    a=B.setdefault(k,np.zeros(NV))
    for i,w in l: a[i]+=w
tot=sum(B.values()); lost=tot<1e-6; B['body'][lost&(V[:,1]<6.4)]=1; B['head'][lost&(V[:,1]>=6.4)]=1; tot=sum(B.values()); B={k:v/tot for k,v in B.items()}
J=lambda n:V[np.unique(sum([f for f,q in zip(F,G) if q=='joint-'+n],[]))].mean(0)
def rot(ax,deg): return np.array(Matrix.Rotation(math.radians(deg),3,Vector(ax)))
M={k:(np.eye(3),np.zeros(3)) for k in B}
def about(R,c): return R,c-R@c
def mul(a,b): return a[0]@b[0],a[0]@b[1]+a[1]
for s,q in(('L',1),('R',-1)):
    U=about(rot((0,0,1),-q*29)@rot((1,0,0),4),J('l-shoulder' if q>0 else 'r-shoulder')); el=J('l-elbow' if q>0 else 'r-elbow'); M['U'+s]=U; M['A'+s]=mul(U,about(rot((0,0,1),q*7)@rot((1,0,0),10),el))
    T_=about(rot((0,0,1),-q*4.5)@rot((0,1,0),q*6),J('l-upper-leg' if q>0 else 'r-upper-leg')); M['T'+s]=T_; M['S'+s]=mul(T_,about(rot((0,0,1),q*3.5),J('l-knee' if q>0 else 'r-knee')))
def posed(X,w): return sum(w[k][:,None]*(X@M[k][0].T+M[k][1]) for k in M)
P=posed(V,B); print('height',P[:,1].min(),P[:,1].max()); joints={k:(M['U'+k[-1]] if k[0]=='U' else M['A'+k[-1]]) for k in()}
jo={'neck':[0,6.75,.1],'UL':P[np.unique(sum([f for f,q in zip(F,G) if q=='joint-l-shoulder'],[]))].mean(0).tolist(),'UR':P[np.unique(sum([f for f,q in zip(F,G) if q=='joint-r-shoulder'],[]))].mean(0).tolist(),'AL':(M['UL'][0]@J('l-elbow')+M['UL'][1]).tolist(),'AR':(M['UR'][0]@J('r-elbow')+M['UR'][1]).tolist()}; json.dump(jo,open('joints.json','w')); print(jo)
S=fresh(); tf=[f for f,q in zip(F,G) if q=='helper-tights']; ti=np.unique(sum(tf,[])); back={i:k for k,i in enumerate(ti)}
def garment(name,offset,cut,smooth,sub=1):                            # the body suit, stood off the skin, cut to shape, smoothed
    me=bpy.data.meshes.new(name); me.from_pydata([Vector(p) for p in P[ti]],[],[[back[i] for i in f] for f in tf]); bm=bmesh.new(); bm.from_mesh(me); bm.normal_update()
    if sub: bmesh.ops.subdivide_edges(bm,edges=bm.edges[:],cuts=1,use_grid_fill=True,smooth=.5); bm.normal_update()
    n=[v.normal.copy() for v in bm.verts]
    for v,q in zip(bm.verts,n): v.co+=q*offset(v.co,q)
    for co,no,test in cut:
        ge=[e for e in list(bm.verts)+list(bm.edges)+list(bm.faces) if test is None or test((e.co if isinstance(e,bmesh.types.BMVert) else (e.verts[0].co+e.verts[1].co)/2 if isinstance(e,bmesh.types.BMEdge) else e.calc_center_median()))]; r=bmesh.ops.bisect_plane(bm,geom=ge,plane_co=co,plane_no=no)
    return bm
def finish(bm,keep,smooth,lift=0):
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if not keep(f.calc_center_median(),f.normal)],context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    for _ in range(smooth): bmesh.ops.smooth_vert(bm,verts=[v for v in bm.verts if not v.is_boundary],factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    bm.normal_update(); return bm
def out(bm): bm.verts.index_update(); bmesh.ops.triangulate(bm,faces=bm.faces[:]); bm.normal_update(); return np.array([v.co for v in bm.verts]),np.array([[v.index for v in f.verts] for f in bm.faces]),np.array([v.normal for v in bm.verts])
nz=lambda p,s,o=0:noise.noise(Vector((p[0]*s+o,p[1]*s,p[2]*s)))
arm=lambda p:abs(p[0])>1.72 and p[1]<5.4 and abs(p[0])>1.70+.10*max(0,4.2-p[1])*.6
SX=.52; JH=(6.34,.50,.5); TH=(6.37,.45,.17)
def hole(p,h): return 2 if (p.y-h[0])+h[1]*p.z-h[2]*abs(p.x)<0 else 0
def joff(p,n):
    a=max(0,min(1,(abs(p.x)-1.75)/.3)) if p.y<5.6 else 0; o=.135*(1-a)+.10*a; o+=.10*max(0,min(1,(4.2-p.y)/2.4))*(1-a)
    if a>.5: o+=.055*math.sin(p.y*9+nz(p,1.3)*4)*max(0,1-abs(p.y-2.9)/1.3)+.03*math.sin(p.y*13+p.x*4)*max(0,1-abs(p.y-1.2)/.7)
    else: o+=.05*nz(p,1.1)+.045*math.sin(p.x*3+p.y*2.4+nz(p,.8,5)*3)*max(0,min(1,(4.4-p.y)/1.5))
    return o
isarm=lambda p:abs(p.x)>1.95 or (abs(p.x)>1.72 and p.y<5.2 and p.y>.0 and abs(p.x)>1.62+.13*(5.2-p.y)*.5)
jk=garment('jacket',joff,[((SX,0,0),(1,0,0),lambda p:p.z>0),((-SX,0,0),(1,0,0),lambda p:p.z>0),((0,.72,0),(0,1,0),None),((0,JH[0],0),(-.5,1,JH[1]),lambda p:p.x>=-1e-5),((0,JH[0],0),(.5,1,JH[1]),lambda p:p.x<=1e-5)],0)
jk=finish(jk,lambda p,n:not(abs(p.x)<SX and p.z>.35) and p.y>.72 and hole(p,JH)>1,3)
tee=garment('tee',lambda p,n:.07+.05*max(0,min(1,(3-p.y)/2))+.035*math.sin(p.x*5+p.y*2+nz(p,1)*3)*max(0,min(1,(4.6-p.y)/2)),[((0,.50,0),(0,1,0),None),((0,TH[0],0),(-TH[2],1,TH[1]),lambda p:p.x>=-1e-5),((0,TH[0],0),(TH[2],1,TH[1]),lambda p:p.x<=1e-5)],0); tee=finish(tee,lambda p,n:p.y>.50 and abs(p.x)<1.72 and hole(p,TH)>1 and not(p.y<4.9 and p.y>1.2 and p.z<-.1),4)
def toff(p,n): k=max(0,min(1,(-1-p.y)/4)); return .11+.13*k+.045*math.sin(p.y*7+nz(p,1)*4)*(max(0,1-abs(p.y+3.2)/1.0)+max(0,1-abs(p.y+7.0)/.8))+.03*nz(p,2)
tr=garment('trousers',toff,[((0,-7.62,0),(0,1,0),None)],0); tr=finish(tr,lambda p,n:p.y<1.3 and p.y>-7.62 and abs(p.x)<2.75 and not(abs(p.x)>2.2 and p.y>.2),5)
sh=garment('shoes',lambda p,n:.11,[],0); sh=finish(sh,lambda p,n:p.y<-7.15,9)
def thin(bm,ratio):
    bmesh.ops.triangulate(bm,faces=bm.faces[:]); me=bpy.data.meshes.new('d'); bm.to_mesh(me); o=bpy.data.objects.new('d',me); bpy.context.scene.collection.objects.link(o); m=o.modifiers.new('d','DECIMATE'); m.ratio=ratio; dg=bpy.context.evaluated_depsgraph_get(); b=bmesh.new(); b.from_mesh(o.evaluated_get(dg).to_mesh()); bpy.data.objects.remove(o); b.normal_update(); return b
parts=[]; OL,WH,DK,SN,SO=(.150,.142,.082),(.80,.80,.78),(.030,.036,.050),(.78,.78,.76),(.62,.60,.56)
def add(name,v,f,c,n=None,double=False,t=0):
    c=np.broadcast_to(np.asarray(c,float),(len(v),3)).copy(); parts.append(dict(name=name,v=v,f=f,c=c,double=double))
full=jk; v,f,n=out(thin(jk,.60)); c=np.tile(OL,(len(v),1)); add('jacket',v,f,c)
# collar: from the jacket's neckline, up, folded over and down to two points
bd=[v_ for v_ in full.verts if v_.is_boundary and v_.co.y>5.2 and abs((v_.co.y-JH[0])+JH[1]*v_.co.z-.5*abs(v_.co.x))<.05]; L=np.array([v_.co for v_ in bd]); an=np.arctan2(L[:,0],L[:,2]+.05); an=np.where(an<0,an+2*np.pi,an); o=np.argsort(an); L=L[o]; K=33; ss=np.r_[0,np.cumsum(np.linalg.norm(np.diff(L,axis=0),axis=1))]; ln=np.stack([np.interp(np.linspace(0,ss[-1],K),ss,L[:,k]) for k in range(3)],1); print('neckline',len(L),ln[0],ln[K//2],ln[-1])
rows=[]; cc=np.array([0,6,.08])
for k,p in enumerate(ln):
    r=(p-cc)*[1,0,1]; r/=np.linalg.norm(r); e=abs(k/(K-1)*2-1); fr=max(0,(e-.55)/.45); rows.append([p-r*.02,p+[0,.20-.12*fr,0]+r*.02,p+[0,.23-.14*fr,0]+r*.09,p+[0,.02-.16*fr,.05*fr]+r*(.24+.04*fr),p+[np.sign(p[0])*.34*fr**2,-.22-.42*fr**2,.20*fr]+r*(.40+.10*fr)])
R=np.array(rows); v=R.reshape(-1,3); f=[]
for k in range(K-1):
    for q in range(4): a=k*5+q; f+=[[a,a+1,a+6],[a,a+6,a+5]]
add('collar',v,np.array(f),np.array(OL)*1.12,double=True)
# front edges, pocket flap and buttons sit on the jacket
T=cKDTree(np.array([v_.co for v_ in jk.verts])); JV=np.array([v_.co for v_ in jk.verts]); JN=np.array([v_.normal for v_ in jk.verts])
def on(x,y,up): d=((JV[:,0]-x)**2+(JV[:,1]-y)**2)+(JV[:,2]<.2)*9; i=np.argsort(d)[:4]; w=1/(d[i]+1e-4); w/=w.sum(); n=(JN[i]*w[:,None]).sum(0); n/=np.linalg.norm(n); return np.array([x,y,(JV[i,2]*w).sum()])+n*up
def patch(name,x0,x1,y0,y1,up,c,tip=0,nx=6,ny=5):
    g=[]; 
    for j in range(ny+1):
        for i in range(nx+1): x=x0+(x1-x0)*i/nx; m=1-abs(i/nx*2-1); y=y1+(y0-tip*m-y1)*j/ny; e=min(i,nx-i,ny-j if tip or name=='pocket' else 1,1); g.append(on(x,y,up*(1 if e else .1)))
    f=[]
    for j in range(ny):
        for i in range(nx): a=j*(nx+1)+i; f+=[[a,a+nx+1,a+nx+2],[a,a+nx+2,a+1]]
    add(name,np.array(g),np.array(f),c)
patch('pocket',.86,1.56,2.95,3.95,.035,np.array(OL)*1.03); patch('flap',.83,1.59,3.70,4.02,.075,np.array(OL)*1.16,tip=.10)
for s in(-1,1): patch('band',s*(SX+.0),s*(SX+.17),0.76,5.60,.030,np.array(OL)*1.12,nx=2,ny=26) if s>0 else patch('band',-(SX+.17),-SX,0.76,5.60,.030,np.array(OL)*1.12,nx=2,ny=26)
def button(p,n,r,c): 
    n=n/np.linalg.norm(n); x=np.cross([0,1,0],n); x/=np.linalg.norm(x); y=np.cross(n,x); a=np.arange(10)/10*2*np.pi; ring=lambda R_,h:p+n*h+(np.cos(a)[:,None]*x+np.sin(a)[:,None]*y)*R_; v=np.concatenate([ring(r,.0),ring(r*.95,.03),[p+n*.022]]); f=[]
    for k in range(10): q=(k+1)%10; f+=[[k,q,10+q],[k,10+q,10+k],[10+k,10+q,20]]
    add('button',v,np.array(f),c)
button(on(1.21,3.68,.085),np.array([.12,0,1.]),.055,(.09,.085,.055))
for y in(4.8,3.9,3.0,2.1,1.2): button(on(-(SX+.085),y,.032),np.array([-.05,0,1.]),.045,(.09,.085,.055))
v,f,n=out(thin(tee,.42)); add('tee',v,f,WH); rim=v[(np.abs((v[:,1]-6.0)-.45*(v[:,2]-.3))<.05)]
v,f,n=out(thin(tr,.42)); add('trousers',v,f,DK); v,f,n=out(thin(sh,.42)); add('shoes',v,f,SN)
for s in(-1,1):                                                      # soles
    q=v[(v[:,0]*s>0)&(v[:,1]<-7.75)]; h=q[ConvexHull(q[:,[0,2]]).vertices][:,[0,2]]; c0=h.mean(0); t=np.linspace(0,1,37)[:-1]; hh=np.concatenate([h,h[:1]]); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(hh,axis=0),axis=1))]; h=np.stack([np.interp(t*d[-1],d,hh[:,k]) for k in(0,1)],1); y0=v[:,1].min()-.02; rr=[]
    for g,y in((1.05,y0),(1.085,y0+.05),(1.07,y0+.26),(1.0,y0+.28)): e=c0+(h-c0)*g; rr.append(np.stack([e[:,0],np.full(36,y)+(e[:,1]-c0[1]>1.0)*.04,e[:,1]],1))
    vv=np.concatenate(rr+[[[c0[0],y0,c0[1]]]]); f=[]
    for r in range(3):
        for k in range(36): a,b=r*36+k,r*36+(k+1)%36; f+=[[a,b,b+36],[a,b+36,a+36]]
    f=np.array(f); nn=np.cross(vv[f[:,1]]-vv[f[:,0]],vv[f[:,2]]-vv[f[:,0]]); m=(nn*(vv[f].mean(1)-[c0[0],y0+.1,c0[1]])).sum(1).mean(); f=f if m>0 else f[:,::-1]; add('sole',vv,f,SO)
hand=[f for f,q in zip(F,G) if q=='body' and all(B['AL'][i]+B['AR'][i]>.9 for i in f) and max(P[f][:,1])<J('l-hand')[1]+.9]; tri=np.array([t for f in hand for t in([f[0],f[1],f[2]],[f[0],f[2],f[3]])[:len(f)-2]]); wr=(P[tri][:,:,1].max(1)<1.55); u,iv=np.unique(tri[wr],return_inverse=True); hb=bmesh.new(); hm=bpy.data.meshes.new('h'); hm.from_pydata([Vector(q) for q in P[u]],[],iv.reshape(-1,3).tolist()); hb.from_mesh(hm); v,f,n=out(thin(hb,.36)); add('hands',v,f,(.56*.92,.226*.95,.128))
tights_w=np.stack([B[k][ti] for k in('body','head','UL','AL','UR','AR')],1); tights_w/=np.maximum(tights_w.sum(1,keepdims=True),1e-6); tights_w[tights_w.sum(1)<.5]=[1,0,0,0,0,0]; KT=cKDTree(P[ti])
for p in parts: d,i=KT.query(p['v'],k=4); w=1/(d+1e-3); w/=w.sum(1,keepdims=True); p['w']=(tights_w[i]*w[...,None]).sum(1); p['w']=p['w'] if p['name'] not in('trousers','shoes','sole') else np.tile([1,0,0,0,0,0],(len(p['v']),1)).astype(float)
for p in parts:
    if p['name']=='hands': p['w']=np.stack([0*p['v'][:,0],0*p['v'][:,0],0*p['v'][:,0],(p['v'][:,0]>0)*1.,0*p['v'][:,0],(p['v'][:,0]<0)*1.],1)
import pickle; pickle.dump(parts,open('parts.pkl','wb')); print({p['name']:len(p['f']) for p in parts},sum(len(p['f']) for p in parts))
np.savez('posed.npz',P=P)
for p in parts: mesh(p['name'],p['v'],p['f'],vcol=p['c'],rough=.85)
h=np.load('headuv.npz'); HV=np.load('head.npz')['V']; mesh('h',HV,h['tri'],uv=h['uv'].reshape(-1,2),img=HERE+'head.png',rough=.6)
h=np.load('hair.npz'); c=h['cap']; f=h['f']; o=mesh('hair',h['v'],f[(f<c).all(1)],uv=h['uv'][f[(f<c).all(1)]].reshape(-1,2),img=HERE+'head.png',rough=.7); m=o.data.materials[0]; m.node_tree.links.new([x for x in m.node_tree.nodes if x.type=='TEX_IMAGE'][0].outputs[1],m.node_tree.nodes['Principled BSDF'].inputs['Alpha']); mesh('cap',h['v'],f[(f>=c).all(1)],col=(.007,.006,.006))
for k,(y,at,sz) in enumerate(((.0,(0,.4,0),18.5),(-.7,(0,.4,0),18.5),(3.0,(0,.4,0),18.5),(.35,(0,5.4,0),9))): shoot(fHERE+'b{k}.png',at,sz,yaw=y,w=600,h=900)
