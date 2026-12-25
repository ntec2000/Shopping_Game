"""3D 게임용 모델 묶음 만들기. Kenney 스타터 키트(CC0)의 GLB에서 쓸 것만 골라 한 파일로 합친다.

쓰는 법: python3 -I scripts/games3d/pack.py <Racing 폴더> <City-Builder 폴더> <3D-Platformer 폴더>
  원본: github.com/KenneyNL/Starter-Kit-Racing, Starter-Kit-City-Builder, Starter-Kit-3D-Platformer (코드 MIT, 모델 CC0)
하는 일: 색 그림을 꼭짓점 색으로 굽고(그림 파일 0개), 바닥판을 떼고, 좌표를 16비트로 줄인다.
"""
import json, struct, sys
from pathlib import Path
from PIL import Image

RACING, CITY, PLAT = (Path(p) / 'models' for p in sys.argv[1:4])
OUT = Path(__file__).resolve().parents[2] / 'src/games/3d/models'
FMT = {5121: 'B', 5123: 'H', 5125: 'I', 5126: 'f'}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def load(path):
    d = path.read_bytes(); n = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + n]); return j, d[28 + n:]


def read(j, b, i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; w = WIDTH[a['type']]; f = '<' + FMT[a['componentType']] * w
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride') or struct.calcsize(f)
    return [struct.unpack_from(f, b, off + k * st) for k in range(a['count'])]


def lin(c):
    c /= 255; return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4


def mesh(j, b, node, img):
    """노드 하나의 모양을 (위치, 방향, 색, 삼각형)으로. 색은 그림에서 바로 읽는다."""
    P, N, C, T = [], [], [], []
    for p in j['meshes'][node['mesh']]['primitives']:
        at = p['attributes']; base = len(P); P += read(j, b, at['POSITION']); N += read(j, b, at['NORMAL'])
        t = j['materials'][p['material']]['pbrMetallicRoughness']['baseColorTexture'].get('extensions', {}).get('KHR_texture_transform', {})
        (ox, oy), (sx, sy) = t.get('offset', [0, 0]), t.get('scale', [1, 1])
        for u, v in read(j, b, at['TEXCOORD_0']):
            x, y = (u * sx + ox) % 1, (v * sy + oy) % 1
            C.append(tuple(lin(q) for q in img.getpixel((min(img.width - 1, int(x * img.width)), min(img.height - 1, int(y * img.height))))[:3]))
        I = [q[0] + base for q in read(j, b, p['indices'])]; T += [tuple(I[k:k + 3]) for k in range(0, len(I), 3)]
    return P, N, C, T


def drop_flat(m, top):
    """이어진 덩어리 가운데 높이가 top 이하인 것(바닥판·길)을 뗀다."""
    P, N, C, T = m; root = {}
    def find(a):
        while root.setdefault(a, a) != a: a = root[a]
        return a
    key = [tuple(round(x, 3) for x in p) for p in P]
    for t in T:
        for k in t[1:]: root[find(key[t[0]])] = find(key[k])
    hi = {}
    for k in key: r = find(k); hi[r] = max(hi.get(r, -9), k[1])
    return P, N, C, [t for t in T if hi[find(key[t[0]])] > top]


def compact(m):
    """같은 꼭짓점을 합치고 안 쓰는 것을 버린다."""
    P, N, C, T = m; seen, out, tri = {}, [], []
    for t in T:
        r = []
        for i in t:
            k = (tuple(round(x, 4) for x in P[i]), tuple(round(x, 2) for x in N[i]), tuple(round(x, 3) for x in C[i]))
            if k not in seen: seen[k] = len(out); out.append((P[i], N[i], C[i]))
            r.append(seen[k])
        if len(set(r)) == 3: tri.append(r)
    return out, tri


def pack(name, items):
    buf, views, acc, meshes, nodes = bytearray(), [], [], [], []
    def add(raw, stride=None, target=34962):
        while len(buf) % 4: buf.append(0)
        v = {'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(raw), 'target': target}
        if stride: v['byteStride'] = stride
        buf.extend(raw); views.append(v); return len(views) - 1
    def put(m):
        vs, tri = compact(m); big = max(max(abs(x) for x in p) for p, _, _ in vs); q = lambda x: round(x / big * 32767)
        pos = [tuple(q(x) for x in p) for p, _, _ in vs]
        a = len(acc)
        acc.append({'bufferView': add(b''.join(struct.pack('<3hh', *p, 0) for p in pos), 8), 'componentType': 5122, 'normalized': True, 'count': len(vs), 'type': 'VEC3', 'min': [min(p[i] for p in pos) for i in range(3)], 'max': [max(p[i] for p in pos) for i in range(3)]})
        acc.append({'bufferView': add(b''.join(struct.pack('<3bb', *(round(x * 127) for x in n), 0) for _, n, _ in vs), 4), 'componentType': 5120, 'normalized': True, 'count': len(vs), 'type': 'VEC3'})
        acc.append({'bufferView': add(b''.join(struct.pack('<4H', *(round(x * 65535) for x in c), 65535) for _, _, c in vs), 8), 'componentType': 5123, 'normalized': True, 'count': len(vs), 'type': 'VEC4'})
        acc.append({'bufferView': add(b''.join(struct.pack('<3H', *t) for t in tri), None, 34963), 'componentType': 5123, 'count': len(tri) * 3, 'type': 'SCALAR'})
        meshes.append({'primitives': [{'attributes': {'POSITION': a, 'NORMAL': a + 1, 'COLOR_0': a + 2}, 'indices': a + 3, 'material': 0}]})
        return len(meshes) - 1, big, len(tri)
    top, total = [], 0
    for out, path, flat in items:
        j, b = load(path); img = Image.open(path.parent / 'Textures/colormap.png').convert('RGB'); kids = []
        for nd in j['nodes']:
            if 'mesh' not in nd: continue
            m = mesh(j, b, nd, img)
            if flat is not None: m = drop_flat(m, flat)
            i, big, n = put(m); total += n
            assert 'rotation' not in nd or nd['rotation'] == [0, 0, 0, 1], (path, nd)
            nodes.append({'name': f"{out}.{nd['name']}", 'mesh': i, 'translation': nd.get('translation', [0, 0, 0]), 'scale': [big] * 3}); kids.append(len(nodes) - 1)
        nodes.append({'name': out, 'children': kids}); top.append(len(nodes) - 1)
    while len(buf) % 4: buf.append(0)
    g = {'asset': {'version': '2.0', 'generator': 'kkakkaba pack.py', 'copyright': 'Kenney (kenney.nl), CC0 1.0'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
         'scene': 0, 'scenes': [{'nodes': top}], 'nodes': nodes, 'meshes': meshes, 'materials': [{'name': 'kit', 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': .7}}],
         'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
    js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    (OUT / f'{name}.glb').write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(buf)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(buf), b'BIN\0') + buf)
    print(name, total, '삼각형', 28 + len(js) + len(buf), '바이트')


TREES = ('trees', CITY / 'grass-trees-tall.glb', .1)
pack('racing', [('me', RACING / 'vehicle-truck-yellow.glb', None), ('red', RACING / 'vehicle-truck-red.glb', None), ('green', RACING / 'vehicle-truck-green.glb', None), ('purple', RACING / 'vehicle-truck-purple.glb', None),
                ('arch', RACING / 'track-finish.glb', 1), TREES,
                *[(f'b{i}', CITY / f'building-{n}.glb', None) for i, n in enumerate(('small-a', 'small-b', 'small-c', 'small-d'))]])
pack('golf', [TREES, ('flag', PLAT / 'flag.glb', None), ('house', CITY / 'building-small-d.glb', None)])
