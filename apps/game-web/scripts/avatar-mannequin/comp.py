"""마네킹(blank)에 부위를 하나씩 입히고 색을 따로 칠해 보는 견본"""
import cv2, numpy as np
S=640; G=cv2.GaussianBlur
R=lambda n:cv2.imread(n+'.png').astype(np.float32)
def ell(parts):
    m=np.zeros((S,S),np.float32)
    for (cx,cy,rx,ry) in parts: cv2.ellipse(m,(cx,cy),(rx,ry),0,0,360,1,-1)
    return m
lab=lambda i:cv2.cvtColor(i.astype(np.float32)/255,cv2.COLOR_BGR2LAB)
rgb=lambda l:np.clip(cv2.cvtColor(l.astype(np.float32),cv2.COLOR_LAB2BGR)*255,0,255)
soft=lambda m,s=1.2:G(m.astype(np.float32),(0,0),s)[...,None]
hexlab=lambda h:lab(np.uint8([[[int(h[5:7],16),int(h[3:5],16),int(h[1:3],16)]]]))[0,0]
def clean(b):
    """흰 바탕이 번진 테두리를 안쪽 살색으로"""
    L=lab(b); L[...,0]=np.where(L[...,0]>90,90+(L[...,0]-90)*.35,L[...,0]); 
    head=headof(b); inn=cv2.erode(head,np.ones((19,19))).astype(np.float32); f=np.dstack([G(L[...,i]*inn,(0,0),9)/(G(inn,(0,0),9)+1e-4) for i in range(3)])
    rim=G((head-inn).clip(0,1),(0,0),3)[...,None]*(L[...,0:1]>f[...,0:1]-1); rim=G(rim,(0,0),1.5)[...,None]
    return L*(1-rim)+f*rim,head
def headof(b):
    m=(b.min(2)<246).astype(np.uint8); m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((31,31))); m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((9,9)))
    c,_=cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); o=np.zeros_like(m); cv2.drawContours(o,[max(c,key=cv2.contourArea)],-1,1,-1); return o
def fit(dst,src,m):
    """가장자리의 살색을 마네킹에 맞추고 부드럽게 겹친다"""
    k=np.ones((3,3)); ring=cv2.dilate(m,k,iterations=2)-cv2.erode(m,k,iterations=5); df=dst-src; md=np.median(df[ring>0],0); ring=ring*(np.abs(df-md).max(2)<7)
    fld=G((dst-src)*ring[...,None],(0,0),16)/(G(ring,(0,0),16)[...,None]+1e-4)
    a=G(cv2.erode(m,k,iterations=4),(0,0),4)[...,None]
    return dst*(1-a)+(src+fld)*a
