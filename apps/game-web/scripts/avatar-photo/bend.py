"""쓰기: python scripts/avatar-photo/bend.py RAW WORK      (RAW에 marks.json이 있어야 한다. 사람마다 정한 비율은 bend.json. 얼굴 닮음을 재며 사람마다 15가지 가운데 가장 덜 닮은 것을 골랐다)
얼굴의 눈·눈썹·코·입·턱 자리를 사람마다 다르게 옮긴다(그림 모델이 늘 비슷한 비율로 그리므로). 값은 -1~1"""
import json, os, sys
import cv2, numpy as np
from scipy.interpolate import RBFInterpolator
ER_=[33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7]; EL_=[263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249]
BR_=[70,63,105,66,107,55,65,52,53,46]; BL_=[300,293,334,296,336,285,295,282,283,276]
NO_=[168,6,197,195,5,4,1,2,98,327,64,294,48,278,129,358,97,326]; LP_=[61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146,13,14]
OV_=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
KEYS=['eyeS','eyeH','eyeGap','eyeTilt','eyeY','browY','browTilt','noseW','noseL','mouthW','lip','mouthY','jaw','chin','cheek','fore','len']
def bend(im,lm,z):
    l=np.array(lm,np.float64); a,b,c=l[234],l[454],l[152]; H=np.hypot(*(b-a))/2; mid=(a+b)/2
    ids=[*ER_,*EL_,*BR_,*BL_,*NO_,*LP_,*OV_]; P=l[ids]; Q=P.copy(); at={}; n=0
    for k,v in (('er',ER_),('el',EL_),('br',BR_),('bl',BL_),('no',NO_),('lp',LP_),('ov',OV_)): at[k]=slice(n,n+len(v)); n+=len(v)
    g=lambda k:float(z.get(k,0)); mx=mid[0]; eyeY=(P[at['er']][:,1].mean()+P[at['el']][:,1].mean())/2; lipY=P[at['lp']][:,1].mean()
    for s,e,w in ((-1,'er','br'),(1,'el','bl')):
        q=Q[at[e]]; m=q.mean(0); d=q-m; t=s*g('eyeTilt')*-.13; r=np.array([[np.cos(t),-np.sin(t)],[np.sin(t),np.cos(t)]])
        d=d*[1+.15*g('eyeS'),1+.13*g('eyeS')+.2*g('eyeH')]@r.T; mv=np.array([s*.055*H*g('eyeGap'),.05*H*g('eyeY')]); Q[at[e]]=m+d+mv
        q=Q[at[w]]; m=q.mean(0); d=q-m; t=s*g('browTilt')*-.13; r=np.array([[np.cos(t),-np.sin(t)],[np.sin(t),np.cos(t)]]); Q[at[w]]=m+d@r.T+mv+[0,-.06*H*g('browY')]
    q=Q[at['no']]; top=l[168][1]; f=(q[:,1]-top)/(l[2][1]-top); q[:,0]=mx+(q[:,0]-mx)*(1+.2*g('noseW')*np.clip(f,.2,1)); q[:,1]+=.075*H*g('noseL')*np.clip(f,0,1)
    q=Q[at['lp']]; m=q.mean(0); Q[at['lp']]=m+(q-m)*[1+.16*g('mouthW'),1+.3*g('lip')]+[0,.05*H*g('mouthY')+.04*H*g('noseL')]
    q=Q[at['ov']]; y=(q[:,1]-eyeY)/(c[1]-eyeY); hill=lambda t,w:np.clip(1-((y-t)/w)**2,0,1)**2
    q[:,0]=mx+(q[:,0]-mx)*(1+.13*g('jaw')*hill(.75,.45)+.07*g('cheek')*hill(.3,.45)+.09*g('fore')*hill(-.6,.7)+.12*g('jaw')*hill(1.0,.25)); q[:,1]+=.13*H*g('chin')*np.clip((y-.6)/.4,0,1)-.06*H*g('fore')*np.clip(-y-.3,0,1)
    h,w=im.shape[:2]
    far=[(x,y) for x in np.linspace(0,w,7) for y in (0,h)]+[(x,y) for x in (0,w) for y in np.linspace(0,h,7)[1:-1]]
    neck=[(mx+s*.75*H,c[1]+.75*H) for s in (-1,1)]+[(mx,c[1]+.8*H),(mx-1.75*H,eyeY),(mx+1.75*H,eyeY),(mx,l[10][1]-.75*H)]
    keep=np.array(far+neck); Q,P=np.vstack([Q,keep]),np.vstack([P,keep])
    _,u=np.unique(np.round(Q,1),axis=0,return_index=True)
    st=8; gy,gx=np.mgrid[0:h+st:st,0:w+st:st]; G=np.stack([gx.ravel(),gy.ravel()],1).astype(float)
    M=RBFInterpolator(Q[u],P[u]-Q[u],kernel='thin_plate_spline',smoothing=3)(G).reshape(*gx.shape,2).astype(np.float32)
    F=cv2.resize(M,((w//st+1)*st,(h//st+1)*st),interpolation=cv2.INTER_CUBIC)
    # 격자 점이 정확히 칸 모서리에 오도록 직접 옮긴다
    yy,xx=np.mgrid[:h,:w].astype(np.float32); D=cv2.remap(M,xx/st,yy/st,cv2.INTER_LINEAR)
    s=1+.09*g('len'); fy=(yy-c[1])/1+0  # 세로로 길거나 짧은 얼굴
    out=cv2.remap(im,xx+D[...,0],yy+D[...,1],cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
    if g('len'): out=cv2.warpAffine(out,np.float32([[1,0,0],[0,s,c[1]*(1-s)]]),(w,h),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
    return out

# 지나치면 만화처럼 보이는 곳은 조금만 옮긴다
SOFT=dict(noseW=.6,noseL=.45,chin=.5,jaw=.65,len=.6,eyeY=.5,eyeGap=.6,mouthY=.4,eyeTilt=.7,browTilt=.7)
if __name__=='__main__':
    R,O=sys.argv[1:3]; os.makedirs(O,exist_ok=True); LM=json.load(open(f'{R}/marks.json'))
    for k,v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'bend.json'))).items():
        if k in LM and not os.path.exists(f'{O}/{k}.png'): cv2.imwrite(f'{O}/{k}.png',bend(cv2.imread(f'{R}/{k}.png'),LM[k],{q:v*SOFT.get(q,.8) for q,v in zip(KEYS,v)}))
