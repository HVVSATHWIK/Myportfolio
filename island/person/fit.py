"""Shapes the base head to the measured faces. Writes head.npz"""
import os, sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'; sys.path.insert(0,HERE); os.chdir(HERE)
import numpy as np, json, bpy
from mh import *
from mathutils.bvhtree import BVHTree
from mathutils import Vector
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree
V,VT,F,FT,G=person()
def lm(n): r=json.load(open(n+'.json')); p=np.array(r['p']); return p,r['w'],r['h']
p,w,h=lm('base0'); s=3.2/900; bx=(p[:,0]*w-w/2)*s; by=7.9-(p[:,1]*h-h/2)*s; bz=-p[:,2]*w*s
skin=[F[i] for i,g in enumerate(G) if (g=='body' or 'eye' in g and 'lash' not in g and g.startswith('helper')) and V[F[i]][:,1].min()>5.9]; T=BVHTree.FromPolygons([Vector(v) for v in V],skin)
B=np.stack([bx,by,bz],1); hit=np.zeros(478,bool)
for i in range(478):
    q=T.ray_cast(Vector((bx[i],by[i],9)),Vector((0,0,-1)))[0]
    if q: B[i]=q; hit[i]=q[2]>-.3
off=np.median(B[hit,2]-bz[hit]); B[~hit,2]=bz[~hit]+off
mir=cKDTree(B*[-1,1,1]).query(B)[1]                                   # each point's partner on the other side
def pose(n):                                                          # turns a photo's points to face forward, at the base head's size
    p,w,h=lm(n); P=np.stack([p[:,0]*w,-p[:,1]*h,-p[:,2]*w],1); wt=np.where(hit,1.,.3); wt[61:80]*=.5
    for _ in range(12):
        a=(P*wt[:,None]).sum(0)/wt.sum(); b=(B*wt[:,None]).sum(0)/wt.sum(); A=P-a; C=B-b; U,S_,Vt=np.linalg.svd((A*wt[:,None]).T@C); d=np.sign(np.linalg.det(U@Vt)); D_=np.diag([1,1,d]); R=U@D_@Vt; k=(S_*np.diag(D_)).sum()/(wt[:,None]*A*A).sum(); Q=k*A@R+b; e=np.linalg.norm(Q-B,axis=1); wt=np.where(hit,1.,.3)/(1+(e/.10)**2)
    print(n,'scale',round(k,5),'turn',np.degrees([np.arctan2(R[0,2],R[2,2]),np.arcsin(-R[1,2]),np.arctan2(R[1,0],R[1,1])]).round(1),'median off',np.median(e).round(3)); return Q
Q=.6*pose('blue')+.4*pose('jacket')
sym=(Q+Q[mir]*[-1,1,1])/2; Q=sym*.88+Q*.12; Q[:,2]=B[:,2]+np.clip(.55*(Q[:,2]-B[:,2]),-.12,.12)
# the mouth: part the lips in the base first, so upper and lower can move apart
low_in=[78,95,88,178,87,14,317,402,318,324,308]; up_in=[78,191,80,81,82,13,312,311,310,415,308]; lower=np.array([95,88,178,87,14,317,402,318,324, 96,89,179,86,15,316,403,319,325, 77,90,180,85,16,315,404,320,307, 146,91,181,84,17,314,405,321,375])
x0,x1=B[78,0],B[308,0]; line=np.poly1d(np.polyfit(B[up_in,0],(B[up_in,1]+B[low_in,1])/2,4)); GAP=.05
def part(X,below): f=np.clip((X[:,0]-x0)/(x1-x0),0,1); f=np.sin(np.pi*f)*((X[:,0]>x0)&(X[:,0]<x1)); X=X.copy(); X[:,1]-=GAP*f*below*np.exp(-np.maximum(line(np.clip(X[:,0],x0,x1))-X[:,1],0)/.35); return X
isl=np.zeros(478); isl[lower]=1; isl[B[:,1]<B[lower,1].min()]=1
Bp=part(B,isl); below=(V[:,1]<line(np.clip(V[:,0],x0,x1))).astype(float); Vp=part(V,below)
use=np.array([i for i in range(468) if hit[i]]); u,ix=np.unique(np.round(Bp[use],3),axis=0,return_index=True); use=use[ix]
D0=Q[use]-Bp[use]; still=np.array([[0,9,-.6],[.9,8.6,-.8],[-.9,8.6,-.8],[0,8,-1.1],[.7,7.3,-.6],[-.7,7.3,-.6],[0,6.3,.8],[.6,6.2,.3],[-.6,6.2,.3],[1.2,6,-.3],[-1.2,6,-.3],[0,6.3,-.8],[0,9.1,.3]])
f=RBFInterpolator(np.concatenate([Bp[use],still]),np.concatenate([D0,np.zeros((len(still),3))]),kernel='thin_plate_spline',smoothing=.004,neighbors=None)
M=Vp.copy(); hd=V[:,1]>5.6; fade=np.clip((V[hd,1]-5.7)/.8,0,1)[:,None]; M[hd]=Vp[hd]+f(Vp[hd])*fade
print('moved most',np.abs(M-V).max(0).round(3)); np.savez('head.npz',V=M,Q=Q,B=B,mir=mir,line=line.coeffs)
