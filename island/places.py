"""The places people can walk into: dojo, observatory and city, with their own light. Run with: python build.py places [look|bake]"""
import json,time
LAYER={k:i for i,k in enumerate(json.load(open(HERE+'walk/tiles.json')))}; MEAN=np.load(HERE+'walk/tilemean.npy')
SIZE=dict(plaster=.5,boards=.24,beam=.16,tatami=.165,stone=.30,roof=.26,metal=.3,leather=.14,asphalt=.34,paving=.24,brick=.10,paper=.3,books=.16,lawn=.22,glass=.5,flats=.5,office=.5,classic=.5,shops=.4,chart=.2,scroll=.3,rug=1,page=.3)
LONG={'beam','boards'}
class Place:
    def __init__(s,name,at,rot): s.name=name; s.V=[]; s.F=[]; s.UV=[]; s.layer=[]; s.tint=[]; s.glow=[]; s.bglow=[]; s.part=[]; s.smooth=[]; s.M=Matrix.Identity(4); s.W=Matrix.Translation(at)@Matrix.Rotation(rot,4,'Z'); s.p=0; s.parts=[{}]; s.solids=[]; s.lights=[]
    def face(s,idx,uv,m,tint=(1,1,1),glow=(0,0),smooth=False,bglow=None):
        s.F.append(tuple(idx)); s.UV.append([tuple(u) for u in uv]); s.layer.append(LAYER[m]); s.tint.append(tint); s.glow.append(glow); s.bglow.append(bglow or glow); s.part.append(s.p); s.smooth.append(smooth)
    def verts(s,pts): b=len(s.V); s.V+=[tuple(s.M@Vector(p)) for p in pts]; return b
    def quad(s,pts,m,uv=None,**k):
        """Corners go bottom-left, bottom-right, top-right, top-left as seen from the front."""
        b=s.verts(pts); P=[Vector(p) for p in pts]; z=SIZE.get(m,.3)
        if uv is None: w=(P[1]-P[0]).length/z; h=(P[3]-P[0]).length/z; uv=[(0,h),(w,h),(w,0),(0,0)] 
        elif len(uv)==2: (a,c),(d,e)=uv; uv=[(a,e),(d,e),(d,c),(a,c)]
        s.face(range(b,b+len(pts)),uv,m,**k)
    def box(s,c,d,m,rot=0,skip='',uv0=None,taper=1,**k):
        z=SIZE.get(m,.3); x,y,h=[q/2 for q in d]; keep=s.M; s.M=s.M@Matrix.Translation(c)@Matrix.Rotation(rot,4,'Z'); t=taper
        b=s.verts([(-x,-y,-h),(x,-y,-h),(x,y,-h),(-x,y,-h),(-x*t,-y*t,h),(x*t,-y*t,h),(x*t,y*t,h),(-x*t,y*t,h)])
        ox,oy=((c[0]*3.7+c[1])%1,(c[2]*2.3+c[0])%1) if uv0 is None else uv0
        for tag,f,(w,g) in(('b',(3,2,1,0),(d[0],d[1])),('t',(4,5,6,7),(d[0],d[1])),('s',(0,1,5,4),(d[0],d[2])),('e',(1,2,6,5),(d[1],d[2])),('n',(2,3,7,6),(d[0],d[2])),('w',(3,0,4,7),(d[1],d[2]))):
            if tag in skip: continue
            w/=z; g/=z; q=[(0,g),(w,g),(w,0),(0,0)]
            if m in LONG and ((g>w)==(m=='beam')): q=[(g,0),(g,w),(0,w),(0,0)] if m=='beam' else [(0,0),(0,w),(g,w),(g,0)]
            s.face([b+i for i in f],[(u+ox,v+oy) for u,v in q],m,**k)
        s.M=keep
    def tube(s,rings,m,n=14,cap=(1,1),smooth=True,vs=None,**k):
        """Rings of (centre, radius) along a path; the frame follows the path."""
        z=SIZE.get(m,.3); C=[Vector(c) for c,_ in rings]; b=len(s.V); pts=[]; prev=None
        for i,(c,rad) in enumerate(rings):
            d=(C[min(i+1,len(C)-1)]-C[max(i-1,0)]); d=d.normalized() if d.length>1e-9 else Vector((0,0,1)); u=(d.orthogonal() if prev is None else prev-d*prev.dot(d)).normalized(); prev=u; v=d.cross(u)
            pts+=[C[i]+(u*math.cos(2*math.pi*q/n)+v*math.sin(2*math.pi*q/n))*rad for q in range(n)]
        s.verts(pts); run=0; R=max(r for _,r in rings); rep=max(1,round(2*math.pi*R/z))
        for i in range(len(rings)-1):
            g=max((C[i+1]-C[i]).length,abs(rings[i+1][1]-rings[i][1]))/z
            for q in range(n):
                a,c=q/n*rep,(q+1)/n*rep; uv=[(a,-run),(c,-run),(c,-run-g),(a,-run-g)]
                if m=='beam': uv=[(y_,x_) for x_,y_ in uv]
                s.face((b+i*n+q,b+i*n+(q+1)%n,b+(i+1)*n+(q+1)%n,b+(i+1)*n+q),uv,m,smooth=smooth,**k)
            run+=g
        for e,on in((0,cap[0]),(len(rings)-1,cap[1])):
            if on and rings[e][1]>1e-4:
                o=[b+e*n+q for q in range(n)]; uv=[(.5+math.cos(2*math.pi*q/n)*rings[e][1]/z,.5+math.sin(2*math.pi*q/n)*rings[e][1]/z) for q in range(n)]
                if e==0: o=o[::-1]; uv=uv[::-1]
                s.face(o,uv,m,**k)
    def cyl(s,c,r,h,m,n=16,r2=None,**k): s.tube([((c[0],c[1],c[2]),r),((c[0],c[1],c[2]+h),r if r2 is None else r2)],m,n,**k)
    def beam(s,a,b,w,m,h=None,**k):
        a,b=Vector(a),Vector(b); keep=s.M; s.M=s.M@Matrix.Translation((a+b)/2)@(b-a).to_track_quat('X','Z').to_matrix().to_4x4(); s.box((0,0,0),((b-a).length,w,h or w),m,**k); s.M=keep
    def ball(s,c,r,m,n=12,rows=7,sq=1,**k): s.tube([((c[0],c[1],c[2]-math.cos(math.pi*i/rows)*r*sq),max(math.sin(math.pi*i/rows)*r,r*.02)) for i in range(rows+1)],m,n,**k)
    def at(s,p,rot=0,tilt=None):
        M=Matrix.Translation(p)@Matrix.Rotation(rot,4,'Z'); M=M@tilt if tilt is not None else M
        class C:
            def __enter__(q): q.k=s.M; s.M=s.M@M
            def __exit__(q,*a): s.M=q.k
        return C()
    def piece(s,name,pivot):
        s.parts.append(dict(name=name,pivot=tuple(s.W@(s.M@Vector(pivot))))); n=len(s.parts)-1
        class C:
            def __enter__(q): q.k=s.p; s.p=n
            def __exit__(q,*a): s.p=q.k
        return C()
    def solid(s,c,d,rot=0,tag=None): w=s.W@s.M@Matrix.Rotation(rot,4,'Z') if False else s.W@s.M; o=w@Vector((c[0],c[1],0)); r=w.to_euler().z+rot; s.solids.append(dict(at=[o.x,o.y],half=[d[0]/2,d[1]/2],rot=r,**({'tag':tag} if tag else {})))
    def round(s,c,r): o=s.W@s.M@Vector((c[0],c[1],0)); s.solids.append(dict(at=[o.x,o.y],r=r))
    def world(s,p): o=s.W@s.M@Vector(p); return [round(q,4) for q in o]
    def lamp(s,p,watt,color=(1,.72,.42),size=.05): s.lights.append((s.W@s.M@Vector(p),watt,color,size))
DARK=(.55,.5,.48); LANT=(1,.74,.44)
# =============================================================== dojo
D=Place('dojo',(*SITES['dojo'][:2],SITES['dojo'][2]),-.28); D.uses=[]
D.box((0,0,.10),(3.0,2.4,.24),'stone',skip='b'); D.box((0,0,.25),(2.75,2.15,.07),'boards',skip='b')
def roof_(P,w,d,h,z,over,n=9,curl=.16,thick=.05):
    rings=[]
    for k in range(n+1):
        t=k/n; s=(1-t)**1.35; ww=(w/2+over)*s+w*.27*(1-s); dd=(d/2+over)*s; zz=z+h*t; ring=[]
        for sx,ax in((-1,0),(1,1),(1,2),(-1,3)):
            for q in range(6):
                u=q/6; x,y=[(-ww*(1-2*u),-dd),(ww,-dd*(1-2*u)),(ww*(1-2*u),dd),(-ww,dd*(1-2*u))][ax]; c=(abs(2*u-1))**3*curl*(1-t)**3; ring.append((x,y,zz+c))
        rings.append(ring)
    r=24; b=P.verts([p for g in rings for p in g]); b2=P.verts([(p[0],p[1],p[2]-thick) for g in rings for p in g])
    for k in range(n):
        for q in range(r):
            a,c=rings[k][q],rings[k][(q+1)%r]; e,f=rings[k+1][q],rings[k+1][(q+1)%r]; side=q//6; ax=0 if side%2==0 else 1; g=1 if side<2 else -1; u=lambda p:p[ax]*g/.26; v0,v1=-k*.55,-(k+1)*.55
            P.face((b+k*r+q,b+k*r+(q+1)%r,b+(k+1)*r+(q+1)%r,b+(k+1)*r+q),[(u(a),v0),(u(c),v0),(u(f),v1),(u(e),v1)],'roof',smooth=True)
            P.face((b2+(k+1)*r+q,b2+(k+1)*r+(q+1)%r,b2+k*r+(q+1)%r,b2+k*r+q),[(u(e),v1),(u(f),v1),(u(c),v0),(u(a),v0)],'beam',tint=(.8,.75,.7))
    for q in range(r): P.face((b2+q,b2+(q+1)%r,b+(q+1)%r,b+q),[(q*.4,.1),(q*.4+.4,.1),(q*.4+.4,0),(q*.4,0)],'beam')
