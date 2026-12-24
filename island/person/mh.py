"""Loads the MakeHuman base (CC0) and mixes its shape targets."""
import numpy as np, os, glob
D=os.path.dirname(os.path.abspath(__file__))+'/makehuman/makehuman/data/'
def load():
    V=[];VT=[];F=[];FT=[];G=[];g=''
    for l in open(D+'3dobjs/base.obj'):
        s=l.split()
        if not s: continue
        if s[0]=='v': V.append([float(x) for x in s[1:4]])
        elif s[0]=='vt': VT.append([float(x) for x in s[1:3]])
        elif s[0]=='g': g=s[1]
        elif s[0]=='f': q=[a.split('/') for a in s[1:]]; F.append([int(a[0])-1 for a in q]); FT.append([int(a[1])-1 for a in q]); G.append(g)
    return np.array(V),np.array(VT),F,FT,np.array(G)
def target(V,path,w):
    for l in open(D+'targets/'+path):
        s=l.split()
        if len(s)==4 and s[0][0]!='#': V[int(s[0])]+=w*np.array([float(x) for x in s[1:]])
def person():
    V,VT,F,FT,G=load(); m='macrodetails/'
    for r,w in(('caucasian',.45),('african',.25),('asian',.30)): target(V,m+f'{r}-male-young.target',w)
    target(V,m+'universal-male-young-averagemuscle-averageweight.target',1.0)
    return V,VT,F,FT,G
