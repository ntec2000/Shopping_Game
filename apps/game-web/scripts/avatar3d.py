# 3D 아바타 자료 만들기: CC0 MakeHuman 몸·머리·옷 → public/avatar3d/
# 쓰는 법: python3 scripts/avatar3d.py <vrm-avatar-maker 폴더> <makehuman 폴더>   (고를 것을 늘릴 때만 실행)
# 몸·옷 자료: github.com/ffunch/vrm-avatar-maker 의 web/assets (모두 CC0), 얼굴 모양: MakeHuman targets (CC0)
# .bin 은 gzip으로 묶은 숫자 자료다. 서버 설정이 필요 없게 이름만 .bin 으로 둔다.
import gzip, io, json, os, re, struct, sys
import numpy as np
from PIL import Image
SRC, MH = os.path.join(sys.argv[1], 'web/assets'), os.path.join(sys.argv[2], 'makehuman/data/targets')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'avatar3d')
Q = 1 / 8000  # 얼굴 모양 숫자 한 칸 (데시미터)
os.makedirs(OUT, exist_ok=True)

# 고를 것. 뒤의 글자: t=색을 바꿀 수 있음(밝기만 남긴 그림), c=그림 그대로
HAIR = ['short01', 'short02', 'short03', 'short04', 'culturalibre_hair_05', 'cortu_short_messy_hair', 'afro01', 'cortu_strawberry_cloud_hair', 'cortu_shaggy_green_hair', 'bob01', 'bob02', 'toigo_blunt_bob', 'toigo_blunt_bob_with_bangs', 'toigo_curled_under_bob', 'toigo_curled_under_bob_with_bangs', 'toigo_inverted_bob_with_bangs', 'cortu_straight_bangs', 'faydaen_hair_1', 'long01', 'ponytail01', 'braid01']
TINT = HAIR + [f'eyebrow{i:03}' for i in range(1, 13)] + ['eyelashes01', 'beard_goatee', 'beard_short', 'rehmanpolanski_moustache_viking',
  'fedora01', 'aethelraed_unraed_cloche_hat', 'elvs_crude_t-shirt_male', 'toigo_basic_tucked_t-shirt', 'namuhekam_male_polo_shirt', 'toigo_fisherman_sweater', 'toigo_shift_dress', 'toigo_wool_pants', 'cortu_cargo_pants', 'toigo_ankle_boots_male', 'toigo_mj_cloth_shoes']
KEEP = ['low-poly', 'teeth_front', 'tongue01', 'spamrakuen_tbm_glasses_frames_01', 'spamrakuen_sagerfrogs_glasses_01', 'spamrakuen_sagerfrogs_glasses_02', 'spamrakuen_sagerfrogs_glasses_03', 'toigo_round_glasses_leopard', 'joepal_xmas_cap',
  'male_casualsuit01', 'male_casualsuit03', 'male_casualsuit05', 'male_elegantsuit01', 'female_elegantsuit01', 'female_sportsuit01', 'male_worksuit01', 'cortu_jeans_shorts', 'toigo_long_full_skirt', 'toigo_camisole_dress_with_full_skirt', 'shoes01', 'shoes04', 'shoes05']