for sx in np.linspace(-1.22,1.22,6):
    for sy in(-.93,.93): D.box((sx,sy,.72),(.085,.085,.9),'beam'); D.round((sx,sy),.055)
for sy in np.linspace(-.93,.93,5)[1:-1]:
    for sx in(-1.22,1.22): D.box((sx,sy,.72),(.085,.085,.9),'beam'); D.round((sx,sy),.055)
SH=dict(tint=(1,.80,.55),glow=(.10,.62),bglow=(1.1,5.0)); IN=dict(tint=(1,.93,.80),glow=(.16,.0),bglow=(.7,.12)); z0,z1=.285,1.135; Hh=z1-z0; zc=(z0+z1)/2
def screen(x0,x1,y,out):
    """A paper wall along x. `out` is -1 if outdoors lies towards -y."""
    a,b=(x0,x1) if out<0 else (x1,x0); w=(x1-x0)/.3
    D.quad([(a,y+out*.006,z0),(b,y+out*.006,z0),(b,y+out*.006,z1),(a,y+out*.006,z1)],'paper',**SH); D.quad([(b,y-out*.006,z0),(a,y-out*.006,z0),(a,y-out*.006,z1),(b,y-out*.006,z1)],'paper',**IN)
def lattice(x0,x1,y,step=.1): 
    n=max(1,round((x1-x0)/step))
    for x in np.linspace(x0,x1,n+1): D.box((x,y,zc),(.018,.034,Hh),'beam',tint=DARK)
    for z in(.335,.52,.71,.9,1.09): D.box(((x0+x1)/2,y,z),(x1-x0,.030,.016),'beam',tint=DARK)
door=.24
for x0,x1 in((-1.1,-door),(door,1.1)): screen(x0,x1,-.8,-1); lattice(x0,x1,-.8); D.solid(((x0+x1)/2,-.8),(x1-x0,.05))
for side in(-1,1):                                      # side walls: turn the frame a quarter
    with D.at((side*1.1,0,0),side*math.pi/2): screen(-.8,.8,0,-1); lattice(-.8,.8,0); D.solid((0,0),(1.6,.05))
# back wall: outside paper as before, inside plaster with a timber frame
D.quad([(1.1,.806,z0),(-1.1,.806,z0),(-1.1,.806,z1),(1.1,.806,z1)],'paper',**SH); D.quad([(-1.1,.79,z0),(1.1,.79,z0),(1.1,.79,z1),(-1.1,.79,z1)],'plaster',tint=(.98,.93,.84)); D.solid((0,.8),(2.2,.05))
for x in np.linspace(-1.1,1.1,12): D.box((x,.812,zc),(.018,.02,Hh),'beam',tint=DARK)
for z in(.335,.52,.71,.9,1.09): D.box((0,.812,z),(2.2,.018,.016),'beam',tint=DARK)
for x in(-1.08,-.36,.36,1.08): D.box((x,.775,zc),(.05,.04,Hh),'beam')
D.box((0,.78,1.02),(2.2,.03,.035),'beam'); D.box((0,.78,.31),(2.2,.03,.05),'beam')
for sx in(-1,1):
    for sy in(-.78,): D.box((sx*1.08,sy,zc),(.05,.05,Hh),'beam')
for s,x in((0,-.12),(1,.12)):                            # two sliding doors
    with D.piece('doorL' if s==0 else 'doorR',(x,-.775,z0)):
        y=-.772; D.quad([(x-.12,y-.006,z0+.01),(x+.12,y-.006,z0+.01),(x+.12,y-.006,z1-.05),(x-.12,y-.006,z1-.05)],'paper',**SH); D.quad([(x+.12,y+.006,z0+.01),(x-.12,y+.006,z0+.01),(x-.12,y+.006,z1-.05),(x+.12,y+.006,z1-.05)],'paper',**IN)
        for q in(-.112,-.037,.037,.112): D.box((x+q,y,zc-.02),(.017 if abs(q)>.1 else .009,.024,Hh-.06),'beam',tint=DARK)
        for z in(.31,.47,.63,.79,.95,1.075): D.box((x,y,z),(.24,.022,.05 if z==.31 else .012),'beam',tint=DARK)
        D.box((x+(.085 if s==0 else -.085),y-.014,.62),(.016,.006,.05),'metal',tint=(.25,.2,.12))
D.box((0,-.785,1.115),(.50,.05,.04),'beam'); D.solid((0,-.78),(.48,.05),tag='dojo')
D.quad([(-1.1,.8,1.128),(1.1,.8,1.128),(1.1,-.8,1.128),(-1.1,-.8,1.128)],'boards',tint=(.62,.52,.44))     # ceiling
for x in np.linspace(-.9,.9,6): D.box((x,0,1.105),(.05,1.6,.045),'beam')
for y in(-.42,.42): D.box((0,y,1.075),(2.2,.06,.05),'beam')
D.box((0,0,1.17),(2.62,2.04,.07),'beam'); roof_(D,2.6,2.0,.62,1.2,.42); D.box((0,0,1.92),(1.35,1.0,.36),'plaster',tint=(.95,.88,.76),skip='bt'); D.box((0,0,1.92),(1.37,1.02,.07),'beam',skip='bt'); roof_(D,1.4,1.05,.62,2.08,.36); D.box((0,0,2.72),(.86,.09,.10),'roof')
for k in range(3): D.box((0,-1.28-k*.13,.13-k*.06),(.95,.15,.08),'stone')
D.box((0,-1.14,.235),(.95,.14,.03),'stone')
for sx in(-.75,.75): D.cyl((sx,-1.12,.92),.075,.17,'paper',10,tint=LANT,glow=(.5,1.2),bglow=(4,30)); D.cyl((sx,-1.12,1.09),.03,.02,'metal',8,tint=(.2,.2,.2))
# floor of mats, red round the edge
for i in range(5):
    for j in range(7):
        x0=-.825+i*.33; y0=-.6275+j*.165+.05; edge=i in(0,4) or j in(0,6); t=(1.25,.48,.40) if edge else (1,1,.92); D.quad([(x0,y0,z0+.009),(x0+.33,y0,z0+.009),(x0+.33,y0+.165,z0+.009),(x0,y0+.165,z0+.009)],'tatami',uv=[(0,0),(0,2),(1,2),(1,0)],tint=t)
D.box((0,.0,z0+.0035),(1.66,1.165,.011),'beam',skip='bt') if False else None
# hanging lanterns
for x in(-.62,.62):
    for y in(-.34,.40): D.beam((x,y,1.08),(x,y,1.0),.004,'leather',tint=(.1,.1,.1)); D.tube([((x,y,.86),.022),((x,y,.875),.045),((x,y,.93),.056),((x,y,.985),.045),((x,y,1.0),.022)],'paper',12,tint=(1,.80,.52),glow=(.95,1.0),bglow=(1,1)); D.lamp((x,y,.80),1.5)
# alcove: scroll, sword stand
D.quad([(-.15,.783,.60),(.15,.783,.60),(.15,.783,.98),(-.15,.783,.98)],'scroll',uv=[(0,1),(1,1),(1,0),(0,0)]); D.beam((-.17,.78,.985),(.17,.78,.985),.014,'beam'); D.beam((-.17,.78,.595),(.17,.78,.595),.016,'beam')
D.box((0,.70,.325),(.62,.13,.02),'beam',tint=(1.2,1.1,1)); [D.box((s*.28,.70,.30),(.03,.11,.04),'beam') for s in(-1,1)]; D.solid((0,.71),(.64,.13))
for s in(-1,1): D.box((s*.13,.70,.39),(.014,.05,.13),'beam',tint=(.5,.35,.3)); D.box((s*.13,.70,.34),(.02,.09,.012),'beam',tint=(.5,.35,.3))
for k,(z,c) in enumerate([(.375,(.10,.10,.12)),(.425,(.50,.08,.07))]):
    pts=[((-.21+i*.034,.672,z+.022-.0045*(i-5)**2*.2),.0075) for i in range(12)]; D.tube(pts,'leather',8,tint=c); D.tube([((.166+i*.018,.672,z+.004-.002*i),.0068) for i in range(6)],'leather',8,tint=(.85,.80,.68)); D.cyl((.158,.672,z+.004),.0145,.004,'metal',12,tint=(.8,.66,.35)) if False else D.box((.163,.672,z+.004),(.005,.028,.028),'metal',tint=(.9,.72,.36))
