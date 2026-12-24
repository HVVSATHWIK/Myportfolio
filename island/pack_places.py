"""Packs the walk-in places, and a map of where people can walk, for the web. Run after pack.py."""
import numpy as np, json, pyoidn, gzip, struct, os, math
from PIL import Image
HERE=os.path.dirname(os.path.abspath(__file__))+'/'; O=HERE+'out/'; W=HERE+'../assets/island/'
blobs=[]; at=0
def delta(a): a=a.astype(np.int64).reshape(len(a),-1); return np.diff(a,axis=0,prepend=0).T
def put(a,bytes_):                                    # differences, in byte planes
    global at
    d=delta(a).ravel(); d=(d+32768)%65536-32768 if bytes_==2 else d; d=np.where(d>=0,2*d,-2*d-1).astype(np.uint32); b=b''.join(((d>>(8*k))&255).astype(np.uint8).tobytes() for k in range(bytes_)); spot=[at,len(b)]; blobs.append(b); at+=len(b)
    a=a.reshape(len(a),-1); return [spot,[a.shape[0],a.shape[1],bytes_]]
def calm(a):                                         # Intel's denoiser, in its mode for baked light
    a=np.ascontiguousarray(a,dtype=np.float32); out=np.empty_like(a); d=pyoidn.Device(); d.commit(); f=pyoidn.Filter(d,pyoidn.OIDN_FILTER_TYPE_RT_LIGHTMAP); f.set_image(pyoidn.OIDN_IMAGE_COLOR,a,pyoidn.OIDN_FORMAT_FLOAT3,a.shape[1],a.shape[0]); f.set_image(pyoidn.OIDN_IMAGE_OUTPUT,out,pyoidn.OIDN_FORMAT_FLOAT3,a.shape[1],a.shape[0]); f.commit(); f.execute(); return out
