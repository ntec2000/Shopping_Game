import json,urllib.request,urllib.error,os,io,time,re,html,concurrent.futures as cf
from PIL import Image
m=json.load(open('meta.json')); titles=json.load(open('titles.json'))
OK=('Public domain','CC0','No restrictions','Attribution','Copyrighted free use','KOGL Type 1','OGL v1.0','OGL v3.0','GODL-India')
def lic_ok(v):
    if not v or not v.get('thumb') or v.get('Restrictions') or v.get('mime')=='image/svg+xml': return False
    l=v.get('LicenseShortName') or ''
    return l in OK or re.match(r'^CC BY(-SA)? [1-4]\.[05]',l) is not None
os.makedirs('img',exist_ok=True)
UA={'User-Agent':'kkb-quiz-builder/1.0 (educational quiz builder)'}
jobs=[(t,titles[t],v) for t,v in m.items() if lic_ok(v) and t in titles]
print('ok',len(jobs),flush=True)
def get(job):
    t,q,v=job; out=f'img/{q}.webp'
    if os.path.exists(out): return 'skip'
    for a in range(8):
        try:
            time.sleep(0.4)
            u=v['thumb'].split('?')[0].replace('https://thumb.wikimedia.org/','https://upload.wikimedia.org/'); b=urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=40).read(); break
        except urllib.error.HTTPError as e:
            if e.code==404: return 'err'
            time.sleep(int(e.headers.get('retry-after') or 10)+1)
        except Exception: time.sleep(5)
    else: return 'err'
    try:
        im=Image.open(io.BytesIO(b)).convert('RGB'); w,h=im.size
        tw,th=(w,int(w*4/3)) if h>=w*4/3 else (int(h*3/4),h)
        x=(w-tw)//2; y=0 if h>tw*4/3 else 0
        im=im.crop((x,y,x+tw,y+th)).resize((180,240),Image.LANCZOS)
        im.save(out,'WEBP',quality=70,method=6); return 'ok'
    except Exception: return 'err'
n=0
import sys
LIMIT=int(sys.argv[1]) if len(sys.argv)>1 else len(jobs)
jobs=jobs[:LIMIT]
with cf.ThreadPoolExecutor(1) as ex:
    for r in ex.map(get,jobs):
        n+=1
        if n%500==0: print(n,flush=True)
print('done',flush=True)