# rack of wooden swords and staffs
with D.at((-.72,.74,0)):
    for x in(-.20,.20): D.box((x,.01,.60),(.025,.03,.50),'beam')
    for k in range(5):
        z=.42+k*.095; pts=[((-.27+i*.05,-.022,z+.006*math.sin(i/11*math.pi)),.0075 if i<9 else .0085) for i in range(12)]; D.tube(pts,'beam',8,tint=[(2.1,1.8,1.5),(1.2,1,.9),(2.4,2.1,1.7),(.7,.6,.6),(1.9,1.4,1.1)][k])
        for x in(-.20,.20): D.box((x,-.02,z-.012),(.014,.036,.010),'beam')
with D.at((.72,.72,0)):
    D.box((0,.02,.33),(.42,.09,.04),'beam'); D.box((0,.045,.72),(.42,.03,.03),'beam'); D.solid((0,.02),(.44,.12))
    for k in range(6): x=-.17+k*.068; D.tube([((x,.0,.345),.008),((x,.036,.93 if k%2 else 1.0),.008)],'beam',8,tint=(2.2,1.7,1.3) if k%2 else (.9,.7,.6))
    for k in(0,4): x=-.17+k*.068; D.tube([((x,.036,1.0),.008),((x+.004,.03,1.05),.011),((x+.018,.028,1.085),.002)],'metal',8)
# belts on the left wall, from white to black
with D.at((-1.075,0,0),-math.pi/2+math.pi):
    pass
for k,c in enumerate([(1,1,.97),(1,.80,.12),(.12,.55,.22),(.13,.30,.72),(.42,.22,.12),(.55,.53,.5),(.05,.05,.055)]):
    y=-.36+k*.12; D.box((-1.068,y,.86),(.018,.018,.018),'metal',tint=(.8,.66,.35))
    for s in(-1,1): D.box((-1.062,y+s*.013,.755-.02*(s>0)),(.007,.017,.20),'leather',tint=tuple(q*1.5 for q in c))
    D.box((-1.057,y,.845),(.012,.046,.022),'leather',tint=tuple(q*1.5 for q in c))
D.box((-1.075,0,.86),(.012,.86,.05),'beam')
# big drum
with D.at((-.86,.42,0),-.75):
    for s in(-1,1): D.beam((s*.11,-.075,z0),(-s*.085,-.075,.47),.022,'beam'); D.beam((s*.11,.075,z0),(-s*.085,.075,.47),.022,'beam')
    D.beam((0,-.09,.375),(0,.09,.375),.02,'beam'); D.round((0,0),.15)
    with D.piece('drum',(0,0,.56)):
        D.tube([((0,-.13,.56),.118),((0,-.065,.56),.142),((0,0,.56),.150),((0,.065,.56),.142),((0,.13,.56),.118)],'beam',24,cap=(0,0),tint=(1.9,.55,.42))
        for s in(-1,1): 
            D.tube([((0,s*.128,.56),.1215),((0,s*.137,.56),.119)],'leather',24,cap=(s<0,s>0),tint=(1.42,1.30,1.08))
            for q in range(20): a=q/20*2*math.pi; D.box((math.cos(a)*.1245,s*.118,.56+math.sin(a)*.1245),(.009,.009,.009),'metal',tint=(.35,.3,.24))
    D.tube([((-.10,-.16,.30),.006),((-.02,-.20,.312),.006)],'beam',8,tint=(2.4,2,1.6)); D.tube([((-.02,-.16,.30),.006),((.06,-.19,.302),.006)],'beam',8,tint=(2.4,2,1.6))
D.uses.append(dict(kind='drum',at=D.world((-.80,.32,.55)),reach=.36,say='Hit the drum'))
# punch bag
D.box((.88,-.42,1.085),(.09,.09,.03),'metal',tint=(.3,.3,.32))
with D.piece('bag',(.88,-.42,1.07)):
    for a in range(4): D.beam((.88,-.42,1.07),(.88+math.cos(a*1.571)*.045,-.42+math.sin(a*1.571)*.045,.93),.004,'metal')
    D.tube([((.88,-.42,.565),.04),((.88,-.42,.575),.058),((.88,-.42,.92),.058),((.88,-.42,.93),.05)],'leather',18,tint=(.75,.12,.10)); D.cyl((.88,-.42,.70),.0592,.07,'leather',18,cap=(0,0),tint=(.12,.12,.13))
D.round((.88,-.42),.075); D.uses.append(dict(kind='bag',at=D.world((.88,-.42,.72)),reach=.28,say='Punch the bag'))
# wooden training dummy
with D.at((.86,.30,0),.9):
    D.box((0,0,.30),(.20,.20,.03),'beam'); D.round((0,0),.09)
    with D.piece('dummy',(0,0,.31)):
        D.tube([((0,0,.31),.042),((0,0,.70),.042),((0,0,.71),.034)],'beam',16,tint=(1.9,1.5,1.2))
        for a,z in((.35,.61),(-.35,.61),(0,.53)): D.tube([((0,0,z),.013),((math.sin(a)*.15,-math.cos(a)*.15,z),.009)],'beam',10,tint=(2.3,1.9,1.5))
        D.tube([((0,-.02,.44),.015),((0,-.10,.42),.014),((0,-.13,.36),.012)],'beam',10,tint=(2.3,1.9,1.5))
D.uses.append(dict(kind='dummy',at=D.world((.86,.30,.55)),reach=.27,say='Strike the wooden dummy'))
# bench, cushions, bucket
D.box((-.97,-.42,.365),(.13,.50,.02),'beam',tint=(1.5,1.3,1.1)); [D.box((-.97,-.42+s*.19,.32),(.11,.025,.07),'beam') for s in(-1,1)]; D.solid((-.97,-.42),(.14,.52))
for k in range(4): D.box((-.97,-.58,.385+k*.02),(.105,.105,.018),'leather',rot=k*.08,tint=[(.25,.32,.60),(.62,.18,.16)][k%2])
D.tube([((-.97,-.30,.376),.022),((-.97,-.30,.43),.028)],'beam',12,cap=(1,0),tint=(2,1.7,1.4)); D.tube([((-.97,-.42,.376),.013),((-.97,-.42,.42),.013),((-.97,-.42,.432),.005)],'metal',10,tint=(.3,.5,.7))
# the game, on the right wall
with D.at((1.085,.02,0),-math.pi/2):
    D.box((0,.012,.74),(.50,.02,.335),'beam',tint=(.45,.4,.4)); D.quad([(-.235,-.0005,.593),(.235,-.0005,.593),(.235,-.0005,.887),(-.235,-.0005,.887)],'screen-dojo',uv=[(0,.625),(1,.625),(1,0),(0,0)],glow=(1,1),bglow=(.35,.35))
D.uses.append(dict(kind='link',href='https://rl-playground-gamma.vercel.app/',at=D.world((1.05,.02,.74)),reach=.40,say='Play Robo Dojo'))
def robot(P,tag,body,trim):
    """Stands about 0.31 tall at the origin, facing -y."""
    m='metal'; g=(1.05,1.02,.98)
    with P.piece(tag+'-legs',(0,0,0)):
        for s in(-1,1): P.box((s*.030,0,.055),(.034,.040,.062),m,tint=body); P.box((s*.030,-.006,.012),(.038,.062,.024),m,tint=trim); P.box((s*.028,0,.104),(.026,.030,.045),m,tint=g)
        P.box((0,0,.130),(.086,.050,.022),m,tint=trim)
    with P.piece(tag+'-top',(0,0,.14)):
        P.box((0,0,.180),(.104,.062,.080),m,tint=g,taper=1.12); P.box((0,-.036,.185),(.046,.010,.040),m,tint=body); P.box((0,-.042,.187),(.018,.004,.018),'paper',tint=(1,.62,.22) if body[0]>.5 else (.35,.85,1),glow=(1,1),bglow=(0,0)); P.box((0,0,.146),(.108,.066,.012),'leather',tint=body)
        P.box((0,0,.232),(.024,.024,.022),m,tint=trim); P.box((0,-.002,.268),(.062,.056,.054),m,tint=g); P.box((0,-.031,.272),(.046,.004,.012),'paper',tint=(1,.62,.22) if body[0]>.5 else (.35,.85,1),glow=(1,1),bglow=(0,0)); P.box((0,.004,.302),(.012,.050,.022),m,tint=body)
        for s in(-1,1): P.box((s*.070,0,.206),(.036,.046,.036),m,tint=body)
    for s,n in((-1,'-left'),(1,'-right')):
        with P.piece(tag+n,(s*.070,0,.206)): P.box((s*.072,-.010,.170),(.024,.026,.052),m,tint=g); P.beam((s*.070,-.016,.150),(s*.046,-.074,.172),.024,m,tint=g); P.box((s*.042,-.086,.176),(.036,.032,.034),m,tint=body)
