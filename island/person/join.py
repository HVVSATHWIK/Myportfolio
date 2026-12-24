"""Joins head, hair, eyes, teeth and clothes into one figure with joints, and writes veer3d.dat + veer3d.webp"""
import os, sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; sys.path.insert(0,HERE); os.chdir(HERE)
import bpy, numpy as np, json, pickle, math, struct, gzip
from mh import *
from mathutils.bvhtree import BVHTree
from mathutils import Vector
from PIL import Image
from scipy.spatial import cKDTree
_,VT,F,FT,G=person(); H=np.load('head.npz'); V=H['V']; Q=H['Q']; jo=json.load(open('joints.json')); W=json.load(open(D+'rigs/default_weights.mhw'))['weights']; NV=len(V)
BONES=['body','head','UL','AL','UR','AR','jaw']; T=112/1024
def bw(n):
    a=np.zeros(NV)
    for i,w in W[n]: a[i]=w
    return a
# jaw: everything below the lips, easing out towards the ears
line=np.poly1d(H['line']); x=np.clip(V[:,0],Q[78,0],Q[308,0]); yy=(Q[13,1]+Q[14,1])/2; lipy=yy+(line(x)-line(0)); base=person()[0]; low=(base[:,1]<line(np.clip(base[:,0],H['B'][78,0],H['B'][308,0]))+.002).astype(float); inmouth=np.abs(V[:,0])<abs(Q[308,0])
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
jaw=np.where(inmouth,low,sm(lipy+.02,lipy-.45,V[:,1])); edge=np.clip(1-(np.abs(V[:,0])-abs(Q[308,0])*.8)/(abs(Q[308,0])*.45),0,1); jaw=np.where(np.abs(V[:,0])>abs(Q[308,0])*.8,edge*np.where(inmouth,low,sm(lipy+.02,lipy-.3,V[:,1]))+(1-edge)*sm(lipy+.05,lipy-.50,V[:,1]),jaw); jaw*=sm(-.15,.75,V[:,2])*sm(6.55,6.85,V[:,1])
headw=sm(6.2,6.95,V[:,1])
lid=np.zeros((NV,3)); [target(lid,f'expression/units/caucasian/eye-{s}-closure.target',1.0) for s in('left','right')]
out=[]                                                               # every piece: v,n,uv,colour,kind,w,lid
def norms(v,f):
    n=np.zeros_like(v); c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); [np.add.at(n,f[:,k],c) for k in range(3)]; return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
def add(v,f,n,uv,c,kind,w,l=None): k=len(v); out.append((v,f,n,uv,np.broadcast_to(c,(k,3)),np.full(k,kind),w,np.zeros((k,3)) if l is None else l))
hw=np.zeros((NV,7)); hw[:,0]=1-headw; hw[:,1]=headw*(1-jaw); hw[:,6]=headw*jaw
h=np.load('headuv.npz'); tri=h['tri']; uv=h['uv'].copy(); bb=BVHTree.FromPolygons([Vector(q) for q in base],tri.tolist()); mouth=np.zeros(NV,bool)      # the inside of the mouth is plain red, not skin
for i in np.nonzero((np.abs(base[:,0])<.55)&(np.abs(base[:,1]-line(np.clip(base[:,0],-.45,.45)))<.45)&(base[:,2]>.3))[0]: q=bb.ray_cast(Vector(base[i])+Vector((0,0,.02)),Vector((0,0,1)))[0]; mouth[i]=q is not None
inner=mouth[tri].sum(1)>=2; print('inside the mouth',inner.sum()); uv[inner]=[2.5*T,.5*T]
hn=norms(V,tri); key=np.concatenate([tri.reshape(-1,1),np.round(uv.reshape(-1,2)*8192)],1); u,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); vi=tri.reshape(-1)[ix]; add(V[vi],inv.reshape(-1,3),hn[vi],uv.reshape(-1,2)[ix],(1,1,1),1,hw[vi],lid[vi])
def grp(name): f=[a for a,b in zip(F,G) if b==name]; return np.array([q for a in f for q in([a[0],a[1],a[2]],[a[0],a[2],a[3]])[:len(a)-2]])
one=np.zeros(7); one[1]=1; jw=np.zeros(7); jw[6]=1
for g,ir in(('helper-l-eye',473),('helper-r-eye',468)):
    t=grp(g); u,iv=np.unique(t,return_inverse=True); P=V[u]; f=iv.reshape(-1,3); add(P,f,norms(P,f),((P[:,:2]-Q[ir,:2])/.20*.5+.5).clip(.02,.98)*T,(1,1,1),3,np.tile(one,(len(u),1)))
for g,w in(('helper-upper-teeth',one),('helper-lower-teeth',jw),('helper-tongue',jw)):
    t=grp(g); u,iv=np.unique(t,return_inverse=True); P=V[u].copy(); f=iv.reshape(-1,3); k=2.5 if 'tongue' in g else 1.5; P[:,1]-=.02*('upper' in g); add(P,f,norms(P,f),np.full((len(u),2),[k*T,.5*T]),(1,1,1),1,np.tile(w,(len(u),1)))
