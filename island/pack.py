"""Turns the bake into small files for the web."""
import numpy as np, json, gzip, struct, os, sys
from PIL import Image
from scipy.interpolate import LinearNDInterpolator
from scipy.ndimage import gaussian_filter
HERE=os.path.dirname(os.path.abspath(__file__))+'/'; O=HERE+'out/'; W=HERE+'../assets/island/'
EXPO={'day':1.45,'night':2.7}
def tone(c):
    c=np.maximum(c,0); l=c.max(-1,keepdims=True); f=lambda x:np.clip((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0,1); a=f(c)*.45+.55*c/np.maximum(l,1e-9)*f(l); return np.where(a<.0031308,a*12.92,1.055*np.maximum(a,1e-9)**(1/2.4)-.055)
def u8(c): return (np.clip(c,0,1)*255+.5).astype(np.uint8)
for n in('terrain','build'):
    for w in('day','night'):
        a=np.load(O+f'{n}_{w}.npy')[...,:3]; im=Image.fromarray(u8(tone(a*EXPO[w])))
        for size,tag in((2048,''),(1024,'-s')): im.resize((size,size),Image.LANCZOS).save(W+f'{n}-{w}{tag}.webp',quality=80,method=6)
for w in('day','night'): Image.fromarray(u8(tone(np.load(O+f'falls_{w}.npy')[...,:3]*EXPO[w]))).save(W+f'falls-{w}.webp',quality=82,method=6)
blobs=[];meta={}; at=0
def put(k,a):
    global at
    b=a.tobytes(); b+=b'\0'*(-len(b)%4); meta[k]=[at,len(a.reshape(-1)),a.dtype.name]; blobs.append(b); at+=len(b)
T=np.load(O+'terrain.npz'); tc=T['co']; height=LinearNDInterpolator(tc[:,:2],tc[:,2],-2)
LO=np.array([-14,-14,-2.2]); SPAN=28.0
def order(faces,n):
    first=np.full(n,2**31-1,np.int64); np.minimum.at(first,faces,np.arange(len(faces))); o=np.argsort(first,kind='stable'); inv=np.empty(n,np.int64); inv[o]=np.arange(n); return o,inv[faces]
def delta(a): a=a.astype(np.int64).reshape(len(a),-1); return np.diff(a,axis=0,prepend=0).T
def planes(a,bits):                                   # low bytes first, then high bytes
    d=delta(a).ravel(); d=np.where(d>=0,2*d,-2*d-1).astype(np.uint32); return np.concatenate([((d>>(8*k))&255).astype(np.uint8) for k in range(bits//8)])
def quant(co): return np.round((co-LO)/SPAN*65535).clip(0,65535).astype(np.uint16)
for n in('terrain','build','falls','plants'):
    d=np.load(O+n+'.npz'); L=d['tri_loop']; V=d['loop_vert']; co=d['co']; tri=V[L]
    p=co[tri]; area=np.linalg.norm(np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]),axis=1); keep=(area>1e-9)&~(p[...,2].max(1)<-.75)
    if n=='build': keep&=~np.load(O+'crop_mask.npy')&~np.load(O+'falls_mask.npy')
    if n=='build': keep&=~((p[...,2].max(1)-height(p[...,0],p[...,1]).max(1))<-.06)       # buried
    if n=='build': later=np.load(O+'places_mask.npy'); first_=np.flatnonzero(keep&~later); keep=np.r_[first_,np.flatnonzero(keep&later)]      # parts that the walk-in places replace go last
    L=L[keep]; tri=tri[keep]
    if n=='plants':
        e=np.load(O+'crops.npz'); k=len(co); co=np.concatenate([co,e['co']]); tri=np.concatenate([tri,e['loop_vert'][e['tri_loop']]+k]); crop=np.arange(len(co))>=k
    if 'uv' in d and n!='plants':
        uv=np.round(d['uv'][L.ravel()]*65535).clip(0,65535).astype(np.uint16); key=np.concatenate([tri.reshape(-1,1).astype(np.int64),uv.astype(np.int64)],1); u,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True)
        o,idx=order(inv.reshape(-1),len(u)); pos=co[u[o,0]]; put(n+'.uv',planes(uv[ix][o],24))
        if n=='terrain':                              # which way each point faces, and how much bare rock it is
            nn=np.zeros_like(co); fn=np.cross(p[keep][:,1]-p[keep][:,0],p[keep][:,2]-p[keep][:,0])
            for k in range(3): np.add.at(nn,tri[:,k],fn)
            nn/=np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-9); q=u[o,0]; s=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); rock=s(.86,.70,nn[q,2])*s(-.1,.3,pos[:,2])
            side=np.abs(nn[q,0])/np.maximum(np.abs(nn[q,0])+np.abs(nn[q,1]),1e-6); put('terrain.rock',(np.diff(np.stack([u8(rock),u8(side)],1).astype(np.int16),axis=0,prepend=0)&255).astype(np.uint8).T.copy())
    else:
        u,ix,inv=np.unique(tri.ravel(),return_index=True,return_inverse=True); pos=co[u]
        o,idx=order(inv.reshape(-1),len(u)); u=u[o]; pos=pos[o]
        up=np.clip(np.nan_to_num(pos[:,2]-height(pos[:,0],pos[:,1]),nan=0),0,2.5)/2.5; up[crop[u]]=np.clip((pos[crop[u],2]-1.0)*.35,0,.3)
        for w in('day','night'):
            c=np.concatenate([np.load(O+f'plants_{w}.npy')[:,:3],np.load(O+f'crops_{w}.npy')[:,:3]*(1.0 if w=='day' else 1.25)])[u]; put('plants.'+w,(np.diff(np.concatenate([u8(tone(c*EXPO[w]*1.15)),u8(up)[:,None]],1).astype(np.int16),axis=0,prepend=0)&255).astype(np.uint8).T.copy())
    put(n+'.pos',planes(quant(pos),24)); put(n+'.index',planes(idx[:,None],24)); meta[n]=[len(pos),len(idx)]+([len(first_)*3] if n=='build' else []); print(n,len(pos),'points',len(idx)//3,'triangles')
LAMPS=[(.5,-6.9),(1.15,-5.6),(-.25,-4.9),(.4,-3.6),(2.4,-1.75),(-2.3,-1.35),(-3.2,-2.75),(3.5,-2.1),(1.4,1.1),(2.4,2.3),(-1.0,1.2),(-2.6,1.75),(.95,2.0),(-.9,3.2)]
b=np.load(O+'build.npz')['co']; top=b[b[:,2].argmax()]
lamps=[[x,round(float(height(x,y))+.47,3),-y] for x,y in LAMPS]+[[1.88,.77,11.42]]
def smooth(p,n):
    p=np.array(p,float); q=np.concatenate([[2*p[0]-p[1]],p,[2*p[-1]-p[-2]]]); o=[]
    for k in range(1,len(q)-2):
        for s in np.linspace(0,1,12,endpoint=False): a,b,c,d=q[k-1:k+3]; o.append(.5*(2*b+(c-a)*s+(2*a-5*b+4*c-d)*s*s+(3*b-a-3*c+d)*s**3))
    o=np.array(o+[p[-1]]); g=np.r_[0,np.cumsum(np.linalg.norm(np.diff(o,axis=0),axis=1))]; return np.stack([np.interp(np.linspace(0,g[-1],n),g,o[:,k]) for k in range(2)],1),g[-1]
walks=[]
for p in([(1.05,-7.4),(1.0,-6.8),(.2,-4.6),(.03,-2.95)],[(2.15,-1.98),(3.0,-2.4),(3.55,-2.72)],[(-1.45,.75),(-1.4,1.8),(-3.0,2.15)],[(-3.73,-5.12),(-4.67,-5.46),(-5.55,-5.79)]):
    q,length=smooth(p,32); walks.append({'length':round(float(length),2),'at':[[round(float(x),3),round(float(height(x,y)),3),round(float(-y),3)] for x,y in q]})
head=json.dumps({'lo':LO.tolist(),'span':SPAN,'parts':meta,'lamps':lamps,'walks':walks,'person':[-.62,round(float(height(-.62,-2.95)),3),2.95],'beacon':[round(float(top[0]),3),round(float(top[2]),3),round(float(-top[1]),3)]}).encode(); head+=b' '*(-len(head)%4)
raw=struct.pack('<I',len(head))+head+b''.join(blobs); open(W+'island.dat','wb').write(gzip.compress(raw,9,mtime=0))
# how deep the water is, for the shallows and foam
g=np.linspace(-14,14,256); X,Y=np.meshgrid(g,-g); z=np.nan_to_num(height(X,Y),nan=-2); Image.fromarray(u8(gaussian_filter(np.clip(1+z/1.6,0,1),1.0))).save(W+'shallows.webp',lossless=True)
# clouds, tileable left to right, and small waves
rng=np.random.default_rng(5)
def tile(h,w,beta,lo=0):
    f=np.hypot(np.fft.fftfreq(h)[:,None]*h/ (h/256),np.fft.fftfreq(w)[None]*w/(w/256*1)); f[0,0]=1; s=np.fft.fft2(rng.normal(size=(h,w))); s=s/f**beta; s[f<lo]=0; r=np.fft.ifft2(s).real; r-=r.mean(); return r/r.std()
c=tile(512,1024,1.75,2)+.25*tile(512,1024,1.2,10); e=np.linspace(1,0,512)[:,None]          # top of the sky is the top of the picture
cover=np.clip((c*.5+.10-.55*np.abs(e-.26)*1.6)/1.1,0,1)**.85; Image.fromarray(u8(cover)).save(W+'clouds.webp',quality=82,method=6)
hgt=tile(256,256,1.55,3); gx=np.roll(hgt,-1,1)-np.roll(hgt,1,1); gy=np.roll(hgt,-1,0)-np.roll(hgt,1,0); s=max(gx.std(),gy.std())*5
Image.fromarray(np.dstack([u8(gx/s+.5),u8(gy/s+.5),u8(hgt/8+.5)])).save(W+'waves.webp',quality=88,method=6)
for f in sorted(os.listdir(W)): print(f,os.path.getsize(W+f)//1024,'KB')