with D.at((-.12,-.02,z0+.009),math.pi/2+.1): robot(D,'red',(1.0,.13,.10),(.10,.10,.11))
with D.at((.14,.0,z0+.009),-math.pi/2+.1): robot(D,'blue',(.10,.27,.95),(.10,.10,.11))
D.round((.01,-.01),.22)
# =============================================================== observatory
O=Place('dome',(*SITES['dome'][:2],SITES['dome'][2]),.12); O.uses=[]
O.tube([((0,0,-.2),1.1),((0,0,.10),1.1)],'stone',48,cap=(0,0),smooth=True); DA=math.radians(-78); wins=[k/8*2*math.pi+.2 for k in range(8) if k!=6]
def arc(a0,a1,r,z0_,z1_,m,inward=False,step=.14,**k):
    n=max(1,int(abs(a1-a0)/step+.99)); z=SIZE[m]
    for q in range(n):
        a,b=a0+(a1-a0)*q/n,a0+(a1-a0)*(q+1)/n; p=lambda t,h:(math.cos(t)*r,math.sin(t)*r,h); u0,u1=a*r/z,b*r/z; o=O.verts([p(a,z0_),p(b,z0_),p(b,z1_),p(a,z1_)]); uv=[(u0,-z0_/z),(u1,-z0_/z),(u1,-z1_/z),(u0,-z1_/z)]
        O.face([o,o+1,o+2,o+3][::-1 if inward else 1],uv[::-1 if inward else 1],m,smooth=True,**k)
RO,RI=.80,.755; W2=.112; D2=.17; gaps=sorted([(a,W2,.33,.67) for a in wins]+[(DA+2*math.pi,D2,.10,.52)]); a=gaps[0][0]-gaps[0][1]
WT=dict(tint=(1,.985,.95))
for i,(c,hw,lo,hi) in enumerate(gaps):
    nx=gaps[(i+1)%len(gaps)]; n0=nx[0]-nx[1]+(2*math.pi if i==len(gaps)-1 else 0); arc(c+hw,n0,RO,.10,.82,'plaster',**WT); arc(c+hw,n0,RI,.10,.82,'plaster',True,tint=(.94,.90,.82))
    arc(c-hw,c+hw,RO,hi,.82,'plaster',**WT); arc(c-hw,c+hw,RI,hi,.82,'plaster',True,tint=(.94,.90,.82))
    if lo>.11: arc(c-hw,c+hw,RO,.10,lo,'plaster',**WT); arc(c-hw,c+hw,RI,.10,lo,'plaster',True,tint=(.94,.90,.82))
    with O.at((0,0,0),c):                                # frame; x points outwards
        s=math.sin(hw)*RO; x=(RO+RI)/2
        for q in(-1,1): O.box((x-.004,q*s,(lo+hi)/2),(.075,.018,hi-lo+.02),'beam')
        O.box((x-.004,0,hi),(.078,2*s+.03,.02),'beam')
        if lo>.11:
            O.box((x-.008,0,lo),(.10,2*s+.04,.02),'beam'); O.box((x,0,(lo+hi)/2),(.012,.010,hi-lo),'beam'); O.box((x,0,(lo+hi)/2+.02),(.012,2*s,.008),'beam')
            O.quad([(RO-.012,-s,lo),(RO-.012,s,lo),(RO-.012,s,hi),(RO-.012,-s,hi)],'paper',tint=(1,.78,.48),glow=(.10,.95),bglow=(.0,3.0))
        else: O.solid((x,0),(.06,2*s),tag='dome')
for i,(c,hw,lo,hi) in enumerate(gaps):                   # walls as solids, open at the door
    nx=gaps[(i+1)%len(gaps)]; n0=nx[0]-nx[1]+(2*math.pi if i==len(gaps)-1 else 0); s0=c+hw if lo<.11 else c-hw
    for q in range(4): t=s0+(n0-s0)*(q+.5)/4; w_=(n0-s0)/4*.79+.01; keep=O.M; O.M=O.M@Matrix.Rotation(t,4,'Z'); O.solid((.778,0),(.05,w_)); O.M=keep
arc(0,2*math.pi,.86,.80,.87,'metal',tint=(.30,.29,.30)); arc(0,2*math.pi,.745,.80,.87,'metal',True,tint=(.42,.42,.44))
n=48; 
def flatring(r0,r1,z,m,up,**k):
    b=O.verts([(math.cos(2*math.pi*q/n)*r,math.sin(2*math.pi*q/n)*r,z) for r in(r0,r1) for q in range(n)]); z_=SIZE[m]
    for q in range(n): f=(b+q,b+n+q,b+n+(q+1)%n,b+(q+1)%n); f=f if up else f[::-1]; O.face(f,[(O.V[i][0]/z_,O.V[i][1]/z_) for i in f],m,**k)
flatring(.79,1.1,.10,'stone',True); flatring(.0001,.80,.10,'boards',True); flatring(.745,.86,.87,'metal',True,tint=(.30,.29,.30)); flatring(.745,.86,.80,'metal',False,tint=(.30,.29,.30))
nn,mm=48,14; slitc=math.radians(270); hw=.27
def shell(r,inward,m,**k):
    b=O.verts([(math.cos(2*math.pi*q/nn)*math.cos(j/mm*math.pi/2)*r,math.sin(2*math.pi*q/nn)*math.cos(j/mm*math.pi/2)*r,.87+math.sin(j/mm*math.pi/2)*r) for j in range(mm+1) for q in range(nn)])
    for j in range(mm):
        for q in range(nn):
            t=2*math.pi*(q+.5)/nn
            if abs(t-slitc)<hw and j>1: continue
            f=(b+j*nn+q,b+j*nn+(q+1)%nn,b+(j+1)*nn+(q+1)%nn,b+(j+1)*nn+q); uv=[(q*.21,-j*.25),((q+1)*.21,-j*.25),((q+1)*.21,-(j+1)*.25),(q*.21,-(j+1)*.25)]; O.face(f[::-1] if inward else f,uv[::-1] if inward else uv,m,smooth=True,**k)
shell(.80,False,'metal',tint=(1.28,1.25,1.18)); shell(.765,True,'metal',tint=(.62,.64,.70))
for q in range(12):                                      # ribs inside
    t=2*math.pi*(q+.5)/12
    if abs((t-slitc+math.pi)%(2*math.pi)-math.pi)<.35: continue
    O.tube([((math.cos(t)*math.cos(e)*.758,math.sin(t)*math.cos(e)*.758,.87+math.sin(e)*.758),.009) for e in np.linspace(0,1.45,9)],'metal',6,cap=(0,0),tint=(.35,.36,.40))
for s in(-1,1):                                          # edges of the opening
    t=slitc+s*.262; O.tube([((math.cos(t)*math.cos(e)*.785,math.sin(t)*math.cos(e)*.785,.87+math.sin(e)*.785),.022) for e in np.linspace(.22,1.5,10)],'metal',8,tint=(.4,.4,.42))
with O.at((0,0,0),DA):                                   # door, hinged on one side; x points outwards
    s=math.sin(D2)*.79
    with O.piece('door',(.775,-s,.10)):
        O.box((.775,0,.31),(.022,2*s-.012,.415),'beam',tint=(1.5,1.35,1.2))
        for z in(.20,.33,.45): 
            for sx in(-1,1): O.box((.775+sx*.012,0,z),(.004,2*s-.07,.075),'beam',tint=(1.1,.95,.85))
        for sx in(-1,1): O.ball((.775+sx*.020,s-.03,.30),.009,'metal',10,6,tint=(.95,.76,.38))
    O.box((1.0,0,.055),(.24,.42,.07),'stone'); 
    O.lamp((.98,0,.60),.35); O.box((.835,0,.60),(.05,.06,.05),'paper',tint=LANT,glow=(.5,1.1),bglow=(3,24))