hr=np.load('hair.npz'); c=hr['cap']; k=np.arange(len(hr['v'])); w=np.tile(one,(len(k),1)); uvh=hr['uv'].copy(); uvh[uvh[:,1]<0]=[.5,.5*T]; add(hr['v'],hr['f'],hr['n'],uvh,(1,1,1),2,w); out[-1][5][c:]=4
for p in pickle.load(open('parts.pkl','rb')):
    w=np.concatenate([p['w'],np.zeros((len(p['v']),1))],1); w[:,0]+=w[:,1]; w[:,1]=0; add(p['v'],p['f'],norms(p['v'],p['f']),np.zeros((len(p['v']),2)),p['c'],5 if p['name'] in('shoes','sole','button') else 6 if p['name']=='hands' else 0,w)
v,n,uv,col,kind,w,ld=[np.concatenate([o[k] for o in out]) for k in(0,2,3,4,5,6,7)]; f=[]; b=0
for o in out: f.append(o[1]+b); b+=len(o[0])
f=np.concatenate(f); print(len(v),'points',len(f),'triangles')
# how open each point is to the sky
bv=BVHTree.FromPolygons([Vector(q) for q in v],f.tolist()); rng=np.random.default_rng(2); rays=48; g=(1+5**.5)/2; i=np.arange(rays)+.5; th=np.arccos(1-2*i/rays); ph=2*np.pi*i*g; S=np.stack([np.cos(ph)*np.sin(th),np.cos(th),np.sin(ph)*np.sin(th)],1); ao=np.zeros(len(v))
for k in range(len(v)):
    d=S@n[k]; tot=0; o=Vector(v[k]+n[k]*.03)
    for s,q in zip(S,d):
        if q<=.05: continue
        tot+=q; ao[k]+=q*(bv.ray_cast(o,Vector(s),2.6)[0] is None)
    ao[k]/=max(tot,1e-6)
hk=(kind==2); ao[hk]=.35+.65*ao[hk]**.6; ao=np.clip(ao,0,1); ao[kind==3]=np.maximum(ao[kind==3],.62); tt=(kind==1)&(np.abs(uv[:,0]-1.5*T)<1e-6)&(np.abs(uv[:,1]-.5*T)<1e-6); ao[tt]=.62
K=.31/(9.2+8.45)*1.03; ORG=np.array([0,-8.46,0]); X=(v-ORG)*K; lo,hi=X.min(0),X.max(0); sp=hi-lo
top=np.argsort(-w,axis=1)[:,:2]; w2=np.take_along_axis(w,top,1); w2/=w2.sum(1,keepdims=True)
A=dict(position=np.concatenate([np.round((X-lo)/sp*65535),np.zeros((len(v),1))],1),uv=np.round(np.clip(uv,0,2)*32767),normal=np.concatenate([np.round(n*127),kind[:,None]],1),colour=np.concatenate([np.round(np.sqrt(np.clip(col,0,1))*255),np.round(ao*255)[:,None]],1),bones=np.concatenate([top,np.round(w2[:,:1]*255),np.zeros((len(v),1))],1),lid=np.concatenate([np.round(np.clip(ld/.25,-1,1)*127),np.zeros((len(v),1))],1))
by=dict(position=2,uv=2,normal=2,colour=2,bones=2,lid=2); first=np.full(len(v),2**31-1); np.minimum.at(first,f.ravel(),np.arange(f.size)); od=np.argsort(first,kind='stable')[:(first<2**31-1).sum()]; back=np.empty(len(v),int); back[od]=np.arange(len(od)); f=back[f]
blobs=[];at=0;meta={}
def put(a,bytes_):
    global at
    a=a.astype(np.int64).reshape(len(a),-1); d=np.diff(a,axis=0,prepend=0).T.ravel(); d=(d+32768)%65536-32768 if bytes_==2 else d; d=np.where(d>=0,2*d,-2*d-1).astype(np.uint32); b=b''.join(((d>>(8*k))&255).astype(np.uint8).tobytes() for k in range(bytes_)); s=[at,len(b)]; blobs.append(b); at+=len(b); return [s,[a.shape[0],a.shape[1],bytes_]]
for k,a in A.items(): meta[k]=put(a[od],by[k])
meta['index']=put(f.reshape(-1,1),3); jt=lambda p:[round(float(q),5) for q in (np.array(p)-ORG)*K]
hd=json.dumps(dict(data=meta,lo=lo.round(6).tolist(),span=sp.round(6).tolist(),lid=round(.25*K,6),joints=dict(neck=jt(jo['neck']),jaw=jt([0,7.55,.35]),UL=jt(jo['UL']),UR=jt(jo['UR']),AL=jt(jo['AL']),AR=jt(jo['AR'])))).encode(); hd+=b' '*(-len(hd)%4)
R=HERE+'../../assets/island/'; raw=gzip.compress(struct.pack('<I',len(hd))+hd+b''.join(blobs),9,mtime=0); open(R+'person.dat','wb').write(raw); im=Image.open('head.png'); im.save(R+'person.webp',quality=93,method=6,exact=True); import os; print(len(raw)//1024,'KB',os.path.getsize(R+'person.webp')//1024,'KB', 'joints',json.loads(hd)['joints'],'top',hi)
