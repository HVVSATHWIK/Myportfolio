import os,cv2,numpy as np
HERE=os.path.dirname(os.path.abspath(__file__))+'/'; W=HERE+'../assets/island/'; os.makedirs(W,exist_ok=True)
im=cv2.imread(HERE+'../assets/veer.jpg'); h,w=im.shape[:2]
m=np.full((h,w),cv2.GC_PR_BGD,np.uint8)
cv2.ellipse(m,(176,115),(66,88),0,0,360,cv2.GC_PR_FGD,-1); cv2.rectangle(m,(62,215),(340,h),cv2.GC_PR_FGD,-1)
cv2.ellipse(m,(178,125),(38,58),0,0,360,cv2.GC_FGD,-1); cv2.fillPoly(m,[np.array([[150,200],[215,200],[300,260],[320,h],[80,h],[95,260]])],cv2.GC_FGD)
m[:28]=cv2.GC_BGD; m[:170,:95]=cv2.GC_BGD; m[:165,250:]=cv2.GC_BGD; m[:,:40]=cv2.GC_BGD; m[:,350:]=cv2.GC_BGD
bg=np.zeros((1,65));fg=np.zeros((1,65)); cv2.grabCut(im,m,None,bg,fg,9,cv2.GC_INIT_WITH_MASK)
a=((m==1)|(m==3)).astype(np.uint8); n,l,s,_=cv2.connectedComponentsWithStats(a); a=(l==1+np.argmax(s[1:,4])).astype(np.uint8)
a=cv2.morphologyEx(a,cv2.MORPH_CLOSE,np.ones((7,7))); a=cv2.morphologyEx(a,cv2.MORPH_OPEN,np.ones((3,3)))
K=3; big=cv2.resize(im,None,fx=K,fy=K,interpolation=cv2.INTER_LANCZOS4); A=cv2.resize(a.astype(np.float32),None,fx=K,fy=K,interpolation=cv2.INTER_CUBIC); A=np.clip((cv2.GaussianBlur(A,(0,0),3.2)-.5)*2.2+.35,0,1)
big=cv2.addWeighted(big,1.5,cv2.GaussianBlur(big,(0,0),2.4),-.5,0)
# depth: rounded body, head nearer, nose nearest
D=cv2.distanceTransform(a,cv2.DIST_L2,5); y,x=np.mgrid[0:h,0:w].astype(np.float32)
body=np.sqrt(np.clip(D/70,0,1)); g=lambda cx,cy,sx,sy:np.exp(-((x-cx)/sx)**2-((y-cy)/sy)**2)
d=.52*body+.34*g(178,122,52,72)+.10*g(180,142,11,20)+.05*g(180,178,30,16)-.05*g(156,122,11,7)-.05*g(203,120,11,7)-.10*g(180,206,40,12)
d=cv2.GaussianBlur(d*a,(0,0),2.2); d=np.clip(d,0,1)
S=(768,int(768*h/w)); big=cv2.resize(big,S,interpolation=cv2.INTER_AREA); A2=cv2.resize(A,S,interpolation=cv2.INTER_AREA); fade=np.clip((S[1]-np.arange(S[1]))/90,0,1)[:,None]
from PIL import Image
rgba=np.dstack([big[...,::-1],(A2*255)]).astype(np.uint8); rgba[A2<.01]=0
Image.fromarray(rgba).save(W+'veer.webp',quality=86,method=6)
Image.fromarray((cv2.resize(d,(192,int(192*h/w)),interpolation=cv2.INTER_AREA)*255).astype(np.uint8)).save(W+'veer-depth.webp',quality=90)