# 얼굴 막대: 이름 → (빼기 쪽, 더하기 쪽). 'L/' 은 왼쪽·오른쪽을 함께
MOD = {
  'round': ([], ['head/head-round']), 'oval': ([], ['head/head-oval']), 'square': ([], ['head/head-square']), 'rect': ([], ['head/head-rectangular']),
  'tri': ([], ['head/head-triangular']), 'heart': ([], ['head/head-invertedtriangular']), 'diamond': ([], ['head/head-diamond']),
  'faceW': (['head/head-scale-horiz-decr'], ['head/head-scale-horiz-incr']), 'faceH': (['head/head-scale-vert-decr'], ['head/head-scale-vert-incr']), 'fat': (['head/head-fat-decr'], ['head/head-fat-incr']),
  'chinW': (['chin/chin-width-decr'], ['chin/chin-width-incr']), 'chinH': (['chin/chin-height-decr'], ['chin/chin-height-incr']), 'chinZ': (['chin/chin-prominent-decr'], ['chin/chin-prominent-incr']), 'chinV': ([], ['chin/chin-triangle']), 'jaw': (['chin/chin-bones-decr'], ['chin/chin-bones-incr']),
  'bone': (['cheek/L-cheek-bones-decr'], ['cheek/L-cheek-bones-incr']), 'cheek': (['cheek/L-cheek-volume-decr'], ['cheek/L-cheek-volume-incr']), 'brow': (['forehead/forehead-scale-vert-decr'], ['forehead/forehead-scale-vert-incr']),
  'eyeS': (['eyes/L-eye-scale-decr'], ['eyes/L-eye-scale-incr']), 'eyeH': (['eyes/L-eye-height1-decr', 'eyes/L-eye-height2-decr', 'eyes/L-eye-height3-decr'], ['eyes/L-eye-height1-incr', 'eyes/L-eye-height2-incr', 'eyes/L-eye-height3-incr']),
  'gap': (['eyes/L-eye-trans-in'], ['eyes/L-eye-trans-out']), 'eyeY': (['eyes/L-eye-trans-down'], ['eyes/L-eye-trans-up']), 'tilt': (['eyes/L-eye-corner2-down'], ['eyes/L-eye-corner2-up']), 'inner': (['eyes/L-eye-corner1-down'], ['eyes/L-eye-corner1-up']),
  'fold': (['eyes/L-eye-eyefold-down'], ['eyes/L-eye-eyefold-up']), 'mono': (['eyes/L-eye-eyefold-concave'], ['eyes/L-eye-eyefold-convex']), 'epi': (['eyes/L-eye-epicanthus-out'], ['eyes/L-eye-epicanthus-in']), 'bag': (['eyes/L-eye-bag-decr'], ['eyes/L-eye-bag-incr']),
  'noseS': (['nose/nose-volume-decr'], ['nose/nose-volume-incr']), 'noseW': (['nose/nose-scale-horiz-decr'], ['nose/nose-scale-horiz-incr']), 'noseH': (['nose/nose-scale-vert-decr'], ['nose/nose-scale-vert-incr']), 'noseZ': (['nose/nose-scale-depth-decr'], ['nose/nose-scale-depth-incr']), 'hump': (['nose/nose-hump-decr'], ['nose/nose-hump-incr']), 'tip': (['nose/nose-point-down'], ['nose/nose-point-up']), 'tipW': (['nose/nose-point-width-decr'], ['nose/nose-point-width-incr']), 'wing': (['nose/nose-flaring-decr'], ['nose/nose-flaring-incr']), 'bridge': (['nose/nose-width1-decr', 'nose/nose-width2-decr'], ['nose/nose-width1-incr', 'nose/nose-width2-incr']),
  'mouthW': (['mouth/mouth-scale-horiz-decr'], ['mouth/mouth-scale-horiz-incr']), 'mouthY': (['mouth/mouth-trans-down'], ['mouth/mouth-trans-up']), 'lips': (['mouth/mouth-upperlip-volume-decr', 'mouth/mouth-lowerlip-volume-decr', 'mouth/mouth-upperlip-height-decr', 'mouth/mouth-lowerlip-height-decr'], ['mouth/mouth-upperlip-volume-incr', 'mouth/mouth-lowerlip-volume-incr', 'mouth/mouth-upperlip-height-incr', 'mouth/mouth-lowerlip-height-incr']), 'corner': (['mouth/mouth-angles-down'], ['mouth/mouth-angles-up']), 'laugh': (['mouth/mouth-laugh-lines-out'], ['mouth/mouth-laugh-lines-in']),
  'earS': (['ears/L-ear-scale-decr'], ['ears/L-ear-scale-incr']), 'earW': (['ears/L-ear-wing-decr'], ['ears/L-ear-wing-incr']), 'neck': (['neck/neck-scale-horiz-decr'], ['neck/neck-scale-horiz-incr']), 'double': (['neck/neck-double-decr'], ['neck/neck-double-incr']),
}

def pack(name, blob):
  with open(os.path.join(OUT, name), 'wb') as raw, gzip.GzipFile(filename='', mode='wb', compresslevel=9, fileobj=raw, mtime=0) as h: h.write(blob)
def read_target(p):
  return [(int(a), float(x), float(y), float(z)) for a, x, y, z in (l.split() for l in open(p) if l.strip() and l[0] != '#')]
def join(files):
  acc = {}
  for f in files:
    for g in ([f.replace('L-', 'l-'), f.replace('L-', 'r-')] if '/L-' in f else [f]):
      for v, *d in read_target(os.path.join(MH, g + '.target')): acc[v] = [a + b for a, b in zip(acc.get(v, [0, 0, 0]), d)]
  return sorted((v, *d) for v, d in acc.items())

J = lambda n: json.load(open(os.path.join(SRC, n)))
info = {'q': Q}
for n in ('base', 'macros', 'faces', 'rig'):
  d = J(n + '.json')
  if n == 'macros': info['macro'] = {'targets': list(d['targets']), 'layout': d['layout'], 'more': d['more']['layout'], 'parts': {k: v['parts'] for k, v in d['macro']['macrotargets'].items()}}
  elif n == 'faces': info['faces'] = {'targets': list(d['targets']), 'layout': d['layout']}
  elif n == 'rig': info['rig'] = {'bones': d['bones'], 'cubes': d['cubes'], 'layout': d['layout']}
  else: info['base'] = {'n': d['vertexCount'], 'layout': d['layout']}