three=lambda p:[round(float(p[0]),4),round(float(p[2]),4),round(float(-p[1]),4)]
G=.06; RW=.30; BX=(3.5-4*RW)/3; BY=(3.1-4*RW)/3; X0=lambda i:-1.75+RW+i*(BX+RW); Y0=lambda j:-1.55+RW+j*(BY+RW)
head={'places':{}}; J={}
for n in('dojo','dome','city'):
    d=np.load(O+f'place_{n}.npz'); j=J[n]=json.load(open(O+f'place_{n}.json')); co=d['co'][:,[0,2,1]]*[1,1,-1]; lo=co.min(0); span=co.max(0)-lo; k=len(co)
    pos=np.concatenate([np.round((co-lo)/span*65535),np.zeros((k,1))],1).astype(np.int64)
    light=np.round(np.stack([d['light'][:,0],1-d['light'][:,1]],1)*65535).clip(0,65535).astype(np.int64); uv=np.round(d['uv']*512).astype(np.int64); assert abs(uv).max()<32768,n
    face=np.concatenate([np.round(d['normal'][:,[0,2,1]]*[127,127,-127]),d['layer'][:,None]],1).astype(np.int64); tint=np.concatenate([np.round(d['tint']/2.5*255).clip(0,255),d['part'][:,None]],1).astype(np.int64); glow=np.concatenate([np.round(d['glow']/2*255).clip(0,255),np.zeros((k,2))],1).astype(np.int64)
    key=np.concatenate([pos,light,uv,face,tint,glow],1); u,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); f=inv.reshape(-1)[d['tri']].ravel()
    first=np.full(len(u),2**31-1,np.int64); np.minimum.at(first,f,np.arange(len(f))); used=first<2**31-1; o=np.argsort(first,kind='stable')[:used.sum()]; back=np.empty(len(u),np.int64); back[o]=np.arange(len(o)); u=u[o]; f=back[f]
    data=dict(position=put(u[:,:4],2),light=put(u[:,4:6],2),uv=put(u[:,6:8],2),face=put(u[:,8:12],2),tint=put(u[:,12:16],2),glow=put(u[:,16:20],2),index=put(f[:,None],3))
    most=[]
    for w in('day','night'):
        a=np.load(O+f'place_{n}_{w}.npy'); top=min(float(np.percentile(a.max(-1),99.93)),6.0); most.append(round(top,4)); q=np.sqrt(np.clip(calm(a)/top,0,1)).astype(np.float32)
        im=Image.fromarray((q*255+.5).astype(np.uint8))
        for size,tag in((im.width if n!='dome' else 1536,''),(1024,'-s')): im.resize((size,size),Image.LANCZOS).save(W+f'light-{n}-{w}{tag}.webp',quality=84,method=6)
    head['places'][n]=dict(data=data,lo=lo.round(5).tolist(),span=span.round(5).tolist(),most=most,turned=round(j['rot'],5),at=three(j['at']),parts=[dict(name=p['name'],pivot=three(p['pivot'])) for p in j['parts']],
        solids=[dict(at=[round(s['at'][0],4),round(-s['at'][1],4)],**({'r':round(s['r'],4)} if 'r' in s else {'half':[round(q,4) for q in s['half']],'rot':round(s['rot'],4)}),**({'tag':s['tag']} if 'tag' in s else {})) for s in j['solids']],
        uses=[dict(q,at=three(q['at'])) for q in j['uses']]); print(n,len(u),'points',len(f)//3,'triangles, light up to',most)
c=head['places']['city']; ca,sa=math.cos(c['turned']),math.sin(c['turned']); cx,cy,cz=J['city']['at']; turn=lambda x,y:(cx+ca*x-sa*y,cy+sa*x+ca*y)
rx=[-1.75+RW/2+i*(BX+RW) for i in range(4)]; ry=[-1.55+RW/2+j*(BY+RW) for j in range(4)]
c['ring']=[round(rx[2]-.052,4),round(ry[2]-.052,4)]; c['road']=G; c['floor']=G+.0065; c['parked']=round(c['turned']+math.pi/2,5)
c['lamps']=[three((*turn(x,y),cz+G+.23)) for i in range(3) for j in range(3) for x,y in [(X0(i)+BX*k,Y0(j)-.05) for k in(.33,.67)]+[(X0(i)+BX*(1-k),Y0(j)+BY+.05) for k in(.33,.67)]+[(X0(i)-.05,Y0(j)+BY/2),(X0(i)+BX+.05,Y0(j)+BY/2)]]
e=.0405; c['strolls']=[]
for i,j,way in((0,0,0),(1,0,1),(0,1,2),(2,1,3),(1,2,0),(0,2,1),(2,2,2),(1,1,3),(2,0,1),(1,1,1)):
    x0,x1,y0,y1=X0(i)+e,X0(i)+BX-e,Y0(j)+e,Y0(j)+BY-e; q=[(x0,y0),(x1,y0),(x1,y1),(x0,y1)]; q=q[way:]+q[:way]; c['strolls'].append([[round(a,4),round(b,4)] for a,b in q[:3]])
# ---- where people can walk: a height for every 5 cm, and what is in the way
N=560; LO=-14.0; CELL=28/N; T=np.load(O+'terrain.npz'); V=T['loop_vert']; tri=T['tri_loop']; hgt=np.full((N,N),-2.2); uvm=np.zeros((N,N,2))   # row = Blender y from -14 up
def raster(p,fn):                                     # p: (3,3) corners; calls fn(rows,cols,weights)
    a,b,c_=(p[:,:2]-LO)/CELL-.5; x0,x1=max(int(math.ceil(min(a[0],b[0],c_[0])-1e-6)),0),min(int(math.floor(max(a[0],b[0],c_[0])+1e-6)),N-1); y0,y1=max(int(math.ceil(min(a[1],b[1],c_[1])-1e-6)),0),min(int(math.floor(max(a[1],b[1],c_[1])+1e-6)),N-1)
    if x1<x0 or y1<y0: return
    den=(b[1]-c_[1])*(a[0]-c_[0])+(c_[0]-b[0])*(a[1]-c_[1])
    if abs(den)<1e-12: return
    X,Y=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1)); wa=((b[1]-c_[1])*(X-c_[0])+(c_[0]-b[0])*(Y-c_[1]))/den; wb=((c_[1]-a[1])*(X-c_[0])+(a[0]-c_[0])*(Y-c_[1]))/den; wc=1-wa-wb; m=(wa>=-1e-6)&(wb>=-1e-6)&(wc>=-1e-6)
    if m.any(): fn(Y[m],X[m],np.stack([wa[m],wb[m],wc[m]],1))
P=T['co'][V[tri]]; UV=T['uv'][tri]
for p,q in zip(P,UV):
    if p[:,2].max()<-1.2: continue
    def paint(r,s,w):
        z=w@p[:,2]; m=z>hgt[r,s]; hgt[r[m],s[m]]=z[m]; uvm[r[m],s[m]]=(w@q)[m]
    raster(p,paint)
