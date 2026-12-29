"""시작 인물 남녀 100명씩의 줄을 만든다: 얼굴, 머리, 머리 색, 옷, 안경, 모자, 속눈썹, 바탕, 피부색, 그 뒤는 BEND 차례의 비율(1/10). 쓰기: python scripts/avatar-photo/start.py OUT.json. 나온 줄을 src/talk/avatar-photo.ts의 MIXES에 넣는다"""
import json,random,sys
import numpy as np
from people import table
# 옛 얼굴 49명 가운데 서로 가장 덜 닮은 25명
old={"w": [[0, 2, 1, 1, 0, 0, 1, 8], [48, 11, 1, 3, 1, 0, 0, 3], [38, 9, 0, 7, 0, 0, 0, 3], [36, 4, 0, 3, 5, 0, 1, 9], [40, 8, 0, 5, 0, 0, 0, 5], [45, 11, 6, 5, 0, 0, 0, 1], [25, 3, 0, 0, 0, 0, 0, 1], [30, 12, 0, 7, 7, 0, 0, 5], [1, 5, 2, 8, 1, 0, 0, 0], [7, 11, 0, 1, 0, 0, 0, 2], [3, 4, 0, 3, 0, 0, 0, 9], [39, 2, 2, 1, 1, 0, 1, 4], [28, 4, 1, 3, 0, 0, 0, 3], [43, 4, 1, 1, 0, 0, 0, 7], [47, 12, 6, 2, 0, 0, 0, 0], [46, 9, 0, 1, 3, 0, 1, 9], [8, 1, 0, 5, 0, 0, 0, 3], [26, 5, 2, 2, 1, 0, 1, 9], [42, 9, 0, 2, 4, 0, 0, 6], [27, 6, 0, 4, 0, 0, 0, 0], [37, 6, 1, 2, 0, 0, 0, 0], [44, 6, 0, 3, 1, 0, 1, 8], [4, 6, 2, 2, 0, 0, 0, 4], [2, 3, 1, 4, 0, 0, 1, 1], [31, 10, 1, 1, 0, 0, 1, 2]], "m": [[0, 1, 0, 1, 0, 0, 0, 8], [46, 3, 0, 3, 3, 0, 0, 9], [34, 11, 0, 3, 0, 0, 0, 8], [44, 8, 1, 2, 1, 0, 0, 8], [38, 9, 0, 5, 0, 0, 0, 3], [28, 6, 2, 4, 0, 0, 0, 3], [32, 9, 0, 1, 0, 0, 0, 6], [7, 11, 6, 2, 0, 0, 0, 2], [2, 9, 0, 7, 5, 0, 0, 4], [3, 6, 1, 8, 3, 0, 0, 3], [48, 8, 6, 7, 1, 0, 0, 3], [43, 9, 0, 0, 0, 0, 0, 7], [25, 2, 1, 2, 0, 0, 0, 1], [4, 9, 0, 4, 0, 0, 0, 0], [37, 3, 1, 3, 0, 0, 0, 0], [36, 8, 0, 1, 5, 0, 0, 9], [1, 3, 0, 3, 0, 0, 0, 9], [29, 14, 0, 3, 0, 0, 0, 4], [45, 0, 6, 4, 0, 0, 0, 1], [8, 4, 0, 5, 0, 0, 0, 6], [41, 5, 1, 3, 0, 0, 0, 2], [31, 7, 0, 7, 0, 0, 0, 2], [47, 9, 6, 8, 0, 0, 0, 0], [40, 1, 0, 2, 0, 0, 0, 5], [5, 2, 1, 2, 0, 0, 0, 5]]}; T={}
for p in table(): T.setdefault(p['x'],[]).append(p)
YOUNG={'w':[1,2,3,4,5,6,7,8,9,12,13,14,0],'m':[0,1,2,3,4,5,6,7,8,9,10,12,13,14,11]}
AGED={'w':[0,4,5,8,9,11,12,4],'m':[0,3,5,8,9,11,1,2]}
MOST=[5,5,6,5,7,6,6,7,6,6,5,6,6] # faceW chinL jaw cheek eyeW eyeH gap tilt browY noseW noseL mouthW mouthH
CURL={'w':[2,10,11,12,0,14],'m':[0,5,6,11,14]}
def deal(r,items):
    bag=[]
    while True:
        if not bag: bag=list(items); r.shuffle(bag)
        yield bag.pop()
out={}
for x in 'wm':
    r=random.Random(5 if x=='w' else 6); hy,ha,hc=(deal(r,d[x]) for d in (YOUNG,AGED,CURL)); top=deal(r,range(9)); back=deal(r,range(10)); g=deal(r,[1,2,3,4,5,7,10,8 if x=='w' else 7])
    sm=deal(r,[5,6,7,8,4,6,7]); new=[]
    for i,p in enumerate(T[x]):
        n=int(p['id'][1:])-1; dark=p['skin']>=5; a=p['age']
        hair=next(hc if dark else ha if a>=45 else hy)
        c=(r.choice([6,6,0,1]) if a>=60 else r.choice([0,1,1,6]) if a>=50 else r.choice([3,4,4,2]) if p['home'] in('Russian','German') else 0 if dark else r.choice([0,1,1,2]) if p['skin']>=3 else r.choice([0,0,0,1,1,1,2,2,3] if x=='w' else [0,0,0,0,1,1,2]))
        t=next(top)
        if t==5 and p['home']!='Korean': t=r.choice([0,1,2,3,7])
        new.append([n,hair,c,t,next(g) if r.random()<(.3 if a>=40 else .2) else 0,0,r.choice([0,1,1]) if x=='w' and a<45 else 0,next(back),(p['skin'] or (0 if r.random()<.15 else 1)),next(sm)])
    q=np.random.default_rng(3 if x=='w' else 4); far=[]
    for _ in old[x]:
        c=q.choice([-1,-.5,.5,1],(400,13)); far.append(c[np.argmax(np.abs(c[:,None]-np.array(far)[None]).mean(-1).min(1))] if far else c[0]*0)
    # 옛 얼굴은 그림이 서로 닮아서 앱의 비율로 벌려 놓는다. 첫 사람은 기준이라 그대로 둔다
    o=[[*v,([1,2,1,3,1,2][i%6] if i else 1),*([[0,3,4][i%3],*(int(round(t*m)) for t,m in zip(far[i],MOST))] if i else [])] for i,v in enumerate(old[x])]
    r.shuffle(new); rows=[o[0]]; k=1; j=0
    while len(rows)<len(o)+len(new):
        if (len(rows)%4==0 and k<len(o)) or j>=len(new): rows.append(o[k]); k+=1
        else: rows.append(new[j]); j+=1
    out[x]=rows
json.dump(out,open(sys.argv[1],'w')); print({k:len(v) for k,v in out.items()})
