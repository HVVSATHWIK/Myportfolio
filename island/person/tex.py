"""Paints the head: skin measured from the photos, evened out so the island's light can do the shading."""
import os, sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; sys.path.insert(0,HERE); os.chdir(HERE)
import numpy as np, json, math
from mh import *
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import gaussian_filter, map_coordinates
from matplotlib.path import Path
N=1024; _,VT,F,FT,G=person(); H=np.load('head.npz'); V=H['V']; Q=H['Q']; Y0,Y1=5.1,9.2
fc=[f for f,g in zip(F,G) if g=='body' and V[f][:,1].min()>5.55]; tri=np.array([t for f in fc for t in ([f[0],f[1],f[2]],[f[0],f[2],f[3]])[:len(f)-2]])
nrm=np.zeros_like(V); fn=np.cross(V[tri[:,1]]-V[tri[:,0]],V[tri[:,2]]-V[tri[:,0]]); [np.add.at(nrm,tri[:,k],fn) for k in range(3)]; nrm/=np.maximum(np.linalg.norm(nrm,axis=1,keepdims=True),1e-9)
def uvof(P,a=None):
    a=np.arctan2(P[...,0],P[...,2]-.15) if a is None else a; t=a/np.pi; return np.stack([.5+.5*(1.65*t-.65*t**3),(P[...,1]-Y0)/(Y1-Y0)],-1)
def triuv(t):
    P=V[t]; a=np.arctan2(P[:,0],P[:,2]-.15)
    if a.max()-a.min()>np.pi: a=np.where(a<0,a+2*np.pi,a); u=uvof(P,a); u[:,0]=np.where(a>np.pi,1+uvof(P,a-2*np.pi)[:,0],u[:,0]); return u
    return uvof(P,a)
pos=np.zeros((N,N,3)); nor=np.zeros((N,N,3)); got=np.zeros((N,N),bool)
for t in tri:
    u0=triuv(t)
    for sh in (0,-1) if u0[:,0].max()>1 else (0,):
        u=(u0+[sh,0])*N; x0,x1=int(max(u[:,0].min()-1,0)),int(min(u[:,0].max()+2,N)); y0,y1=int(max(u[:,1].min()-1,0)),int(min(u[:,1].max()+2,N))
        if x1<=x0 or y1<=y0: continue
        X,Y=np.meshgrid(np.arange(x0,x1)+.5,np.arange(y0,y1)+.5); a,b,c=u; d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
        if abs(d)<1e-9: continue
        w0=((b[1]-c[1])*(X-c[0])+(c[0]-b[0])*(Y-c[1]))/d; w1=((c[1]-a[1])*(X-c[0])+(a[0]-c[0])*(Y-c[1]))/d; w2=1-w0-w1; m=(w0>-.02)&(w1>-.02)&(w2>-.02); w=np.stack([w0,w1,w2],-1)[m]; r,s=Y[m].astype(int),X[m].astype(int)
        p=w@V[t]; far=got[r,s]&(np.hypot(pos[r,s,0],pos[r,s,2]-.15)>np.hypot(p[:,0],p[:,2]-.15)); pos[r[~far],s[~far]]=p[~far]; nor[r[~far],s[~far]]=(w@nrm[t])[~far]; got[r[~far],s[~far]]=True