def make(x,reg,eye=None,brow=None,nose=None,lip=None,skin=None,lipc=None,browc=None,iris=None,lipbox=None,hair=None,hairc=None,jaw=0,cheek=0,chin=0,bg='#e9ecef'):
    B,head=clean(R(x+'blank')); o=B.copy()
    if nose: o=fit(o,lab(R(nose)),cv2.fillPoly(np.zeros((S,S),np.float32),[np.int32(reg['nosep'])],1))
    if lip: o=fit(o,lab(R(lip)),ell([lipbox or reg['lip']]))
    if eye:
        for p in reg['eye']: o=fit(o,lab(R(eye)),ell([p]))
    L=o.copy()
    ew=soft(ell(reg['ball'])*((L[...,0]<60)|(np.abs(L[...,1])<7))*(1 if eye else 0),1)
    lz=ell([lipbox or reg['lip']]); lips=lz*((L[...,1]-B[...,1])>5.5); lips=cv2.morphologyEx(lips,cv2.MORPH_CLOSE,np.ones((5,5))); lips=cv2.morphologyEx(lips,cv2.MORPH_OPEN,np.ones((3,3)))
    if not lip: lips*=0
    lips=cv2.dilate(lips,np.ones((3,3))); lw=soft(lips,1.3)
    if skin:
        t=hexlab(skin); ref=np.median(B[230:400,250:390].reshape(-1,3),0); sk=L.copy(); dl=L[...,0]-ref[0]
        sk[...,0]=t[0]+dl*np.where(dl>0,1.3 if t[0]<70 else 1,.55+.45*t[0]/ref[0]); sk[...,1]=L[...,1]+t[1]-ref[1]; sk[...,2]=L[...,2]+t[2]-ref[2]
        tt=soft(ell([(lipbox[0],lipbox[1]-8,60,24)] if lipbox else [reg["lip"]])*(L[...,0]>72)*(L[...,1]<11),.8) if lipbox else 0; w=head[...,None]*(1-tt)*(1-ew)*(1-lw*.1); o=L*(1-w)+sk*w
        if lipc is None: lipc=None
    if lipc and lip:
        t=hexlab(lipc); ref=np.median(L[lips>0],0); q=L.copy(); q[...,0]=np.clip(t[0]+(L[...,0]-ref[0])*.9,3,97); q[...,1]=t[1]+(L[...,1]-ref[1])*.4; q[...,2]=t[2]+(L[...,2]-ref[2])*.4
        th=soft(lz*(L[...,0]>74)*(L[...,1]<11)*(1 if lipbox else 0),.8); w=lw*(1-th); o=o*(1-w)+q*w
    if iris and eye:
        t=hexlab(iris); yy,xx=np.mgrid[:S,:S]
        for cx,cy,r in reg['iris']:
            d=np.hypot(xx-cx,yy-cy)/r; w=soft((d<1)*(L[...,0]<62)*(L[...,0]>13),.7)*.92
            q=L.copy(); q[...,0]=np.clip(L[...,0]+(t[0]-25)*.6*np.clip(d*1.6-.35,0,1)*np.clip((1.05-d)*5,0,1),0,100); q[...,1]=t[1]; q[...,2]=t[2]; o=o*(1-w)+q*w
    if brow:
        q=lab(R(brow)); z=G(ell(sum(reg['brow'],[]) if isinstance(reg['brow'][0],list) else reg['brow']),(0,0),2); sm=lab(R('bw1' if x=='w' else 'bm1')); base=B[...,0]
        a=np.clip((base-q[...,0]-9)/24,0,1)*z; w=soft(a,.6)*.82; t=hexlab(browc or '#2a1c17'); c=q.copy(); c[...,0]=np.clip(t[0]+(q[...,0]-np.median(q[...,0][a>.6]))*.5,2,90); c[...,1]=t[1]; c[...,2]=t[2]; o=o*(1-w)+c*w
    im=rgb(o); h=soft(head,1.1); im=im*h+np.float32([int(bg[5:7],16),int(bg[3:5],16),int(bg[1:3],16)])*(1-h)
    if jaw or cheek or chin:
        yy,xx=np.mgrid[:S,:S].astype(np.float32); dx=xx-320; bell=lambda y,c,w:np.exp(-((y-c)/w)**2)
        k=np.clip((np.abs(dx)-55)/65,0,1); k=k*k*(3-2*k)*np.clip((230-np.abs(dx))/80,0,1)
        off=(jaw*bell(yy,405,48)+cheek*bell(yy,315,60))*k*np.sign(dx)
        up=chin*np.clip((yy-425)/45,0,1)*np.clip((560-yy)/90,0,1)
        im=cv2.remap(im,(xx-off).astype(np.float32),(yy-up).astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
    if hair:
        H=R(hair); g=H.mean(2); bald=R('bw1' if x=='w' else 'bm1').mean(2); d=bald-g
        a=np.clip((d-26)/105,0,1); a*=1-ell([(320,315,88,112)])*(g>88)
        n,lb,st,_=cv2.connectedComponentsWithStats((a>.3).astype(np.uint8)); keep=np.isin(lb,[i for i in range(1,n) if st[i,4]>500]).astype(np.uint8); a*=G(cv2.dilate(keep,np.ones((5,5))).astype(np.float32),(0,0),1)
        pure=cv2.erode(H,np.ones((5,5))); e=np.clip((a-.6)/.4,0,1)[...,None]; HL=lab(H*e+pure*(1-e)); a=soft(a,.45)
        if hairc: t=hexlab(hairc); HL[...,0]=np.clip(t[0]*.55+HL[...,0]*(.55+t[0]/70),0,96); HL[...,1]=t[1]*(.7+HL[...,0]/200); HL[...,2]=t[2]*(.7+HL[...,0]/200)
        sh=G(np.roll(a[...,0],7,0),(0,0),7)[...,None]*h*.28; im=im*(1-sh); im=im*(1-a)+rgb(HL)*a
    return im.astype(np.uint8)