for a, b in (('base', 'base'), ('macros', 'macros'), ('macros-more', 'more'), ('faces', 'faces'), ('skin', 'skin')):
  with open(f'{SRC}/{a}.bin.gz', 'rb') as f, open(f'{OUT}/{b}.bin', 'wb') as o: o.write(f.read())

blob, layout = bytearray(), {}
def chunk(name, kind, vals, flag):
  blob.extend(b'\0' * (-len(blob) % 4)); layout[name] = [len(blob), len(vals), kind, flag]
  d = struct.pack(f'<{len(vals)}{kind}', *vals); blob.extend(d[0::2] + d[1::2])
for k, sides in MOD.items():
  for s, files in zip('-+', sides):
    rows = join(files)
    if not rows: continue
    chunk(k + s + ':g', 'H', [b - a for a, b in zip([-1] + [r[0] for r in rows], [r[0] for r in rows])], 'planes')
    chunk(k + s + ':d', 'h', [max(-32767, min(32767, round(r[1 + c] / Q))) for c in range(3) for r in rows], 'xyz')
pack('shape.bin', bytes(blob)); info['shape'] = {'keys': list(MOD), 'layout': layout}

def tex(src, dst, size, tint=False, q=82, skin=False, soft=1):
  im = Image.open(src).convert('RGB') if skin else Image.open(src)
  if skin:  # 옷에 늘 가려지는 몸통 그림은 단색에 가깝게 뭉갠다 (얼굴·손만 자세히)
    n = im.width / 1000; box = tuple(round(v * n) for v in (0, 0, 625, 850)); im.paste(im.crop(box).resize((3, 3), Image.BOX).resize((box[2], box[3]), Image.BICUBIC), box)
  alpha = im.mode in ('RGBA', 'LA', 'P') and im.convert('RGBA').getchannel('A').getextrema()[0] < 250
  im = im.convert('RGBA' if alpha else 'RGB')
  if max(im.size) > size: im = im.resize((size, round(im.height * size / im.width)), Image.LANCZOS)
  if tint:  # 밝기만 남기고 평균을 0.4로 맞춘다. 화면에서 고른 색을 곱한다
    a = np.asarray(im, dtype=np.float32) / 255; lin = a[..., :3] ** 2.2 @ np.array([.3, .59, .11], np.float32); m = a[..., 3] > .5 if alpha else np.ones(lin.shape, bool); lin = lin ** soft
    l = np.clip(lin / max(1e-4, lin[m].mean()) * .4, .02, 1) ** (1 / 2.2)
    g = Image.fromarray((l * 255).astype(np.uint8)); im = Image.merge('RGBA', (g, g, g, im.getchannel('A'))) if alpha else Image.merge('RGB', (g, g, g))
  im.save(os.path.join(OUT, dst), quality=q, method=6, **({'alpha_quality': 90, 'exact': True} if alpha else {}))
items = {}
for n in TINT + KEEP:
  d = J(f'items/{n}.json'); id = re.sub(r'^(toigo|cortu|culturalibre|elvs|joepal|namuhekam|aethelraed_unraed|rehmanpolanski|spamrakuen(_sagerfrogs|_tbm)?|faydaen)_', '', n).replace('-', '_').lower()
  assert id not in items, id
  with open(f'{SRC}/items/{n}.bin.gz', 'rb') as f, open(f'{OUT}/{id}.bin', 'wb') as o: o.write(f.read())
  items[id] = {'n': d['vertexCount'], 'cut': d['cutout'], 'scale': d['scale'], 'layout': d['layout'], 'tint': n in TINT, 'tex': bool(d.get('texture'))}
  if d.get('texture'): tex(f"{SRC}/textures/{d['texture']}", id + '.webp', 1024 if n in HAIR or n in KEEP[9:] else 512, n in TINT, soft=.6 if n in HAIR else 1)
info['items'] = items
for a in ('young', 'middleage', 'old'):
  for r in ('caucasian', 'asian', 'african'):
    for g in ('male', 'female'): tex(f'{SRC}/textures/skin_{a}_{r}_{g}.jpg', f'skin_{a}_{r}_{g}.webp', 2048 if a == 'young' and r == 'asian' else 1024, q=84, skin=True)
tex(f'{SRC}/textures/eye_brownlight.jpg', 'eye.webp', 512, q=90)  # 눈동자 색은 화면에서 입힌다
for m in ('beard', 'lips', 'eyeshadow'): Image.open(f'{SRC}/masks/mask_{m}.png').convert('L').resize((1024, 1024), Image.LANCZOS).save(f'{OUT}/mask_{m}.webp', quality=80)
json.dump(info, open(os.path.join(OUT, 'avatar.json'), 'w'), separators=(',', ':'))
print(sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) // 1024, 'KB', len(items), 'items')
