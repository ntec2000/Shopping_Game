import json,urllib.parse,urllib.request,time,sys
P=json.load(open('people.json'))
BAD=('살인','연쇄','테러','범죄','예언자','포르노','AV 배우')
def ok(p):
    return p['img'] and p['death'] and max(p['death'])<='2024-12-31' and not any(b in p['desc'] for b in BAD) and p['id'] not in ('Q9458',)
C=sorted([p for p in P if ok(p)],key=lambda x:-x['links'])
print('candidates',len(C))
titles={}
for p in C:
    t=urllib.parse.unquote(sorted(p['img'])[0].rsplit('/',1)[1])
    titles['File:'+t]=p['id']
meta={}
try: meta=json.load(open('meta.json'))
except: pass
todo=[t for t in titles if t not in meta]
UA={'User-Agent':'kkb-quiz-builder/1.0 (educational quiz builder)'}
for i in range(0,len(todo),50):
    chunk=todo[i:i+50]
    q=urllib.parse.urlencode({'action':'query','format':'json','prop':'imageinfo','iiprop':'url|extmetadata|size|mime','iiurlwidth':240,'iiextmetadatafilter':'LicenseShortName|Artist|LicenseUrl|Credit|AttributionRequired|Restrictions','titles':'|'.join(chunk)})
    d=None
    for a in range(6):
        try:
            d=json.load(urllib.request.urlopen(urllib.request.Request('https://commons.wikimedia.org/w/api.php',data=q.encode(),headers=UA),timeout=60)); break
        except Exception as e: print('retry',e,flush=True); time.sleep(20*(a+1))
    if not d: continue
    norm={n['to']:n['from'] for n in d['query'].get('normalized',[])}
    for pg in d['query']['pages'].values():
        t=norm.get(pg['title'],pg['title'])
        ii=(pg.get('imageinfo') or [None])[0]
        meta[t]=ii and {'thumb':ii.get('thumburl'),'w':ii.get('thumbwidth'),'h':ii.get('thumbheight'),'mime':ii.get('mime'),'page':ii.get('descriptionurl'),
          **{k:(ii.get('extmetadata',{}).get(k) or {}).get('value') for k in ('LicenseShortName','Artist','LicenseUrl','Restrictions','AttributionRequired')}}
    if i%1000==0: print(i,len(meta)); json.dump(meta,open('meta.json','w'))
    time.sleep(1.5)
json.dump(meta,open('meta.json','w')); json.dump(titles,open('titles.json','w'))
print('done',len(meta))
