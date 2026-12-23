#!/usr/bin/env python3
"""VRoid 공식 견본(CC0)에서 아바타 부품만 골라 public/avatar3d 로 줄인다.
쓰는 법: python3 -I scripts/avatar3d.py <vrm 폴더> <나갈 폴더>
자료: github.com/madjin/vrm-samples 의 vroid/beta. 파일 안 이용 조건이 모두 CC0(누구나, 상업용 가능)."""
import io, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image

SRC, OUT = map(Path, sys.argv[1:3])
B = {'Hips': 'pelvis', 'Spine': 'spine_01', 'Chest': 'spine_02', 'UpperChest': 'spine_03', 'Neck': 'neck_01', 'Head': 'head', 'Shoulder': 'clavicle', 'UpperArm': 'upperarm', 'LowerArm': 'lowerarm', 'Hand': 'hand',
     'UpperLeg': 'thigh', 'LowerLeg': 'calf', 'Foot': 'foot', 'ToeBase': 'ball', 'FaceEye': 'eye', **{a + str(i): f'{b}_0{i}' for a, b in [('Thumb', 'thumb'), ('Index', 'index'), ('Middle', 'middle'), ('Ring', 'ring'), ('Little', 'pinky')] for i in (1, 2, 3)}}
KEEP = ['MTH_Fun', 'MTH_Joy', 'MTH_Sorrow', 'MTH_Surprised', 'MTH_A', 'MTH_I', 'MTH_U', 'MTH_E', 'MTH_O', 'EYE_Close_R', 'EYE_Close_L', 'EYE_Joy_R', 'EYE_Joy_L', 'EYE_Fun', 'EYE_Surprised', 'BRW_Fun', 'BRW_Joy', 'BRW_Sorrow', 'BRW_Angry', 'BRW_Surprised']


