# 이모티콘 말에 쓰인 글자의 윤곽선을 Jua(OFL 1.1)에서 뽑는다. 결과: src/talk/emo-live-glyph.ts
# 쓰는 법: apps/game-web에서 python scripts/emo-glyphs.py (fonttools, brotli 필요). 말을 고치면 다시 돌린다
import re,glob,json,math
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
src=open('src/talk/emo-live-data.ts',encoding='utf8').read()
chars=set()
for m in re.findall(r"'([^'|\n]*)\|[^'\n]*\|[^'\n]*'",src): chars|=set(m)
chars-={' '}
def rdp(p,e):
    if len(p)<3: return p
    (ax,ay),(bx,by)=p[0],p[-1];L=math.hypot(bx-ax,by-ay)
    d=[abs((by-ay)*(x-ax)-(bx-ax)*(y-ay))/L if L else math.hypot(x-ax,y-ay) for x,y in p[1:-1]]
    i=max(range(len(d)),key=d.__getitem__)
    return [p[0],p[-1]] if d[i]<=e else rdp(p[:i+2],e)[:-1]+rdp(p[i+1:],e)
def path(rec,k):
    o='';pts=[]
    def flush():
        nonlocal o,pts
        if len(pts)>2:
            if pts[0]!=pts[-1]: pts.append(pts[0])
            far=max(range(len(pts)),key=lambda i:math.dist(pts[i],pts[0]));q=rdp(pts[:far+1],1.0)[:-1]+rdp(pts[far:],1.0)
            r=[(round(x),round(y)) for x,y in q[:-1]];x,y=r[0];o+=f'M{x} {y}l'
            s=''
            for a,b in r[1:]:
                for n in (a-x,b-y): s+=('' if n<0 or not s else ' ')+str(n)
                x,y=a,b
            o+=s+'z'
        pts=[]
    for op,a in rec:
        a=[(x*k,-y*k) for x,y in a if x is not None] if a else []
        if op=='moveTo': flush();pts=[a[0]]
        elif op=='lineTo': pts.append(a[0])
        elif op=='qCurveTo':
            c=a[:-1];e=a[-1];p0=pts[-1]
            for i,q in enumerate(c):
                n=e if i==len(c)-1 else ((q[0]+c[i+1][0])/2,(q[1]+c[i+1][1])/2)
                for t in (.25,.5,.75,1): pts.append(tuple((1-t)**2*p0[j]+2*t*(1-t)*q[j]+t*t*n[j] for j in (0,1)))
                p0=n
        elif op=='curveTo':
            p0=pts[-1]
            for t in (.2,.4,.6,.8,1): pts.append(tuple((1-t)**3*p0[j]+3*t*(1-t)**2*a[0][j]+3*t*t*(1-t)*a[1][j]+t**3*a[2][j] for j in (0,1)))
    flush();return o
out={}
for f in sorted(glob.glob('public/post-fonts/jua-*.woff2')):
    t=TTFont(f);cm=t.getBestCmap();gs=t.getGlyphSet();k=200/t['head'].unitsPerEm
    for c in sorted(chars-set(out)):
        if ord(c) in cm:
            g=gs[cm[ord(c)]];p=DecomposingRecordingPen(gs);g.draw(p);out[c]=[round(g.width*k),path(p.value,k)]
assert not chars-set(out),chars-set(out)
print(len(out))
open('src/talk/emo-live-glyph.ts','w',encoding='utf8',newline='\n').write('/** 이모티콘 글자 윤곽선: [너비, 선]. 글자 크기 200, 밑줄 0. Jua 글꼴(SIL OFL 1.1, public/post-fonts/OFL-jua.txt)에서 scripts/emo-glyphs.py로 뽑음 */\nexport const GLYPH: Record<string, [number, string]> = '+json.dumps(out,ensure_ascii=False,separators=(',',':'))+';\n')