b=O.verts([(math.cos(2*math.pi*q/40)*.40,math.sin(2*math.pi*q/40)*.40,.104) for q in range(40)]); O.face(range(b,b+40),[(.5+.49*math.cos(2*math.pi*q/40),.5+.49*math.sin(2*math.pi*q/40)) for q in range(40)],'rug',tint=(1.2,1.2,1.2))
# the telescope, on a heavy mount
O.tube([((0,0,.104),.105),((0,0,.12),.105),((0,0,.135),.062),((0,0,.33),.050),((0,0,.34),.062),((0,0,.365),.062)],'metal',24,smooth=False,tint=(.34,.37,.43)); O.round((0,0),.15)
for q in range(8): a_=q/8*2*math.pi; O.cyl((math.cos(a_)*.09,math.sin(a_)*.09,.118),.007,.008,'metal',6,tint=(.8,.8,.8))
T=(0,0,.44)
with O.piece('scope',T):
    for s in(-1,1): O.box((s*.075,0,.415),(.018,.07,.13),'metal',tint=(.34,.37,.43))
    O.box((0,0,.358),(.168,.075,.018),'metal',tint=(.34,.37,.43)); O.tube([((-.10,0,.44),.022),((.10,0,.44),.022)],'metal',16,tint=(.95,.76,.38))
    e=math.radians(48); d=Vector((0,-math.cos(e),math.sin(e))); c0=Vector(T); at_=lambda t,o=(0,0,0):tuple(c0+d*t+Vector(o)); up=Vector((0,math.sin(e),math.cos(e)))
    O.tube([(at_(-.27),.040),(at_(-.255),.055),(at_(-.10),.055),(at_(.30),.055),(at_(.30),.064),(at_(.40),.064)],'metal',28,cap=(1,0),tint=(1.30,1.29,1.25)); O.tube([(at_(.40),.0635),(at_(.40),.056),(at_(.30),.056)],'metal',28,cap=(0,0),tint=(.10,.10,.11)); O.tube([(at_(.305),.0555),(at_(.31),.0555)],'glass',28,cap=(0,1),tint=(.5,.6,.9))
    for t in(-.12,.12,.29): O.tube([(at_(t),.058),(at_(t+.018),.058)],'metal',28,tint=(.95,.76,.38))
    O.tube([(at_(-.27),.020),(at_(-.33),.020),(at_(-.33),.014),(at_(-.37),.014),(at_(-.37),.020),(at_(-.395),.020)],'metal',16,tint=(.16,.16,.18)); O.box(tuple(c0+d*-.30+up*-.03),(.016,.016,.02),'metal',tint=(.9,.72,.36))
    for t in(-.10,.08): O.box(tuple(c0+d*t+up*.070),(.012,.016,.034),'metal',tint=(.3,.3,.32))
    o_=tuple(up*.092); O.tube([(at_(-.20,o_),.010),(at_(-.15,o_),.014),(at_(.12,o_),.014),(at_(.12,o_),.018),(at_(.17,o_),.018)],'metal',14,tint=(.16,.16,.18))
O.uses.append(dict(kind='scope',at=O.world((0,0,.40)),reach=.36,say='Turn the telescope'))
def spot(deg,r): t=math.radians(deg); return (math.cos(t)*r,math.sin(t)*r,.10),t-math.pi/2           # local -y faces the middle
p,t=spot(168,.575)
with O.at(p,t):                                          # desk with two screens
    O.box((0,0,.140),(.50,.19,.016),'beam',tint=(1.6,1.35,1.15)); O.solid((0,0),(.50,.20))
    for s in(-1,1): O.box((s*.20,0,.066),(.09,.17,.132),'beam',tint=(1.1,.95,.85)); [O.box((s*.20,-.087,.030+k*.04),(.076,.006,.034),'beam',tint=(1.5,1.3,1.1)) for k in range(3)]; [O.box((s*.20,-.092,.032+k*.04),(.022,.006,.005),'metal',tint=(.9,.72,.36)) for k in range(3)]
    for s,m,uv in((-1,'screen-litas',[(0,.625),(1,.625),(1,0),(0,0)]),(1,'chart',[(0,.81),(1,.81),(1,.19),(0,.19)])):
        with O.at((s*.115,.045,.148),-s*.22): O.box((0,0,.004),(.08,.05,.008),'metal',tint=(.2,.2,.22)); O.box((0,.012,.035),(.016,.010,.06),'metal',tint=(.2,.2,.22)); O.box((0,0,.110),(.212,.012,.136),'metal',tint=(.12,.12,.13)); O.quad([(-.100,-.0065,.0485),(.100,-.0065,.0485),(.100,-.0065,.1735),(-.100,-.0065,.1735)],m,uv=uv,glow=(1,1) if m!='chart' else (.55,.55),bglow=(.5,.5))
    O.box((-.02,-.055,.151),(.13,.045,.006),'metal',tint=(.22,.22,.24)); [O.box((-.071+k*.0113,-.055+j*.0115,.1553),(.0095,.0095,.003),'metal',tint=(.10,.10,.11)) for k in range(11) for j in(-1,0,1)]; O.box((.075,-.055,.151),(.015,.024,.007),'metal',tint=(.12,.12,.13))
    O.tube([((.215,-.05,.148),.011),((.215,-.05,.172),.012)],'plaster',12,cap=(1,0),tint=(.75,.25,.2))
    O.cyl((-.225,.05,.148),.018,.005,'metal',12,tint=(.15,.3,.25)); O.beam((-.225,.05,.15),(-.225,.05,.235),.005,'metal',tint=(.9,.72,.36)); O.tube([((-.225,.05,.225),.030),((-.225,.05,.255),.016)],'metal',14,tint=(.15,.42,.33)); O.ball((-.225,.05,.228),.010,'paper',8,5,tint=(1,.8,.5),glow=(1,1),bglow=(6,6)); O.lamp((-.225,.03,.20),.10,size=.02)
    with O.at((.03,-.17,0),.3): O.cyl((0,0,.085),.045,.014,'leather',18,tint=(.55,.16,.12)); O.cyl((0,0,0),.006,.085,'metal',8); [O.beam((0,0,.012),(math.cos(k*1.2566)*.045,math.sin(k*1.2566)*.045,.006),.007,'metal',tint=(.3,.3,.32)) for k in range(5)]
O.uses.append(dict(kind='link',href='https://litasdark.vercel.app/',at=O.world((math.cos(math.radians(168))*.50,math.sin(math.radians(168))*.50,.25)),reach=.33,say='Open LitasDark'))
p,t=spot(79,.665)
with O.at(p,t):                                          # books
    O.box((0,.045,.26),(.40,.012,.52),'beam'); O.solid((0,0),(.42,.11))
    for s in(-1,1): O.box((s*.20,0,.26),(.014,.10,.52),'beam',tint=(1.4,1.2,1))
    for z in(.01,.137,.264,.391,.518): O.box((0,0,z),(.40,.10,.013),'beam',tint=(1.4,1.2,1))
    for k in range(4): z=.0165+k*.127; O.quad([(-.193,-.030,z),(.193,-.030,z),(.193,-.030,z+.112),(-.193,-.030,z+.112)],'books',uv=[(k*.23,.482 if k%2 else .982),(k*.23+1.55,.482 if k%2 else .982),(k*.23+1.55,.03 if k%2 else .53),(k*.23,.03 if k%2 else .53)])
    O.ball((-.12,0,.575),.045,'chart',16,10,tint=(1.5,1.5,1.5)); O.cyl((-.12,0,.524),.024,.008,'beam',14)
p,t=spot(123,.665)
with O.at(p,t):                                          # instrument rack
    O.box((0,0,.19),(.24,.11,.38),'metal',tint=(.26,.29,.33)); O.solid((0,0),(.25,.12)); q=random.Random(3)
    for k in range(4):
        z=.055+k*.088; O.box((0,-.057,z),(.218,.006,.078),'metal',tint=[(.62,.64,.66),(.50,.53,.57)][k%2])
        for j in range(3 if k%2 else 2): x=-.075+j*(.05 if k%2 else .066); O.tube([((x,-.060,z+.005),.022 if k%2==0 else .014),((x,-.066,z+.005),.022 if k%2==0 else .014)],'plaster',18,tint=(1.1,1.08,1.0) if k%2==0 else (.12,.12,.13)); O.beam((x,-.0675,z+.005),(x+.012*math.cos(k*2+j),-.0675,z+.005+.014),.0022,'metal',tint=(.8,.1,.08) if k%2==0 else (1,1,1))
        for j in range(5): O.box((.045+j*.013,-.061,z+.018),(.007,.004,.007),'paper',tint=[(.25,1,.4),(1,.65,.2),(1,.25,.2)][q.randrange(3)],glow=(1,1),bglow=(.3,.3))
        O.box((.07,-.061,z-.012),(.066,.003,.024),'paper',tint=(.25,.85,.75),glow=(.8,.8),bglow=(.3,.3))
p,t=spot(236,.60)
with O.at(p,t):                                          # a page on an easel
    for s in(-1,1): O.beam((s*.085,.02,0),(s*.03,.035,.46),.012,'beam',tint=(1.6,1.35,1.15))
    O.beam((0,.12,0),(0,.045,.44),.012,'beam',tint=(1.6,1.35,1.15)); O.round((0,.03),.10); tilt=Matrix.Rotation(-.10,4,'X')
    with O.at((0,.004,.15),0,tilt):
        O.box((0,.010,.145),(.232,.012,.312),'beam',tint=(1.3,1.1,1)); O.quad([(-.105,-.0005,0),(.105,-.0005,0),(.105,-.0005,.29),(-.105,-.0005,.29)],'page',uv=[(.003,1),(.497,1),(.497,0),(.003,0)],glow=(.30,.30),bglow=(.1,.1)); O.box((0,-.006,-.010),(.25,.03,.012),'beam',tint=(1.6,1.35,1.15))
