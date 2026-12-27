"""카드 대전 그림 만들기: OpenDuelyst(CC0 1.0)의 유닛 그림에서 숨쉬기·공격 두 줄만 잘라 작은 WebP로 묶는다.
쓰는 법: python3 scripts/duel/art.py <open-duelyst/duelyst 폴더>
나오는 것: public/duel/<그림>.webp, src/games/duel/art.json (그림마다 [너비, 높이, 숨쉬기 장수, 공격 장수, 발 x, 발 y])"""
import json, plistlib, re, sys
from pathlib import Path
from PIL import Image

src, web = Path(sys.argv[1]) / 'app/resources', Path(__file__).resolve().parents[2]
cards = json.loads((web / 'src/games/duel/cards.json').read_text())['cards']
out = web / 'public/duel'; out.mkdir(exist_ok=True)

def load(path):
    sheet = Image.open(path.with_suffix('.png')).convert('RGBA'); anims = {}
    for name, f in plistlib.loads(path.with_suffix('.plist').read_bytes())['frames'].items():
        m = re.match(r'.*_(\w+?)_(\d+)\.png$', name)
        x, y, w, h = map(int, re.findall(r'-?\d+', f.get('frame') or f['textureRect'])[:4])
        anims.setdefault(m[1] if m else 'one', []).append((int(m[2]) if m else 0, sheet.crop((x, y, x + w, y + h))))
    return {k: [im for _, im in sorted(v, key=lambda t: t[0])] for k, v in anims.items()}

def pick(frames, n):
    return frames if len(frames) <= n else [frames[i * len(frames) // n] for i in range(n)]

meta = {}
for c in cards:
    art = c['art']
    if c['t'] == 's':
        fr = load(src / 'icons' / art); im = next(iter(fr.values()))[0]
        im.save(out / f'{art}.webp', lossless=True); continue
    a = load(src / 'units' / art)
    idle, hit = pick(a.get('breathing') or a['idle'], 8), pick(a['attack'], 10)
    boxes = [f.getbbox() for f in idle + hit if f.getbbox()]
    l, t = min(b[0] for b in boxes), min(b[1] for b in boxes); r, b = max(x[2] for x in boxes), max(x[3] for x in boxes)
    w, h = r - l, b - t
    sheet = Image.new('RGBA', (w * max(len(idle), len(hit)), h * 2))
    for row, fs in enumerate((idle, hit)):
        for i, f in enumerate(fs): sheet.paste(f.crop((l, t, r, b)), (i * w, row * h))
    sheet.save(out / f'{art}.webp', lossless=True, method=6)
    foot = idle[0].getbbox()
    meta[art] = [w, h, len(idle), len(hit), (foot[0] + foot[2]) // 2 - l, foot[3] - t]
(web / 'src/games/duel/art.json').write_text('{\n' + ',\n'.join(f' "{k}": {json.dumps(v)}' for k, v in meta.items()) + '\n}\n')
