#!/usr/bin/env python3
"""PC에서 받은 인물 사진(img/Q*.webp)과 저작자·라이선스(meta.json)를 앱에 넣는다.
사용: python3 scripts/people/apply_photos.py <img 폴더> <meta.json>
- 자유 라이선스(퍼블릭 도메인·CC0·CC BY·CC BY-SA 등)만. NC·ND·공정 이용·라이선스 미상은 뺀다.
- 세상을 떠난 인물(data/people.json 의 death 값이 있는 사람)만 사진 문제에 쓴다.
"""
import json, re, shutil, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
img, meta = pathlib.Path(sys.argv[1]), json.loads(pathlib.Path(sys.argv[2]).read_text(encoding='utf-8'))
FREE = re.compile(r'^(public domain|pd\b|pd-|cc0|cc[ -]by(-sa)?( |-)?[\d.]*|cc by(-sa)? [\d.]+( \w+)?|attribution|gfdl|fal|free art|no restrictions|godl|ogl|copyrighted free use|kogl type 1)', re.I)
BAD = re.compile(r'\b(nc|nd|non-?commercial|no ?deriv|fair use)\b', re.I)
pj = ROOT / 'data/people.json'; d = json.loads(pj.read_text(encoding='utf-8'))
dst = ROOT / 'apps/game-web/public/people'; dst.mkdir(parents=True, exist_ok=True)
cred = json.loads((dst / 'credits.json').read_text(encoding='utf-8')) if (dst / 'credits.json').exists() else {}
skip = {'license': 0, 'alive': 0, 'nofile': 0}
for r in d['people']:
    q = r[0]
    if q in cred: r[8] = 1; continue
    m, f = meta.get(q), img / f'{q}.webp'
    if not m or not f.exists(): skip['nofile'] += 1 if m else 0; continue
    if not r[4]: skip['alive'] += 1; continue
    lic = m[1]
    if not lic or BAD.search(lic) or not FREE.search(lic): skip['license'] += 1; continue
    shutil.copy(f, dst / f'{q}.webp'); cred[q] = [m[0], lic, m[2]]; r[8] = 1
(dst / 'credits.json').write_text(json.dumps(cred, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
pj.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('사진', len(cred), '장 · 뺀 것', skip)