class Vrm:
    def __init__(s, name):
        b = (SRC / f'{name}.vrm').read_bytes(); k = struct.unpack('<I', b[12:16])[0]; s.j = json.loads(b[20:20 + k]); s.b = b[28 + k:]
        assert s.j['extensions']['VRM']['meta']['licenseName'] == 'CC0', name
        n = s.j['nodes']; up = {c: i for i, x in enumerate(n) for c in x.get('children', [])}; s.at = np.zeros((len(n), 3)); s.bone = []
        for i, x in enumerate(n):
            p, k = np.zeros(3), i
            while k is not None: p += n[k].get('translation', [0, 0, 0]); k = up.get(k)
            s.at[i] = p * [-1, 1, -1]
        s.name = [s.short(x['name']) for x in n]; s.up = up
        for i in range(len(n)):
            k = i
            while k is not None and not s.name[k]: k = up.get(k)
            s.bone.append(s.name[k] if k is not None else 'pelvis')

    @staticmethod
    def short(n):
        p = n.split('_')
        if n.startswith(('J_Bip_', 'J_Adj_')) and len(p) == 4 and p[3] in B: return B[p[3]] + ('' if p[2] == 'C' else '_' + p[2].lower())

    def acc(s, i):
        a = s.j['accessors'][i]; v = s.j['bufferViews'][a['bufferView']]; t = {5126: 'f4', 5123: 'u2', 5125: 'u4', 5121: 'u1'}[a['componentType']]; c = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        return np.frombuffer(s.b, t, a['count'] * c, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, c)

    def mesh(s, kind):
        i = next(i for i, m in enumerate(s.j['meshes']) if m['name'].startswith(kind)); m = s.j['meshes'][i]; a = m['primitives'][0]['attributes']
        sk = s.j['skins'][next(n['skin'] for n in s.j['nodes'] if n.get('mesh') == i)]['joints']
        return dict(p=s.acc(a['POSITION']) * [-1, 1, -1], n=s.acc(a['NORMAL']) * [-1, 1, -1], uv=s.acc(a['TEXCOORD_0']), j=np.vectorize(lambda x: BONES.index(s.bone[sk[x]]))(s.acc(a['JOINTS_0'])), w=s.acc(a['WEIGHTS_0']),
                    tri=[(s.j['materials'][p['material']]['name'], s.acc(p['indices']).reshape(-1, 3).astype(int)) for p in m['primitives']], prim=m['primitives'][0])

    def tex(s, part):
        m = next(m for m in s.j['materials'] if part in m['name']); im = s.j['images'][s.j['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]; v = s.j['bufferViews'][im['bufferView']]
        o = v.get('byteOffset', 0); return Image.open(io.BytesIO(s.b[o:o + v['byteLength']])).convert('RGBA')


BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'eye_l', 'eye_r'] + [f'{b}_{s}' for s in 'lr' for b in ['clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball'] + [f'{f}_0{i}' for f in ['thumb', 'index', 'middle', 'ring', 'pinky'] for i in (1, 2, 3)]]
buf, info = bytearray(), {'bones': BONES, 'rest': {}, 'meshes': {}, 'morphs': KEEP}


def put(a, t):
    while len(buf) % 4: buf.append(0)
    o = len(buf); buf.extend(np.ascontiguousarray(a).astype(t).tobytes()); return o


def save(name, m, groups, extra=None):
    """쓰는 점만 남기고 줄여 적는다. groups: [(이름, 세모들)]"""
    used, inv = np.unique(np.concatenate([g[1].ravel() for g in groups]), return_inverse=True); p = m['p'][used]; lo, hi = p.min(0), p.max(0); k = (hi - lo) / 65535; uv = m['uv'][used]
    gs, o = [], 0
    for g, t in groups: gs.append([g, o, t.size]); o += t.size
    info['meshes'][name] = dict(n=len(used), lo=lo.round(6).tolist(), k=k.tolist(), p=put(np.round((p - lo) / k), '<u2'), nor=put(np.round(m['n'][used] * 127), 'i1'), uv=put(np.round(np.clip(uv, 0, 1) * 65535), '<u2'),
                                j=put(m['j'][used], 'u1'), w=put(np.round(m['w'][used] * 255), 'u1'), i=put(inv, '<u2'), count=int(inv.size), groups=gs, **(extra(used) if extra else {}))


def sparse(d, unit=2e-6):
    """움직임이 있는 점만. unit 미터 단위"""
    v = np.where(np.abs(d).max(1) > 2e-5)[0]; return [len(v), put(v, '<u2'), put(np.round(d[v] / unit), '<i2')]


def face(v, alts=()):
    m = v.mesh('Face'); names = m['prim']['extras']['targetNames']; part = {'FaceMouth': 'mouth', 'EyeWhite': 'white', 'Eyeline': 'line', 'Eyelash': 'lash', 'FaceBrow': 'brow', 'EyeIris': 'iris', 'EyeHighlight': 'light', '_Face_00_SKIN': 'skin'}
    g = {}
    for n, t in m['tri']:
        k = next((b for a, b in part.items() if a in n), None)
        if k: g[k] = np.concatenate([g[k], t]) if k in g else t
    base = m['p']

    def more(used):
        morph = {}
        for k in KEEP:
            i = next((i for i, n in enumerate(names) if n.endswith('Fcl_' + k)), None)
            if i is not None: morph[k] = sparse((v.acc(m['prim']['targets'][i]['POSITION']) * [-1, 1, -1])[used])
        out = {'morph': morph, 'alt': []}
        for a in alts:
            q = Vrm(a).mesh('Face')['p']; q = q - q.mean(0) + base.mean(0); out['alt'].append(sparse((q - base)[used]))
        return out
    return m, list(g.items()), more


def img(im, name, size, gray=False, alpha=True, q=82):
    im = im.resize(size, Image.LANCZOS)
    if gray:
        a = im.getchannel('A'); im = im.convert('L').convert('RGB')
        if alpha: im.putalpha(a)
    elif not alpha: im = im.convert('RGB')
    im.save(OUT / f'{name}.webp', quality=q, method=6)


def fig(tag, name, alts=()):
    v = Vrm(name); rest = {b: v.at[v.name.index(b)] for b in BONES}; info['rest'][tag] = [np.round(rest[b], 5).tolist() for b in BONES]
    m, g, more = face(v, alts); save(f'{tag}_face', m, g, more)
    b = v.mesh('Body'); y = rest['spine_02'][1] - .02; skin = np.concatenate([t for n, t in b['tri'] if 'SKIN' in n]); keep = (b['p'][skin][:, :, 1].min(1) > y)
    top = next(t for n, t in b['tri'] if 'Tops' in n); u = b['uv'][top]; collar = (b['p'][top][:, :, 1].min(1) > rest['neck_01'][1] - .2)
    save(f'{tag}_body', b, [('skin', skin[keep]), ('cap', next(t for n, t in b['tri'] if 'HairBack' in n))])
    save(f'{tag}_vest', b, [('cloth', top)])
    for part, k, s in [('FaceMouth', 'mouth', (128, 128)), ('EyeWhite', 'white', (256, 128)), ('Eyeline', 'line', (512, 128)), ('Eyelash', 'lash', (512, 128)), ('FaceBrow', 'brow', (512, 128)), ('EyeIris', 'iris', (512, 256)), ('EyeHighlight', 'light', (256, 128))]:
        img(v.tex(part), f'{tag}_{k}', s, gray=k in ('line', 'lash', 'brow', 'iris', 'light'), alpha=k not in ('mouth', 'white'), q=88)
    img(v.tex('_Face_00_SKIN'), f'{tag}_face', (1024, 1024), alpha=False, q=88); img(Image.new('RGBA', (8, 8), (251, 226, 206, 255)), f'{tag}_body', (8, 8), alpha=False)  # 몸은 단색(맨몸 그림을 넣지 않는다)
    img(v.tex('HairBack'), f'{tag}_cap', (512, 512), gray=True); img(v.tex('Tops_01'), f'{tag}_vest', (1024, 1024), alpha=False)
    if tag == 'm':
        save('pants', b, [('cloth', next(t for n, t in b['tri'] if 'Bottoms' in n))]); save('shoes', b, [('cloth', next(t for n, t in b['tri'] if 'Shoes' in n))]); img(v.tex('Bottoms_01'), 'pants', (512, 512), gray=True, alpha=False); img(v.tex('Shoes_01'), 'shoes', (256, 256), gray=True, alpha=False)


def plain(b, t, neck):
    """후드 티에서 모자와 끈을 떼고, 벌어진 목둘레를 목까지 이어 붙여 둥근 깃 옷으로 만든다"""
    b = dict(b, p=b['p'].copy()); q = b['p'] - neck; d = np.hypot(q[:, 0], q[:, 2]); near = np.isin(np.arange(len(q)), t) & (d < .16) & (q[:, 1] > -.1); lim = np.maximum(-.006, .012 - np.maximum(0, d - .05) * .3)
    b['p'][near, 1] = np.minimum(q[near, 1], lim[near]) + neck[1]  # 모자가 얹혀 솟은 어깨를 낮춘다
    up = {}
    def top(x):
        while up.setdefault(x, x) != x: x = up[x]
        return x
    for a, c, e in t: up[top(a)] = top(e); up[top(c)] = top(e)
    isle = np.array([top(x[0]) for x in t]); h = np.zeros(len(t), bool)
    for k in np.unique(isle):
        q = b['uv'][t[isle == k].ravel()]; u, w = q.mean(0); size = np.ptp(q[:, 0])
        h[isle == k] = .3 < u < .7 and (w < .425 or size < .05)
    cloth = t[~h]; p = b['p'] - neck; key = [tuple(x) for x in np.round(b['p'] * 5000).astype(int)]; seen = {}
    for a in cloth:
        for x, y in ((a[0], a[1]), (a[1], a[2]), (a[2], a[0])): k = frozenset((key[x], key[y])); seen.setdefault(k, []).append((x, y))
    edge = {}
    for e in seen.values():
        if len(e) == 1 and all(np.hypot(*p[x][[0, 2]]) < .15 and p[x][1] > -.08 for x in e[0]):
            for x in e[0]: edge[key[x]] = x
    ang = lambda x: np.arctan2(p[x][0], p[x][2]); loop = sorted(edge.values(), key=ang); L = len(loop); print('목둘레', L); R, n = 5, len(b['p']); add = []
    for r in range(R):
        f = (r + 1) / R
        for x in loop:
            a = ang(x); q = np.array([np.sin(a) * .05, .012 - .016 * max(0, np.cos(a)), np.cos(a) * .052 - .002]); g = p[x] * (1 - f) + q * f; g[1] += .006 * np.sin(f * np.pi) - .012 * f * (1 - f); add.append(g + neck)
    add = np.array(add); src = np.tile(loop, R); nor = add - (neck - [0, .1, 0]); nor /= np.linalg.norm(nor, axis=1)[:, None]; tri = []; at = lambda r, i: loop[i % L] if r < 0 else n + r * L + i % L
    for r in range(-1, R - 1):
        for i in range(L): tri += [[at(r, i), at(r, i + 1), at(r + 1, i)], [at(r, i + 1), at(r + 1, i + 1), at(r + 1, i)]]
    flat = np.tile([[.5, .62]], (len(add), 1)); o = dict(b, p=np.r_[b['p'], add], n=np.r_[b['n'], nor], uv=np.r_[b['uv'], flat], j=np.r_[b['j'], b['j'][src]], w=np.r_[b['w'], b['w'][src]])
    return o, np.r_[cloth, tri], t[h]


OUT.mkdir(parents=True, exist_ok=True)
fig('f', 'Sendagaya_Shino', ('Victoria_Rubin', 'Vita', 'Vivi', 'Sendagaya_Shibu')); fig('m', 'Sakurada_Fumiriya')
for tag, name in [('hood', 'HairSample_Male'), ('neck', 'HairSample_Female')]:
    v = Vrm(name); info['rest'][tag] = [np.round(v.at[v.name.index(b)], 5).tolist() for b in BONES]; b = v.mesh('Body'); t = next(t for n, t in b['tri'] if 'Tops' in n); u = b['uv'][t].mean(1)
    if tag == 'hood': b, cloth, hood = plain(b, t, v.at[v.name.index('neck_01')]); save(tag, b, [('cloth', cloth), ('hood', hood)])
    else: save(tag, b, [('cloth', t[b['p'][t][:, :, 1].min(1) > .93])])
    im = v.tex('Tops_01')
    if tag == 'hood': w = im.width; im.paste(im.getpixel((w // 2, int(w * .6))), (int(w * .415), int(w * .455), int(w * .585), int(w * .565)))  # 모자 이음선을 지운다
    img(im, tag, (1024, 1024), gray=True, alpha=False)
h = Vrm('Sendagaya_Shino').tex('Hair_00_HAIR_01'); img(h, 'hair', (256, 512), gray=True, alpha=False)
(OUT / 'parts.bin').write_bytes(buf); (OUT / 'parts.json').write_text(json.dumps(info, separators=(',', ':')))
print(len(buf), {k: (v['n'], v['count'] // 3, [g[0] for g in v['groups']]) for k, v in info['meshes'].items()}); print({t: [k for k in KEEP if k not in info['meshes'][t + '_face']['morph']] for t in 'fm'})