O.uses.append(dict(kind='page',at=O.world((math.cos(math.radians(236))*.52,math.sin(math.radians(236))*.52,.40)),reach=.33,say='Turn the page dark'))
p,t=spot(326,.56)
with O.at(p,t):                                          # planets on a small table
    O.cyl((0,0,.125),.115,.012,'beam',24,tint=(1.6,1.35,1.15)); O.cyl((0,0,0),.012,.125,'beam',10); O.cyl((0,0,0),.05,.012,'beam',16); O.round((0,0),.12); O.cyl((0,0,.137),.035,.010,'metal',20,tint=(.95,.76,.38)); O.cyl((0,0,.147),.004,.055,'metal',8,tint=(.95,.76,.38)); O.ball((0,0,.215),.022,'paper',16,10,tint=(1,.78,.35),glow=(1.1,1.1),bglow=(7,7)); O.lamp((0,-.05,.26),.10,size=.03)
    for k,(r_,z,b_,c) in enumerate([(.045,.165,.0065,(.75,.6,.5)),(.075,.175,.011,(.35,.6,1.1)),(.105,.185,.015,(1.2,.85,.5))]):
        with O.piece('planet%d'%k,(0,0,z)):
            a_=k*2.2; x,y=math.cos(a_)*r_,math.sin(a_)*r_; O.beam((0,0,z),(x,y,z),.0035,'metal',tint=(.95,.76,.38)); O.beam((x,y,z),(x,y,.215-b_),.003,'metal',tint=(.95,.76,.38)); O.ball((x,y,.215),b_,'plaster',12,8,tint=c)
            if k==2: O.tube([((x,y,.2145),.026),((x,y,.2155),.026)],'metal',20,tint=(.9,.75,.5))
for deg in(34,349,214,191.5):                            # charts between the windows
    p,t=spot(deg,.735)
    with O.at(p,t): O.box((0,.006,.40),(.185,.012,.185),'beam',tint=(1.2,1,.9)); O.quad([(-.083,-.0008,.317),(.083,-.0008,.317),(.083,-.0008,.483),(-.083,-.0008,.483)],'chart',uv=[(0,1),(1,1),(1,0),(0,0)],tint=(1.3,1.3,1.3))
for deg in(56.5,146.5,326.5,191.5,304):
    p,t=spot(deg,.735)
    with O.at(p,t): O.box((0,0,.64),(.03,.03,.012),'metal',tint=(.9,.72,.36)); O.tube([((0,-.018,.645),.012),((0,-.018,.69),.022)],'paper',12,tint=(1,.80,.52),glow=(.95,1.0),bglow=(5,5)); O.lamp((0,-.07,.70),.32)
# =============================================================== city: one metre is 0.04
C=Place('city',(*SITES['city'][:2],SITES['city'][2]),-.12); C.uses=[]; Q=random.Random(12); G=.06
RW=.30; BX=(3.5-4*RW)/3; BY=(3.1-4*RW)/3; X0=lambda i:-1.75+RW+i*(BX+RW); Y0=lambda j:-1.55+RW+j*(BY+RW)
C.box((0,0,-.02),(3.5,3.1,.16),'paving',skip='tb',tint=(.8,.8,.8)); C.quad([(-1.75,-1.55,G),(1.75,-1.55,G),(1.75,1.55,G),(-1.75,1.55,G)],'asphalt')
WHITE=dict(tint=(1.15,1.15,1.1)); rx=[-1.75+RW/2+i*(BX+RW) for i in range(4)]; ry=[-1.55+RW/2+j*(BY+RW) for j in range(4)]
def stripe(x,y,w,d): C.quad([(x-w/2,y-d/2,G+.0009),(x+w/2,y-d/2,G+.0009),(x+w/2,y+d/2,G+.0009),(x-w/2,y+d/2,G+.0009)],'plaster',**WHITE)
for i in range(4):
    for j in range(3):
        for k in range(5): stripe(rx[i],Y0(j)+.075+(BY-.15)*(k+.5)/5,.005,.050)
        for e in(.030,BY-.030):
            for k in range(7): stripe(rx[i]-.105+k*.035,Y0(j)+e,.018,.05) if 0<i<3 or 0<j or True else None
for j in range(4):
    for i in range(3):
        for k in range(6): stripe(X0(i)+.075+(BX-.15)*(k+.5)/6,ry[j],.055,.005)
        for e in(.030,BX-.030):
            for k in range(7): stripe(X0(i)+e,ry[j]-.105+k*.035,.05,.018)
def tree(x,y,s=1):
    C.cyl((x,y,G+.006),.007*s,.075*s,'beam',6,tint=(.9,.9,.9),cap=(0,0)); q=Q.random()
    for k in range(4):
        a=k*1.9+q*6; r_=0 if k==0 else .026*s; R_=(.044 if k==0 else .033)*s; c=(x+math.cos(a)*r_,y+math.sin(a)*r_,G+(.118 if k==0 else .090+.012*k)*s); n_=8; b=len(C.V)
        rings=[(c[2]-math.cos(math.pi*i/5)*R_,max(math.sin(math.pi*i/5),.05)*R_) for i in range(6)]; pts=[]
        for z,r2 in rings: pts+=[(c[0]+math.cos(2*math.pi*u/n_)*r2*Q.uniform(.82,1.18),c[1]+math.sin(2*math.pi*u/n_)*r2*Q.uniform(.82,1.18),z+Q.uniform(-.1,.1)*R_) for u in range(n_)]
        C.verts(pts); g=Q.uniform(.75,1.15)
        for i in range(5):
            for u in range(n_): C.face((b+i*n_+u,b+i*n_+(u+1)%n_,b+(i+1)*n_+(u+1)%n_,b+(i+1)*n_+u),[(u*.09,-i*.09),(u*.09+.09,-i*.09),(u*.09+.09,-i*.09-.09),(u*.09,-i*.09-.09)],'lawn',tint=(g*1.1,g*1.05,g*.8),smooth=True)
def car(x,y,rot,c,part=None):
    prof=[(-.088,.014),(-.090,.030),(-.080,.036),(-.050,.038),(-.030,.056),(.030,.057),(.058,.040),(.088,.037),(.090,.022),(.086,.014)]; w=.036
    def body():
        with C.at((x,y,G+.001),rot):
            n_=len(prof); b=C.verts([(px_,s*(w if pz<.045 else w*.80),pz) for s in(-1,1) for px_,pz in prof])
            for i in range(n_-1):
                gl=i in(3,5); f=(b+i,b+i+1,b+n_+i+1,b+n_+i); C.face(f,[(0,0),(0,.2),(.2,.2),(.2,0)],'metal',tint=(.10,.13,.17) if gl else c)
            C.face([b+i for i in range(n_)][::-1],[(p_[0]*2,-p_[1]*2) for p_ in prof][::-1],'metal',tint=c); C.face([b+n_+i for i in range(n_)],[(p_[0]*2,-p_[1]*2) for p_ in prof],'metal',tint=c)
            for s in(-1,1):
                y_=s*(w*.80+.0045); o=[(-.046,y_*1.06,.0385),(.050,y_*1.06,.0400),(.026,y_,.0545),(-.028,y_,.0535)]; o=o if s<0 else o[::-1]; b2=C.verts(o); C.face(range(b2,b2+4),[(0,0),(.2,0),(.2,.1),(0,.1)],'metal',tint=(.10,.13,.17)); C.box((0,s*(w+.0002),.030),(.003,.0008,.018),'metal',tint=tuple(q*.5 for q in c))
                for wx in(-.056,.056): C.tube([((wx,s*(w-.010),.014),.0145),((wx,s*(w+.002),.014),.0145)],'leather',12,tint=(.10,.10,.11)); C.tube([((wx,s*(w+.002),.014),.008),((wx,s*(w+.0028),.014),.008)],'metal',8)
                C.box((.089,s*.025,.029),(.004,.012,.007),'paper',tint=(1,.95,.82),glow=(.5,1.3),bglow=(0,1.2)); C.box((-.089,s*.025,.031),(.003,.012,.006),'paper',tint=(1,.10,.07),glow=(.25,1),bglow=(0,.3))
    if part:
        with C.piece(part,(0,0,0)) if False else C.piece(part,(x,y,G)): body()
    else: body(); C.solid((x+0,y),(.185,.08),rot)
PAINT=[(.85,.14,.11),(.92,.92,.90),(.13,.14,.16),(.18,.34,.62),(.66,.68,.71),(.93,.66,.14),(.20,.42,.34)]
def streetlamp(x,y,a):
    C.tube([((x,y,G+.006),.0055),((x,y,G+.02),.0035),((x,y,G+.215),.0025),((x+math.cos(a)*.018,y+math.sin(a)*.018,G+.232),.0022),((x+math.cos(a)*.052,y+math.sin(a)*.052,G+.234),.0022)],'metal',6,tint=(.20,.22,.24)); C.box((x+math.cos(a)*.060,y+math.sin(a)*.060,G+.2325),(.030,.011,.005),'metal',rot=a,tint=(.20,.22,.24)); C.box((x+math.cos(a)*.060,y+math.sin(a)*.060,G+.2295),(.025,.009,.002),'paper',rot=a,tint=(1,.86,.62),glow=(.4,1.5),bglow=(0,0)); C.lamp((x+math.cos(a)*.060,y+math.sin(a)*.060,G+.222),-.10,(1,.78,.5),.012); C.round((x,y),.007)
