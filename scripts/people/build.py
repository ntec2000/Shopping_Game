#!/usr/bin/env python3
"""위키데이터(CC0) 인물·작품·도시 자료 → data/people.json, data/wikiquiz.json, 사진 출처 apps/game-web/public/people/credits.json
사용: python3 scripts/people/build.py <작업 폴더(/tmp/wd)>
작업 폴더: q*.csv(인물), works/films/paint/cities.csv, meta.json(위키미디어 공용 라이선스), titles.json, img/Q*.webp
사진은 자유 라이선스(퍼블릭 도메인·CC0·CC BY·CC BY-SA 등)만, 세상을 떠난 인물만 쓴다. 살아 있는 사람은 사진 없이 이름·설명만.
"""
import csv, json, re, sys, html, os, shutil, collections, pathlib
W = pathlib.Path(sys.argv[1]); ROOT = pathlib.Path(__file__).resolve().parents[2]
KOREA = set()
P = {}
for f in ['q1.csv', 'q2.csv', 'q3.csv', 'q3_45.csv', 'q3_40.csv', 'q3_35.csv']:
    if not (W / f).exists(): continue
    with open(W / f, encoding='utf-8', errors='ignore') as fh:
        for r in csv.DictReader(fh):
            p = r.get('p') or ''
            if not p.startswith('http://www.wikidata.org/entity/Q'): continue
            try: links = int(r['links'])
            except Exception: continue
            q = p.rsplit('/', 1)[1]
            if f == 'q2.csv': KOREA.add(q)
            d = P.setdefault(q, {'id': q, 'ko': r['ko'].strip(), 'desc': r['desc'].strip(), 'birth': set(), 'death': set(), 'links': links})
            if r['birth'][:1].isdigit(): d['birth'].add(int(r['birth'][:4]))
            if r['death'][:1].isdigit(): d['death'].add(int(r['death'][:4]))
cnt = collections.Counter(p['ko'] for p in P.values())
KINDS = ['대통령', '총리', '국왕', '임금', '황제', '여왕', '교황', '독립운동가', '혁명가', '정치인', '외교관', '장군', '군인', '기업인', '경영인', '가수', '배우', '작곡가', '피아니스트', '지휘자', '음악가',
         '영화 감독', '화가', '조각가', '건축가', '사진가', '소설가', '극작가', '시인', '작가', '철학자', '물리학자', '화학자', '수학자', '생물학자', '천문학자', '경제학자', '과학자', '의사', '발명가',
         '탐험가', '우주비행사', '축구', '야구', '농구', '테니스', '골프', '육상', '수영', '피겨', '복싱', '선수', '코미디언', '방송인', '모델', '교황', '승려', '신학자', '학자', '언론인', '디자이너', '만화가', '왕']
def kind(d):
    for k in KINDS:
        if k in d: return k
    return '기타'
BAD = ('살인', '연쇄', '테러', '범죄', '예언자', '포르노', 'AV 배우', '성인 배우')
out = []
for p in P.values():
    k = kind(p['desc'])
    if cnt[p['ko']] > 1 or len(p['ko']) > 30 or not 4 <= len(p['desc']) <= 60 or p['ko'] in p['desc'] or any(b in p['desc'] for b in BAD): continue
    if p['id'] == 'Q9458': continue  # 무함마드: 그림 퀴즈에 쓰지 않음
    kr = p['id'] in KOREA
    need = (8 if k in ('독립운동가', '임금', '왕', '대통령', '총리', '정치인', '시인', '소설가', '화가', '학자') else 14) if kr else (60 if k in ('축구', '선수', '배우', '가수') else 35)
    if p['links'] < need: continue
    out.append([p['id'], p['ko'], p['desc'], min(p['birth']) if p['birth'] else None, max(p['death']) if p['death'] else None, p['links'], k, 1 if kr else 0])
# 사진: 받아 둔 webp + 자유 라이선스 기록
meta = json.loads((W / 'meta.json').read_text()); titles = json.loads((W / 'titles.json').read_text())
by_id = {q: t for t, q in titles.items()}
strip = lambda s: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', s or ''))).strip()[:80]
dst = ROOT / 'apps/game-web/public/people'; dst.mkdir(parents=True, exist_ok=True)
credits = {}
ids = {r[0] for r in out}
for q in sorted(ids):
    src = W / 'img' / f'{q}.webp'
    t = by_id.get(q)
    if not src.exists() or not t or not meta.get(t): continue
    m = meta[t]
    credits[q] = [strip(m.get('Artist')) or '작자 미상', m.get('LicenseShortName') or '', m.get('page') or '']
    shutil.copy(src, dst / f'{q}.webp')
for r in out: r.append(1 if r[0] in credits else 0)
out.sort(key=lambda r: -r[5])
(dst / 'credits.json').write_text(json.dumps(credits, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
(ROOT / 'data/people.json').write_text(json.dumps({'source': 'Wikidata (CC0), 사진: Wikimedia Commons (각 사진의 라이선스는 credits.json)',
    'fields': ['id', 'name', 'desc', 'birth', 'death', 'sitelinks', 'kind', 'korean', 'photo'], 'people': out}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
# 작품·영화·명화·도시
def pairs(f, minlinks=0):
    rows = {}
    if not (W / f).exists(): return []
    with open(W / f, encoding='utf-8', errors='ignore') as fh:
        for r in csv.DictReader(fh):
            if not (r.get('w') or '').startswith('http'): continue
            rows.setdefault(r['w'], [r['wl'].strip(), set(), int(r['links'])])[1].add(r['al'].strip())
    res = [[a, sorted(b)[0], n] for a, b, n in rows.values() if len(b) == 1 and a and len(a) <= 40 and not re.search(r'^Q\d+$', a)]
    c = collections.Counter(x[0] for x in res)
    return sorted([x for x in res if c[x[0]] == 1], key=lambda x: -x[2])
wq = {'works': pairs('works.csv'), 'films': pairs('films.csv'), 'paint': pairs('paint.csv'), 'cities': pairs('cities.csv')}
(ROOT / 'data/wikiquiz.json').write_text(json.dumps({'source': 'Wikidata (CC0)', **wq}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(len(out), 'people,', len(credits), 'photos,', {k: len(v) for k, v in wq.items()})