land=hgt.copy(); block=np.zeros((N,N),bool)
def fill(d,keep,lowest,highest,floors):               # low flat things can be walked on, the rest is in the way
    P=d['co'][d['loop_vert'][d['tri_loop'][keep]]]; nz=np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]); L=np.linalg.norm(nz,axis=1); up=np.abs(nz[:,2])/np.maximum(L,1e-12)
    for p,u,l in zip(P,up,L):
        if l<1e-10: continue
        if floors and u>.85 and l>.0006:
            def deck(r,s,w):
                z=w@p[:,2]; g=land[r,s]; m=(z>hgt[r,s])&(z<np.where(g<.12,.52,g+.24)); hgt[r[m],s[m]]=z[m]
            raster(p,deck)
    pts=[]
    for p,l in zip(P,L):                              # sample every surface finely
        k=min(int(max(np.linalg.norm(p[1]-p[0]),np.linalg.norm(p[2]-p[0]),np.linalg.norm(p[2]-p[1]))/.03)+1,60); a,b=np.meshgrid(np.arange(k+1)/k,np.arange(k+1)/k); m=a+b<=1.0001; a,b=a[m][:,None],b[m][:,None]; pts.append(p[0]*(1-a-b)+p[1]*a+p[2]*b)
    q=np.concatenate(pts); r=((q[:,1]-LO)/CELL).astype(int).clip(0,N-1); s=((q[:,0]-LO)/CELL).astype(int).clip(0,N-1); h=q[:,2]-hgt[r,s]; m=(h>lowest)&(h<highest); n_=np.zeros((N,N),int); np.add.at(n_,(r[m],s[m]),1); return n_>0
B=np.load(O+'build.npz'); kb=~np.load(O+'crop_mask.npy')&~np.load(O+'places_mask.npy')&~np.load(O+'falls_mask.npy'); block|=fill(B,kb,.10,.33,True); Q=np.load(O+'falls.npz'); block|=fill(Q,np.ones(len(Q['tri_loop']),bool),.10,.40,True); K=np.load(O+'plants.npz'); block|=fill(K,np.ones(len(K['tri_loop']),bool),.10,.24,False)
X,Y=np.meshgrid(LO+(np.arange(N)+.5)*CELL,LO+(np.arange(N)+.5)*CELL)
def local(n): q=J[n]; a=q['rot']; x,y=X-q['at'][0],Y-q['at'][1]; return math.cos(a)*x+math.sin(a)*y,-math.sin(a)*x+math.cos(a)*y,q['at'][2]
x,y,z=local('city'); m=(abs(x)<2.0)&(abs(y)<1.8); block[m]=False; hgt=np.where((abs(x)<1.78)&(abs(y)<1.58),z+G,hgt)
for n,rad in(('dojo',1.7),('dome',1.12)):
    x,y,z=local(n); block[np.hypot(x,y)<rad]=False
t_=(-Y-8.65)/(11.45-8.65); side_=X-(1.26+.33*t_); deck=(abs(side_)<.31)&(t_<1)&(t_>-.18); hgt=np.where(deck,np.where(t_<0,land+(.335-land)*np.clip(1+t_/.18,0,1),.335),hgt); block[deck&(abs(side_)<.25)]=False      # the pier
ok=(hgt>.02)&~block; print('open cells',ok.sum(),'blocked',(block&(hgt>0)).sum())
grid=np.where(hgt<.02,0,np.round((np.clip(hgt,0,8)+.05)/8.2*32767)).astype(np.int64)*2+block      # height, then one bit for "in the way"
grid=grid[::-1]                                       # rows run the way z does in the browser
head['ground']=dict(size=N,lo=LO,cell=CELL,data=put(grid.T.ravel() if False else grid.ravel(),3))
# colour of the ground from above, for the grass
def look(w): a=np.asarray(Image.open(W+f'terrain-{w}.webp').convert('RGB')); s=len(a); return a[((1-uvm[...,1])*(s-1)).round().astype(int).clip(0,s-1),(uvm[...,0]*(s-1)).round().astype(int).clip(0,s-1)]
day=look('day'); night=look('night'); f=day.astype(float); green=((f[...,1]>f[...,0]*1.0)&(f[...,1]>f[...,2]*1.18)&(hgt-land<.01)&(land>.25)&~block); print('grass',green.mean())
for n,rad in(('dojo',1.95),('dome',1.3)): x,y,_=local(n); green&=np.hypot(x,y)>rad
x,y,_=local('city'); green&=~((abs(x)<2.0)&(abs(y)<1.8))
Image.fromarray(np.concatenate([day[::-1],night[::-1],np.repeat((green[::-1]*255).astype(np.uint8)[...,None],3,2)])).save(W+'grass.webp',quality=82,method=6)
A=Image.open(HERE+'walk/tiles.webp').convert('RGBA'); a=np.asarray(A); Image.fromarray(a[...,:3]).save(W+'tiles.webp',quality=80,method=6); Image.fromarray(np.repeat(a[...,3:],3,2)).convert('L').save(W+'tiles-gloss.webp',quality=70,method=6)
h=json.dumps(head).encode(); h+=b' '*(-len(h)%4); open(W+'places.dat','wb').write(gzip.compress(struct.pack('<I',len(h))+h+b''.join(blobs),9,mtime=0))
for f in sorted(os.listdir(W)):
    if f.startswith(('places','light','tiles','grass','island')): print(f,os.path.getsize(W+f)//1024,'KB')