def signal(x,y,a):
    C.cyl((x,y,G+.006),.003,.125,'metal',6,tint=(.18,.19,.2)); C.box((x,y,G+.128),(.012,.012,.034),'metal',rot=a,tint=(.08,.08,.09))
    for k,c in enumerate([(.25,1,.45),(1,.7,.15),(1,.18,.12)]): C.box((x+math.cos(a)*.0065,y+math.sin(a)*.0065,G+.118+k*.0098),(.002,.007,.007),'paper',rot=a,tint=c,glow=(1.1,1.3) if k==(0 if abs(math.sin(a))<.5 else 2) else (.08,.08),bglow=(0,0))
def shopfront(p0,p1,out,z,h):
    L_=(Vector(p1)-Vector(p0)).length; k=max(1,round(L_/.20)); d=(Vector(p1)-Vector(p0))/k; o=Vector(out)
    for q in range(k):
        a=Vector(p0)+d*q; b=a+d; s=Q.randrange(4); u,v=(s%2)*.5,(s//2)*.5; C.quad([(a.x,a.y,z),(b.x,b.y,z),(b.x,b.y,z+h),(a.x,a.y,z+h)],'shops',uv=[(u+.002,v+.498),(u+.498,v+.498),(u+.498,v+.002),(u+.002,v+.002)],bglow=(0,.5))
        if Q.random()<.55: 
            c=[(.75,.18,.14),(.16,.40,.30),(.90,.78,.55),(.18,.28,.5)][s]; a_,b_=a+d*.06,b-d*.06; e=o*.034; top,bot=z+h*.74,z+h*.60
            C.quad([(a_.x+e.x,a_.y+e.y,bot),(b_.x+e.x,b_.y+e.y,bot),(b_.x,b_.y,top),(a_.x,a_.y,top)],'leather',tint=tuple(q_*1.4 for q_ in c)); C.quad([(b_.x+e.x,b_.y+e.y,bot),(a_.x+e.x,a_.y+e.y,bot),(a_.x,a_.y,top),(b_.x,b_.y,top)],'leather',tint=c); C.quad([(a_.x+e.x,a_.y+e.y,bot-.008),(b_.x+e.x,b_.y+e.y,bot-.008),(b_.x+e.x,b_.y+e.y,bot),(a_.x+e.x,a_.y+e.y,bot)],'leather',tint=tuple(q_*1.4 for q_ in c))
def building(x0,x1,y0,y1,floors,style,shop=True):
    z=G+.006; g=.165 if shop else .13; cx,cy,w,d=(x0+x1)/2,(y0+y1)/2,x1-x0,y1-y0; F=.12; sides=[((x0,y0),(x1,y0),(0,-1,0)),((x1,y0),(x1,y1),(1,0,0)),((x1,y1),(x0,y1),(0,1,0)),((x0,y1),(x0,y0),(-1,0,0))]
    TINT={'glass':[(1,1,1),(.86,.96,1.05),(1.02,.98,.92)],'flats':[(1,1,1),(.92,.98,1),(1.12,1.0,.86)],'office':[(1,1,1),(1.08,1.0,.92),(.9,.94,.98)],'classic':[(1,1,1),(1.1,1.06,1.0),(.94,.92,.92)]}[style]; tn=Q.choice(TINT)
    for a,b,o in sides:
        if shop: shopfront((*a,0),(*b,0),o,z,g)
        else: C.quad([(*a,z),(*b,z),(*b,z+g),(*a,z+g)],'stone',tint=(.9,.88,.86))
    C.box((cx,cy,z+g+.005),(w+.016,d+.016,.012),'stone',tint=(.95,.93,.9),skip=''); z+=g+.011; seed=Q.randrange(40)
    def shaft(x0,x1,y0,y1,z,fl):
        for k,(a,b) in enumerate((((x0,y0),(x1,y0)),((x1,y0),(x1,y1)),((x1,y1),(x0,y1)),((x0,y1),(x0,y0)))):
            L_=math.hypot(b[0]-a[0],b[1]-a[1]); bays=max(2,round(L_/.115)); u0=seed+k*5; C.quad([(*a,z),(*b,z),(*b,z+fl*F),(*a,z+fl*F)],style,uv=[(u0,fl/4),(u0+bays/4,fl/4),(u0+bays/4,0),(u0,0)],tint=tn,bglow=(0,.10))
        for q in range(4,fl,4):
            if style in('classic','office'): C.box(((x0+x1)/2,(y0+y1)/2,z+(fl-q)*F),(x1-x0+.010,y1-y0+.010,.008),'stone',tint=tn,skip='')
        for sx in(x0,x1):
            for sy in(y0,y1): C.box((sx,sy,z+fl*F/2),(.014,.014,fl*F),'metal' if style=='glass' else 'stone',tint=tuple(q*.9 for q in tn),skip='bt')
        return z+fl*F
    def cap(x0,x1,y0,y1,z):
        cx,cy=(x0+x1)/2,(y0+y1)/2; C.quad([(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)],'paving',tint=(.7,.7,.72))
        for a,b in(((x0,y0),(x1,y0)),((x1,y0),(x1,y1)),((x1,y1),(x0,y1)),((x0,y1),(x0,y0))): C.beam((*a,z+.010),(*b,z+.010),.012,'stone',h=.030,tint=tn)
    if floors>9:
        lo=int(floors*.6); top=shaft(x0,x1,y0,y1,z,lo); cap(x0,x1,y0,y1,top); i=.045; x0,x1,y0,y1=x0+i,x1-i,y0+i,y1-i; top=shaft(x0,x1,y0,y1,top,floors-lo)
    else: top=shaft(x0,x1,y0,y1,z,floors)
    cap(x0,x1,y0,y1,top)
    for _ in range(3): a,b=Q.uniform(x0+.05,x1-.05),Q.uniform(y0+.05,y1-.05); C.box((a,b,top+.013),(Q.uniform(.03,.06),Q.uniform(.03,.05),.026),'metal',tint=(.75,.77,.78))
    C.box((cx+.02,cy,top+.03),(.07,.06,.06),'plaster',tint=tn)
    if style=='flats' and floors<8: C.cyl((cx-.06,cy+.03,top+.035),.030,.055,'beam',14,tint=(1.6,1.3,1.1)); C.tube([((cx-.06,cy+.03,top+.09),.032),((cx-.06,cy+.03,top+.115),.002)],'metal',14,tint=(.4,.4,.42)); [C.beam((cx-.06+math.cos(k*1.571+.8)*.022,cy+.03+math.sin(k*1.571+.8)*.022,top),(cx-.06+math.cos(k*1.571+.8)*.022,cy+.03+math.sin(k*1.571+.8)*.022,top+.036),.004,'metal',tint=(.3,.3,.3)) for k in range(4)]
    if floors>13: C.beam((cx,cy,top+.05),(cx,cy,top+.42),.010,'metal',tint=(.6,.6,.62)); C.box((cx,cy,top+.43),(.020,.020,.020),'paper',tint=(1,.12,.08),glow=(1,1.4),bglow=(0,0))
    C.solid((cx,cy) if False else ((sides[0][0][0]+sides[0][1][0])/2,(sides[1][0][1]+sides[1][1][1])/2),(w+.01,d+.01))
STY={(0,0):'flats',(1,0):'classic',(0,1):'office',(1,1):'glass',(2,1):'classic',(0,2):'glass',(1,2):'office',(2,2):'flats'}
for i in range(3):
    for j in range(3):
        x0,y0=X0(i),Y0(j); C.box((x0+BX/2,y0+BY/2,G+.003),(BX,BY,.006),'paving',skip='b'); pad=.055; ax0,ax1,ay0,ay1=x0+pad,x0+BX-pad,y0+pad,y0+BY-pad
        for (lx,ly,la) in((x0+.012,y0+.012,-2.36),(x0+BX-.012,y0+BY-.012,.78)): signal(lx,ly,la if False else (math.pi if lx<x0+.1 else 0))
        for k in(.33,.67): streetlamp(x0+BX*k,y0+.010,-math.pi/2); streetlamp(x0+BX*(1-k),y0+BY-.010,math.pi/2)
        streetlamp(x0+.010,y0+BY*.5,math.pi); streetlamp(x0+BX-.010,y0+BY*.5,0)
        if (i,j)==(2,0):                                 # the park
            C.box((x0+BX/2,y0+BY/2,G+.008),(BX-.09,BY-.09,.007),'lawn',skip='b'); cx,cy=x0+BX/2,y0+BY/2
            for w_,d_ in((BX-.09,.06),(.06,BY-.09)): C.box((cx,cy,G+.0095),(w_,d_,.007),'paving',skip='b',tint=(1.1,1.02,.9))
            C.tube([((cx,cy,G+.012),.105),((cx,cy,G+.030),.105),((cx,cy,G+.030),.092),((cx,cy,G+.020),.092)],'stone',28,cap=(0,0),smooth=False); C.cyl((cx,cy,G+.012),.092,.012,'glass',28,tint=(.45,.75,.95)); C.tube([((cx,cy,G+.02),.016),((cx,cy,G+.06),.009),((cx,cy,G+.064),.045),((cx,cy,G+.072),.050),((cx,cy,G+.072),.044),((cx,cy,G+.066),.006),((cx,cy,G+.095),.005)],'stone',18,smooth=False); C.round((cx,cy),.11)
            for k in range(13):
                a=k*2.4; rx_,ry_=(BX/2-.10),(BY/2-.09); tx,ty=cx+math.cos(a)*rx_*Q.uniform(.7,1),cy+math.sin(a)*ry_*Q.uniform(.75,1)
                if abs(tx-cx)<.05 or abs(ty-cy)<.05: continue
                tree(tx,ty,Q.uniform(1.0,1.5)); C.round((tx,ty),.012)
            for sx in(-1,1):
                for sy in(-1,1):
                    with C.at((cx+sx*.17,cy+sy*.055,0),0 if sy>0 else math.pi): C.box((0,0,G+.027),(.065,.018,.003),'beam',tint=(1.8,1.4,1.1)); C.box((0,.010,G+.038),(.065,.003,.014),'beam',tint=(1.8,1.4,1.1)); [C.box((q,0,G+.019),(.004,.018,.016),'metal',tint=(.15,.15,.16)) for q in(-.026,.026)]
            continue
        near_=1-math.hypot((x0+BX/2)*.52,(y0+BY/2-.1)*.62); st=STY[(i,j)]; mid=(ax0+ax1)/2; tall=lambda f:max(3,int((3.5+13.5*max(0,near_)**1.4)*f))
        if (i,j)==(1,1): building(ax0+.04,ax1-.04,ay0+.02,ay1-.02,17,'glass')
        elif (i+j)%2: building(ax0,mid-.012,ay0,ay1,tall(1.0),st); building(mid+.012,ax1,ay0,ay1,tall(.72),'flats' if st!='flats' else 'classic')
        else: m2=(ay0+ay1)/2; building(ax0,mid+.05,ay0,ay1,tall(1.12),st); building(mid+.062,ax1,ay0,m2-.006,tall(.6),'classic'); building(mid+.062,ax1,m2+.006,ay1,tall(.85),'office' if st!='office' else 'flats')
        for k in(.12,.5,.88): 
            if Q.random()<.85: tree(x0+BX*k,y0+.024,.95); C.round((x0+BX*k,y0+.024),.009)
            if Q.random()<.6: tree(x0+BX*k,y0+BY-.024,.95); C.round((x0+BX*k,y0+BY-.024),.009)
        C.box((x0+BX*.22,y0+BY-.02,G+.019),(.013,.013,.026),'metal',tint=(.12,.32,.22)); C.cyl((x0+BX*.78,y0+.016,G+.006),.006,.022,'metal',8,tint=(.85,.14,.1)); C.ball((x0+BX*.78,y0+.016,G+.029),.0058,'metal',8,5,tint=(.85,.14,.1))
for i in range(3):                                       # parked cars along the kerbs
    for j in range(3):
        for k in range(2):
            if Q.random()<.62: car(X0(i)+BX*(.27+.46*k),Y0(j)-.046,0 if j%2 else math.pi,Q.choice(PAINT))
        if Q.random()<.6: car(X0(i)-.046,Y0(j)+BY*.5,math.pi/2,Q.choice(PAINT))
with C.at((X0(1)+BX*.5,Y0(0)+.035,G+.006)):              # bus stop
    for s in(-1,1): C.box((s*.05,.012,.05),(.003,.003,.10),'metal',tint=(.25,.27,.3))
    C.box((0,0,.101),(.12,.045,.004),'metal',tint=(.25,.27,.3)); C.box((0,.014,.022),(.07,.012,.003),'beam',tint=(1.6,1.3,1.1)); C.quad([(.056,-.012,.015),(.056,.012,.015),(.056,.012,.075),(.056,-.012,.075)][::-1],'chart',uv=[(0,0),(1,0),(1,1),(0,1)],glow=(.6,1),bglow=(0,.6))
for k,c in enumerate([PAINT[0],PAINT[1],PAINT[5],PAINT[3]]): car(rx[1]+.052 if k%2 else rx[2]+.052,ry[1]+.2+.1*k,math.pi/2,c,part='car%d'%k)
ALL=[D,O,C]
print({p.name:(len(p.V),len(p.F),len(p.parts)) for p in ALL},flush=True)
# =============================================================== into Blender
pm=bpy.data.materials.new('place'); pm.use_nodes=True; nd=pm.node_tree.nodes; lk=pm.node_tree.links; bs=nd['Principled BSDF']; bs.inputs['Roughness'].default_value=.85
aa=nd.new('ShaderNodeAttribute'); aa.attribute_name='albedo'; lk.new(aa.outputs['Color'],bs.inputs['Base Color']); ae=nd.new('ShaderNodeAttribute'); ae.attribute_name='glow_day'; lk.new(ae.outputs['Color'],bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value=1
def make(P):
    me=bpy.data.meshes.new(P.name+'2'); me.from_pydata([tuple(P.W@Vector(v)) for v in P.V],[],P.F); o=bpy.data.objects.new(P.name+'2',me); S.collection.objects.link(o); me.materials.append(pm); me.polygons.foreach_set('use_smooth',P.smooth)
    n=[len(f) for f in P.F]; alb=np.minimum(np.array(P.tint)*MEAN[P.layer],.92)
    def corner(name,a): at=me.color_attributes.new(name,'FLOAT_COLOR','CORNER'); at.data.foreach_set('color',np.repeat(np.concatenate([a,np.ones((len(a),1))],1),n,0).astype(np.float32).ravel())
    corner('albedo',alb); g=np.array(P.bglow,float); t=np.clip(np.array(P.tint),0,1); corner('glow_day',t*g[:,:1]); corner('glow_night',t*g[:,1:]); me.update(); return o
"""old versions out of the way"""
old=build.data; cen=np.array([p.center for p in old.polygons]); 
import bmesh as _b
def components(me):
    p=list(range(len(me.vertices)))
    def f(a):
        while p[a]!=a: p[a]=p[p[a]]; a=p[a]
        return a
    for e in me.edges: a,b=f(e.vertices[0]),f(e.vertices[1]); p[a]=b
    return np.array([f(i) for i in range(len(p))])
comp=components(old); co_=np.array([v.co for v in old.vertices]); mid_={}
for r_ in np.unique(comp): mid_[r_]=co_[comp==r_].mean(0)
def gone(c): return any(math.hypot(c[0]-SITES[k][0],c[1]-SITES[k][1])<r_ and c[2]>SITES[k][2]-.3 for k,r_ in(('dojo',1.72),('dome',1.15),('city',2.2)))
pg=np.array([gone(mid_[comp[p.vertices[0]]]) for p in old.polygons]); old.calc_loop_triangles(); np.save(OUT+'places_mask.npy',np.array([pg[t.polygon_index] for t in old.loop_triangles])); print('old faces replaced',pg.sum(),'of',len(pg),flush=True)
bm=bmesh.new(); bm.from_mesh(old); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm,geom=[bm.faces[i] for i in np.nonzero(pg)[0]],context='FACES'); bm.to_mesh(old); bm.free()
for P in ALL: P.o=make(P)
lights=[]
for P in ALL:
    for p,w_,c,s in P.lights: l=bpy.data.lights.new('l','POINT'); l.energy=abs(w_); l.color=c; l.shadow_soft_size=s; q=bpy.data.objects.new('l',l); S.collection.objects.link(q); q.location=p; q['night_only']=w_<0; lights.append(q)
def when_(w_):
    light(w_); ae.attribute_name='glow_'+w_
    for q in lights: q.hide_render=bool(q['night_only']) and w_=='day'
if len(sys.argv)>2 and sys.argv[2]=='look':
    cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); S.collection.objects.link(cam); S.camera=cam; cam.data.clip_start=.004; S.cycles.samples=24; S.cycles.use_denoising=True; S.render.resolution_x=760; S.render.resolution_y=470; S.view_settings.view_transform='AgX'; S.view_settings.exposure=.6
    W=lambda P,p:P.W@Vector(p); V_=[('night',W(D,(-.05,-.72,.57)),W(D,(.05,.6,.55)),18),('night',W(D,(-.75,-.55,.60)),W(D,(.8,.3,.55)),18),('night',W(O,(.05,-.60,.40)),W(O,(-.1,.5,.42)),16),('night',W(O,(.50,.30,.42)),W(O,(-.45,-.25,.35)),16),('day',W(C,(rx[2]+.03,-1.5,G+.066)),W(C,(rx[2],.6,G+.16)),20),('night',W(C,(rx[1]-.6,ry[1]-.02,G+.066)),W(C,(rx[2],ry[1]+.03,G+.10)),20),('day',W(D,(-1.2,-3.4,1.0)),W(D,(0,0,.9)),30),('night',W(C,(3.4,-3.2,2.6)),W(C,(0,0,.6)),35)]
    pick=[int(k) for k in sys.argv[3].split(',')] if len(sys.argv)>3 else range(len(V_))
    for k in pick:
        w_,a_,b_,f_=V_[k]; when_(w_); cam.data.lens=f_; cam.location=a_; cam.rotation_euler=(b_-a_).to_track_quat('-Z','Y').to_euler(); S.render.filepath=f'{OUT}q{k}.png'; bpy.ops.render.render(write_still=True)
    sys.exit()
exec(open(HERE+'places_bake.py').read())