im=np.asarray(Image.open('blue.jpg').convert('RGB')).astype(float)/255; h,w_=im.shape[:2]; p=np.array(json.load(open('blue.json'))['p'])[:,:2]*[w_,h]; use=np.arange(468); u,ix=np.unique(np.round(Q[:468],3),axis=0,return_index=True)
A=np.concatenate([Q,np.ones((478,1))],1); L=np.linalg.lstsq(A[:468],p[:468],rcond=None)[0]; res=p-A@L; warp=RBFInterpolator(Q[ix],res[ix],kernel='thin_plate_spline',smoothing=.002)
yy,xx=np.nonzero(got); P=pos[yy,xx]; NN=nor[yy,xx]; front=(P[:,2]>.1)&(NN[:,2]>-.05); px=np.concatenate([P,np.ones((len(P),1))],1)@L; ok=front&(P[:,1]>6.8); px[ok]+=np.clip(warp(P[ok]),-60,60)
col=np.stack([map_coordinates(im[...,k],[px[:,1],px[:,0]],order=1,mode='nearest') for k in range(3)],1); lin=lambda c:c**2.2
oval=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
c0=Q[oval].mean(0); ov=c0+(Q[oval]-c0)*[.90,.94,1]; inside=np.zeros((N,N)); ii=Path(ov[:,:2]).contains_points(P[:,:2])&front; inside[yy,xx]=ii; wide=c0+(Q[oval]-c0)*[1.0,1.06,1]
tone=lambda n:np.median(np.concatenate([np.asarray(Image.open(n+'.jpg').convert('RGB')).astype(float)[int(b[1])-3:int(b[1])+4,int(b[0])-3:int(b[0])+4].reshape(-1,3) for b in [np.array(json.load(open(n+'.json'))['p'][i])[:2]*Image.open(n+'.jpg').size for i in(50,280,151,205,425)]]),0)/255
print('skin blue',tone('blue').round(2),'jacket',tone('jacket').round(2)); skin=lin(np.array(tone('jacket'))*[1.0,1.03,1.07])*1.22; print('skin',(skin**(1/2.2)).round(2))
photo=np.zeros((N,N,3)); photo[yy,xx]=lin(np.clip(col,.01,1)); mask=gaussian_filter(inside,3)*got
def low(a,m,s): return gaussian_filter(a*m[...,None],(s,s,0))/np.maximum(gaussian_filter(m,s),1e-3)[...,None]
B=low(photo,inside,70); B=(B+B[:,::-1])/2; mid=np.median(photo[inside>.5],0); detail=photo/np.maximum(low(photo,inside,46),1e-3); lum=(B@[.3,.6,.1])[...,None]
detail=detail@[[.58,.17,.17],[.32,.70,.32],[.10,.13,.51]]; face=skin*np.clip(detail,0,2.0)**.88*(lum/np.median(lum[inside>.5]))**.30
beard=np.zeros((N,N)); beard[yy,xx]=np.exp(-((P[:,1]-6.95)/.33)**2)*(P[:,2]>-.1); rest=np.ones((N,N,3))*skin*(1-.16*beard[...,None]); rng=np.random.default_rng(1); rest*=1+gaussian_filter(rng.normal(size=(N,N)),2)[...,None]*.12
ear=np.zeros((N,N)); ear[yy,xx]=(np.abs(P[:,0])>.80); rest*=1-ear[...,None]*np.array([.0,.08,.08])
m=gaussian_filter(inside,17)*got; m=np.clip(m*1.7-.7,0,1); m=m*m*(3-2*m); m=m[...,None]; out=rest*(1-m)+face*m
g2=got.astype(float); fill=low(out,g2,3); out=np.where(got[...,None],out,np.where(gaussian_filter(g2,3)[...,None]>.02,fill,skin))
# the eyes and teeth get two small tiles in the unused bottom corners
T=np.clip(out,0,1)**(1/2.2); s=112; X,Y=np.meshgrid((np.arange(s)+.5)/s*2-1,(np.arange(s)+.5)/s*2-1); r=np.hypot(X,Y); a=np.arctan2(Y,X); R=.36
eye=np.ones((s,s,3))*[.83,.80,.77]; eye*=1-.25*np.clip(r-.5,0,1)[...,None]; iris=np.array([.24,.125,.065])*(1+.35*np.sin(a*23+3*np.sin(a*7))[...,None]*.5)*(1.25-.6*(r/R)[...,None]); k=np.clip((R-r)/.03+.5,0,1)[...,None]; eye=eye*(1-k)+iris*k; k=np.clip((R*.40-r)/.03+.5,0,1)[...,None]; eye=eye*(1-k)+np.array([.02,.015,.015])*k; k=np.clip(1-np.abs(r-R)/.05,0,1)[...,None]; eye*=1-.55*k; k=np.exp(-((X+.13)**2+(Y-.17)**2)/.0045)[...,None]; eye=eye*(1-k)+k; T[:s,:s]=eye
T[:s,s:s*2]=np.array([.88,.84,.77]); T[:s,s*2:s*3]=np.array([.36,.13,.12])
hw,hh=640,112; al=np.ones((N,N)); rg=np.random.default_rng(4); st=np.zeros((hh,hw)); u=np.linspace(0,1,hw)
cov=np.zeros((hh,hw)); sh=np.zeros((hh,hw))
for k in range(135):
    c=rg.uniform(.06,.94)*hh; bend=rg.normal(0,5); a0,a1=rg.uniform(-.05,.30),rg.uniform(.45,1.0); wd=rg.uniform(.8,2.0); ln=c+bend*np.sin(u*3+rg.uniform(0,6))+(hh/2-c)*.55*u**2; y=np.arange(hh)[:,None]; taper=np.clip((u-a0)/.12,0,1)*np.clip((a1-u)/.30,0,1)**.6; g=np.exp(-((y-ln)/(wd*np.maximum(taper,.05)))**2)*(taper>0); b=rg.uniform(.55,1.5); sh=np.where(g>cov*.9,b,sh); cov=np.maximum(cov,g)
sh=gaussian_filter(sh,(.6,3)); T[:hh,s*3:s*3+hw]=(np.array([.135,.115,.11])*sh[...,None]).clip(0,1); al[:hh,s*3:s*3+hw]=np.clip(cov*1.5-.25,0,1)
Image.fromarray((np.clip(np.dstack([T,al])[::-1],0,1)*255).astype(np.uint8)).save('head.png'); np.savez('headuv.npz',tri=tri,uv=np.array([triuv(t) for t in tri]))
