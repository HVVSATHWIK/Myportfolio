"""Grows the hair: ribbons that follow the skull, swept up and across on top, short at the sides. Writes hair.npz"""
import os, sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; sys.path.insert(0,HERE); os.chdir(HERE)
import bpy, numpy as np
from mh import *
from mathutils.bvhtree import BVHTree
from mathutils import Vector
rng=np.random.default_rng(8); _,VT,F,FT,G=person(); V=np.load('head.npz')['V']; h=np.load('headuv.npz'); tri=h['tri']; ears=np.abs(V[:,0])>.86
t=np.array([q for q in tri if not (ears[q].any() and V[q][:,1].mean()<8.3)]); T=BVHTree.FromPolygons([Vector(v) for v in V],[list(map(int,q)) for q in t])
az=lambda p:np.arctan2(p[0],p[2]-.15)
def line(a): return np.interp(abs(a),[0,.40,.62,.80,.90,.98,1.12,1.20,1.9,2.1,2.4,3.15],[8.66,8.66,8.58,8.38,8.12,7.84,7.78,8.24,8.24,7.85,7.30,7.05])
def thick(p):                                          # how far the hair stands off the skull
    top=np.clip((p[1]-8.45)/.55,0,1); front=np.clip((p[2]+.5)/1.3,0,1); side=.09+.05*np.clip((p[1]-7.9)/.5,0,1); return side*(1-top)+top*(.23+.17*front)
def near(p): q=T.find_nearest(Vector(p)); n=np.array(q[1]); c=np.array(q[0]); o=c-np.array([0,8.1,-.05]); return c,(n if n@o>0 else -n)
def flow(p,n):
    a=az(p); top=np.clip((p[1]-8.42)/.35,0,1)*np.clip((p[0]+.80)/.40,0,1); f=np.clip((p[2]+.2)/.9,0,1)
    sweep=np.array([.80,.42*f,-.25-.35*(1-f)+.25*f]); down=np.array([-.25*(p[0]<-.3)*(p[1]>8.4),-1.0,-.55 if abs(a)<2 else -.10]); d=top*sweep+(1-top)*down; d=d-n*(d@n)*.92; return d/np.linalg.norm(d)
P=V[t]; area=np.linalg.norm(np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]),axis=1); roots=[]
while len(roots)<1250:
    k=rng.choice(len(t),p=area/area.sum()); w=rng.dirichlet([1,1,1]); p=w@P[k]
    if p[1]>line(az(p))+.01 and all(((p-q)**2).sum()>.0022 for q in roots[-60:]): roots.append(p)
hv=[];hf=[];hu=[];hn=[];U0,U1=336/1024,976/1024; V1=112/1024; SEG=5
for r in sorted(roots,key=lambda q:thick(q)):
    c,n=near(r); top=np.clip((r[1]-8.42)/.35,0,1); L=(.46+.50*top)*rng.uniform(.75,1.2); wd=(.060+.040*top)*rng.uniform(.75,1.25); lay=rng.uniform(.45,1.06); p=c-n*.01; pts=[p]; ns=[n]; jit=rng.normal(0,.16,3); flick=rng.uniform(-.02,.12)*top*(rng.random()<.45)
    for k in range(1,SEG+1):
        s=k/SEG; d=flow(p,n)+jit*s; d-=n*(d@n)*.9; d/=np.linalg.norm(d); p=p+d*L/SEG; c,n=near(p); e=thick(c)*lay*min(1,(s*2.6)**.7); p=c+n*(e+flick*s*s)
        if top<.3 and p[1]<line(az(p))-.10: p[1]=line(az(p))-.10
        pts.append(p); ns.append(n)
    pts=np.array(pts); tan=np.gradient(pts,axis=0); b=len(hv); lane=rng.uniform(0,.35); u=(U0+(U1-U0)*np.linspace(0,1,SEG+1)); v0,v1=lane*V1,(lane+.65)*V1; roll=rng.normal(0,.30)
    for k in range(SEG+1):
        tt=tan[k]/np.linalg.norm(tan[k]); x=np.cross(ns[k],tt); x/=np.linalg.norm(x); x=x*np.cos(roll)+ns[k]*np.sin(roll); w=wd*(1-.45*(k/SEG)**2)
        for q in(-1,1): hv.append(pts[k]+x*w*q); hu.append([u[k],v0 if q<0 else v1]); m=ns[k]+x*q*.55; hn.append(m/np.linalg.norm(m))
        if k<SEG: hf+=[[b+2*k,b+2*k+1,b+2*k+3],[b+2*k,b+2*k+3,b+2*k+2]]
# a dark cap underneath, so no scalp shows
cap=np.array([q for q in t if all(V[i][1]>line(az(V[i]))-.02 for i in q)]); ids,inv=np.unique(cap,return_inverse=True); b=len(hv)
for i in ids: c,n=near(V[i]); edge=np.clip((V[i][1]-line(az(V[i])))/.22,0,1); hv.append(V[i]+n*(.008+thick(V[i])*.72*edge)); hu.append([.5,-1]); hn.append(n)
hf+=(inv.reshape(-1,3)+b).tolist(); print(len(hv),'points',len(hf),'triangles'); np.savez('hair.npz',v=np.array(hv),f=np.array(hf),uv=np.array(hu),n=np.array(hn),cap=b)
