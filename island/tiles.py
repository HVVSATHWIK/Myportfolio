"""Draws the close-up materials for walk mode, one 512 square per layer. Alpha is glass or gloss."""
import numpy as np, cv2, os, json
from PIL import Image, ImageDraw, ImageFont, ImageFilter
N=512; r=np.random.default_rng(11); HERE=os.path.dirname(os.path.abspath(__file__))+'/'
def noise(beta,lo=1,sx=1,sy=1):
    fy=np.fft.fftfreq(N)*N*sy; fx=np.fft.fftfreq(N)*N*sx; f=np.hypot(fy[:,None],fx[None]); f[0,0]=1; s=np.fft.fft2(r.normal(size=(N,N)))/f**beta; s[f<lo]=0; q=np.fft.ifft2(s).real; return ((q-q.mean())/q.std()).astype(np.float32)
yy,xx=np.mgrid[0:N,0:N].astype(np.float32); L=[]; names=[]
def put(name,rgb,a=0.):
    rgb=np.clip(rgb,0,1); a=np.broadcast_to(np.asarray(a,np.float32),(N,N)); L.append((np.dstack([rgb,np.clip(a,0,1)])*255).astype(np.uint8)); names.append(name)
def col(c,v): return np.asarray(c,np.float32)[None,None]*np.asarray(v,np.float32)[...,None]
def lerp(a,b,t): t=np.asarray(t,np.float32)[...,None]; return a*(1-t)+b*t
def cells(w,h,shift=0.,seed=0):
    q=np.random.default_rng(seed); row=(yy//h).astype(int); off=(row%2)*shift*w; cx=((xx+off)//w).astype(int)%int(round(N/w)); u=((xx+off)%w); v=yy%h; rnd=q.random((64,64)); return u,v,rnd[row%64,cx%64],rnd[(row+17)%64,(cx+5)%64]
# 0 plaster
put('plaster',col((.86,.84,.80),1+.022*noise(1.4,3)+.012*noise(.6,30)),.05)
# 1 floor boards, running up the tile
u,v,a,b=cells(64,512,0,1); grain=noise(1.3,2,1,.06); g2=noise(1.0,14,1,.05); v_=np.roll(yy,0); joint=(np.abs(((yy+a*512)%512)-256)<1.3)
val=.78+.22*a+.055*grain+.045*g2; c=col((.62,.40,.23),val); gap=np.minimum(u,64-u); c*=np.clip(gap/2.2,.25,1)[...,None]; c[joint]*=.35; put('boards',c,.45*np.clip(gap/3,0,1))
# 2 dark beam wood
put('beam',col((.30,.175,.105),.95+.13*noise(1.4,2,1,.05)+.09*noise(1.,16,1,.05)),.22)
# 3 tatami: woven rush with a cloth edge left and right
w=np.sin(xx*2*np.pi/8)*.5+.5; w2=np.sin((yy+ (xx//8%2)*4)*2*np.pi/8)*.5+.5; c=col((.66,.63,.40),.80+.16*w2+.08*w+.045*noise(1.3,3,1,.2)); e=(xx<22)|(xx>489); pat=((((xx%22)-11)**2+((yy%32)-16)**2)<20); c[e]=(.09,.12,.10); c[e&pat]=(.34,.32,.18); c[(np.abs(xx-22)<1.5)|(np.abs(xx-489)<1.5)]*=.5; c[(yy<2)|(yy>509)]*=.55; put('tatami',c,.04)
# 4 cut stone
u,v,a,b=cells(128,64,.5,2); d=np.minimum(np.minimum(u,128-u),np.minimum(v,64-v)); c=col((.60,.57,.52),.84+.20*a+.09*noise(1.2,4)+.05*noise(.5,40)); c*=np.clip(d/3.5,.42,1)[...,None]; put('stone',c,.06)
# 5 roof tiles
u,v,a,b=cells(64,64,0,3); curve=.62+.5*np.sin(np.clip(u/64,0,1)*np.pi); lip=np.clip((64-v)/9,.35,1); put('roof',col((.27,.30,.34),(curve*lip*(.86+.24*a)+.05*noise(1.,8))),.35*lip)
# 6 metal
put('metal',col((.72,.74,.76),.93+.05*noise(1.1,6,.05,1)+.03*noise(.4,40)),.75)
# 7 leather
n1=noise(1.2,28); put('leather',col((.62,.60,.58),.88+.10*np.abs(n1)-.05+.05*noise(1.6,3)),.30)
# 8 asphalt
n1=noise(.3,70); put('asphalt',col((.23,.235,.25),1+.16*n1+.10*noise(1.6,2)-.35*(np.exp(-np.abs(noise(1.8,3))*26)*(noise(1.8,2)>.7))),.10)
# 9 paving slabs
u,v,a,b=cells(128,128,.0,4); d=np.minimum(np.minimum(u,128-u),np.minimum(v,128-v)); c=col((.60,.60,.58),.88+.14*a+.05*noise(1.2,5)+.045*noise(.4,50)); c*=np.clip(d/3,.5,1)[...,None]; put('paving',c,.08)
# 10 brick
u,v,a,b=cells(64,32,.5,5); d=np.minimum(np.minimum(u,64-u),np.minimum(v,32-v)); c=col((.58,.27,.19),.78+.40*a+.07*noise(.8,20)); c[...,1]*=(.9+.25*b); m=np.clip((d-1.6)/1.4,0,1); c=lerp(col((.60,.57,.53),.95+.05*noise(.4,40)),c,m); put('brick',c,.03)
# 11 paper
put('paper',col((.96,.92,.84),1+.03*noise(1.3,4)+.02*np.abs(noise(1.0,10,.2,1))),0)
# 12 book spines, two shelves
im=Image.new('RGB',(N,N),(26,18,14)); dr=ImageDraw.Draw(im); q=np.random.default_rng(6)
for s in range(2):
    x=6
    while x<500:
        wd=int(q.integers(13,30)); h=int(q.integers(168,226)); cc=[(122,38,32),(36,62,92),(40,84,66),(176,134,62),(70,48,84),(196,186,164),(48,48,54),(150,84,44)][q.integers(8)]; y0=s*256+246-h; dr.rectangle([x,y0,x+wd-2,s*256+246],fill=cc); dr.line([x,y0,x,s*256+246],fill=tuple(int(k*.6) for k in cc))
        g=(222,196,130) if sum(cc)<420 else (90,60,40); dr.rectangle([x+3,y0+18,x+wd-5,y0+21],fill=g); dr.rectangle([x+3,y0+h-34,x+wd-5,y0+h-31],fill=g); dr.rectangle([x+wd//2-2,y0+40,x+wd//2+1,y0+h-70],fill=g); x+=wd
    dr.rectangle([0,s*256+246,512,s*256+256],fill=(92,58,36))
put('books',np.asarray(im)/255.,.1)
# 13 lawn
n1=noise(.7,20); put('lawn',col((.30,.42,.15),.86+.18*n1+.10*noise(1.4,3)),0)
# ---- facades: four bays by four floors; alpha marks the glass
def facade(name,wall,draw):
    c=wall.copy(); a=np.zeros((N,N),np.float32); draw(c,a); put(name,c,a)
def rect(c,a,x0,y0,x1,y1,color,al=None):
    x0,y0,x1,y1=[int(round(k)) for k in(x0,y0,x1,y1)]; c[y0:y1,x0:x1]=color
    if al is not None: a[y0:y1,x0:x1]=al
G=(.16,.21,.26)
def d1(c,a):                                            # glass tower
    for i in range(4):
        for j in range(4):
            x,y=i*128,j*128; rect(c,a,x+4,y+22,x+62,y+126,G,1); rect(c,a,x+66,y+22,x+124,y+126,G,1); rect(c,a,x,y,x+128,y+20,(.33,.37,.41)); rect(c,a,x+4,y+92,x+124,y+95,(.45,.48,.51),0); c[y+20:y+22,x:x+128]*=.4
facade('glass',col((.55,.58,.61),1+.02*noise(1,5)),d1)
bw=lerp(col((.60,.57,.53),np.ones((N,N))),col((.56,.29,.21),.80+.35*cells(16,8,.5,7)[2]),np.clip((np.minimum(np.minimum(cells(16,8,.5)[0],16-cells(16,8,.5)[0]),np.minimum(yy%8,8-yy%8))-.5),0,1))
def d2(c,a):                                            # brick flats with balconies on some bays
    for i in range(4):
        for j in range(4):
            x,y=i*128,j*128; rect(c,a,x+34,y+22,x+94,y+104,(.80,.78,.73)); rect(c,a,x+39,y+27,x+62,y+99,G,1); rect(c,a,x+66,y+27,x+89,y+99,G,1); rect(c,a,x+28,y+104,x+100,y+112,(.70,.67,.62)); c[y+112:y+117,x+28:x+100]*=.55; rect(c,a,x+30,y+14,x+98,y+22,(.66,.62,.57)); rect(c,a,x+39,y+60,x+89,y+62,(.80,.78,.73),0)
            if i in(1,2) and j%2==0:
                for k in range(9): rect(c,a,x+24+k*10,y+72,x+26+k*10,y+106,(.10,.10,.11),0)
                rect(c,a,x+20,y+70,x+108,y+73,(.10,.10,.11),0); rect(c,a,x+20,y+105,x+108,y+111,(.36,.35,.34),0)
facade('flats',bw,d2)
def d3(c,a):                                            # concrete office, long windows
    for j in range(4):
        y=j*128; c[y+8:y+10]*=.7; c[y+118:y+120]*=.6
        for i in range(4):
            x=i*128; rect(c,a,x+8,y+34,x+120,y+104,(.22,.23,.24)); rect(c,a,x+11,y+37,x+62,y+101,G,1); rect(c,a,x+65,y+37,x+117,y+101,G,1); rect(c,a,x+4,y+104,x+124,y+110,(.72,.70,.66)); c[y+110:y+114,x+4:x+124]*=.6
facade('office',col((.66,.64,.60),1+.04*noise(1.3,3)+.05*noise(1.2,3,1,.12)+.02*noise(.4,40)),d3)
def d4(c,a):                                            # old stone, tall windows
    for j in range(4):
        y=j*128; rect(c,a,0,y,512,y+7,(.80,.74,.64)); c[y+7:y+11]*=.62
        for i in range(4):
            x=i*128; rect(c,a,x,y+11,x+12,y+128,(.76,.70,.60)); c[y+11:y+128,x+12:x+14]*=.7; rect(c,a,x+40,y+24,x+102,y+112,(.82,.77,.67)); rect(c,a,x+46,y+30,x+96,y+110,(.20,.18,.16)); rect(c,a,x+49,y+33,x+69,y+107,G,1); rect(c,a,x+73,y+33,x+93,y+107,G,1); rect(c,a,x+46,y+66,x+96,y+69,(.20,.18,.16),0); rect(c,a,x+34,y+112,x+108,y+119,(.84,.79,.69)); c[y+119:y+123,x+34:x+108]*=.6
facade('classic',col((.71,.64,.53),1+.035*noise(1.2,4)+.06*(cells(128,42.67,.5,8)[2]-.5)),d4)
font=lambda s:ImageFont.truetype([p for p in('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf','/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf') if os.path.exists(p)][0],s)
# 18 shop fronts: two rows of two, chosen by the model
im=Image.new('RGB',(N,N),(60,56,52)); al=Image.new('L',(N,N),0); dr=ImageDraw.Draw(im); da=ImageDraw.Draw(al)
for k,(t,s,b) in enumerate([('COFFEE',(38,74,62),(238,226,200)),('BOOKS',(120,44,36),(244,230,206)),('BAKERY',(196,146,66),(48,34,24)),('FLOWERS',(48,64,104),(240,236,226))]):
    x,y=(k%2)*256,(k//2)*256; dr.rectangle([x,y,x+256,y+256],fill=tuple(int(c*.8) for c in s)); dr.rectangle([x+8,y+10,x+248,y+62],fill=s); f=font(34); w_=dr.textlength(t,font=f); dr.text((x+128-w_/2,y+16),t,font=f,fill=b)
    for a0,a1 in((14,96),(100,164),(168,242)):
        door=a0==100; dr.rectangle([x+a0-2,y+74,x+a1+2,y+246],fill=(30,27,25)); dr.rectangle([x+a0+3,y+80,x+a1-3,y+(236 if door else 208)],fill=(44,54,62)); da.rectangle([x+a0+3,y+80,x+a1-3,y+(236 if door else 208)],fill=255)
        if door: dr.rectangle([x+a1-14,y+158,x+a1-10,y+184],fill=(210,180,110)); da.rectangle([x+a1-14,y+158,x+a1-10,y+184],fill=0)
        else: dr.rectangle([x+a0,y+212,x+a1,y+244],fill=tuple(int(c*.65) for c in s))
    dr.rectangle([x,y+246,x+256,y+256],fill=(92,88,84))
put('shops',np.asarray(im)/255.,np.asarray(al)/255.)
# 19 star chart
im=Image.new('RGB',(1024,1024),(14,28,54)); dr=ImageDraw.Draw(im); q=np.random.default_rng(9)
for k in range(1,6): dr.ellipse([512-k*92,512-k*92,512+k*92,512+k*92],outline=(86,112,150),width=2)
for k in range(12): t=k*np.pi/6; dr.line([512+92*np.cos(t),512+92*np.sin(t),512+460*np.cos(t),512+460*np.sin(t)],fill=(58,82,120),width=2)
P=[(512+q.uniform(60,440)*np.cos(t),512+q.uniform(60,440)*np.sin(t)) for t in q.uniform(0,6.28,150)]
for x,y in P: s=q.choice([2,3,3,5,7]); dr.ellipse([x-s,y-s,x+s,y+s],fill=(244,236,206))
for k in range(14):
    p=P[q.integers(150)]
    for _ in range(4): n_=min((a for a in P if a!=p and np.hypot(a[0]-p[0],a[1]-p[1])>30),key=lambda a:np.hypot(a[0]-p[0],a[1]-p[1])+q.uniform(0,50)); dr.line([*p,*n_],fill=(188,170,118),width=2); p=n_
dr.rectangle([10,10,1013,1013],outline=(188,170,118),width=5); put('chart',np.asarray(im.resize((N,N),Image.LANCZOS))/255.,.08)
# 20, 21 the two apps, on screens
def shot(f):
    a=Image.open(f).convert('RGB'); a=a.resize((N,int(a.height*N/a.width)),Image.LANCZOS); b=Image.new('RGB',(N,N),(8,10,14)); b.paste(a,(0,0)); return np.asarray(b)/255.
A=HERE+('../assets/' if os.path.exists(HERE+'../assets/litasdark.webp') else '../repos/Myportfolio/assets/')
put('screen-litas',shot(A+'litasdark.webp'),0); put('screen-dojo',shot(A+'robo-dojo.webp'),0)
# 22 a page of text (left: as printed, right: after LitasDark)
im=Image.new('RGB',(1024,1024),(250,249,245)); dr=ImageDraw.Draw(im); dr.rectangle([512,0,1024,1024],fill=(24,26,32)); q=np.random.default_rng(4)
for s,(ink,head,box_) in enumerate([((58,58,62),(20,20,24),(214,220,228)),((206,206,200),(244,240,230),(44,62,84))]):
    x0=s*512; dr.text((x0+54,64),'Chapter 3',font=font(44),fill=head); y=150
    for p in range(5):
        for l in range(4 if p!=2 else 3): dr.rounded_rectangle([x0+54,y,x0+54+(404 if l<3 else q.integers(150,330)),y+10],4,fill=ink); y+=25
        y+=24
        if p==1:
            dr.rectangle([x0+54,y,x0+458,y+190],fill=box_)
            for k in range(7): h=q.integers(40,160); dr.rectangle([x0+84+k*52,y+178-h,x0+116+k*52,y+178],fill=(66,122,176) if s==0 else (240,176,96))
            y+=222
put('page',np.asarray(im.resize((N,N),Image.LANCZOS))/255.,.05)
# 23 scroll with a brush circle
im=Image.new('RGB',(1024,1024),(238,228,206)); dr=ImageDraw.Draw(im); q=np.random.default_rng(2)
for k in range(2600):
    t=k/2600; a=-1.9+t*5.75; w_=66*(1-t)**.35*(.65+.35*np.sin(t*9)); 
    for _ in range(3): e=q.normal(0,w_*.45); s=q.uniform(2,9)*(1-t*.6); R_=300+e+14*np.sin(t*5); x,y=512+R_*np.cos(a),500+R_*np.sin(a); dr.ellipse([x-s,y-s,x+s,y+s],fill=(26,22,22))
dr.rectangle([800,850,872,922],fill=(176,40,32)); put('scroll',np.asarray(im.resize((N,N),Image.LANCZOS))/255.,0)
# 24 rug
rr=np.hypot(xx-256,yy-256); an=np.arctan2(yy-256,xx-256); c=col((.30,.09,.09),.9+.10*noise(.5,40)); band=lambda a_,b_:(rr>a_)&(rr<b_); c[band(214,240)]=(.72,.58,.36); c[band(176,206)]=(.10,.16,.27); c[band(176,206)&(np.sin(an*24)>.35)]=(.72,.58,.36); c[band(60,130)&(np.cos(an*8)*28+96>rr)]=(.10,.16,.27); c[band(0,34)]=(.72,.58,.36); put('rug',c*(1+.05*noise(.4,50))[...,None],0)
S=np.concatenate(L); print(len(L),names,S.shape); os.makedirs(HERE+'walk',exist_ok=True); Image.fromarray(S).save(HERE+'walk/tiles.webp',quality=80,method=5,exact=True); json.dump(names,open(HERE+'walk/tiles.json','w')); np.save(HERE+'walk/tilemean.npy',np.array([l[...,:3].mean((0,1))/255 for l in L]))
