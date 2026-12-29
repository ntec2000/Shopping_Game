"""그림을 같은 틀(720x720, 턱 끝과 얼굴 너비를 맞춤)에 놓고 얼굴, 밑얼굴, 머리, 모자, 옷으로 오려 OUT에 넣는다.
쓰기: python scripts/avatar-photo/cut.py selfie_multiclass_256x256.tflite WORK public/avatar-mix [시작 번호]
      시작 번호를 적으면 그 번호부터의 얼굴만 더하고 옛 그림은 건드리지 않는다(w1과 m1은 목의 본보기라 WORK에 있어야 한다)
오려 내는 모델: https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite (Apache-2.0, 앱에는 넣지 않는다)"""

import json, os, sys
import cv2
import numpy as np
from PIL import Image
from ai_edge_litert.interpreter import Interpreter
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve

SEG, WORK, OUT = sys.argv[1:4]
FROM = int(sys.argv[4]) if len(sys.argv) > 4 else 0
LM = json.load(open(f'{WORK}/marks.json'))
S = 720
HALF = 138
CHIN = 480
TONE = np.array([238, 206, 190.0])
it = Interpreter(SEG)
it.allocate_tensors()
I = it.get_input_details()[0]['index']
O = it.get_output_details()[0]['index']
rd = lambda p: cv2.cvtColor(cv2.imread(p), cv2.COLOR_BGR2RGB)


def soft(im, p, r=8, e=1e-4):
    g = im.astype(np.float32) / 255
    g = g @ np.array([0.3, 0.59, 0.11], np.float32)
    b = lambda a: cv2.boxFilter(a, -1, (2 * r + 1,) * 2)
    m = b(g)
    q = b(p)
    a = (b(g * p) - m * q) / (b(g * g) - m * m + e)
    return np.clip(b(a) * g + b(q - a * m), 0, 1)


def seg(im):
    it.set_tensor(I, (cv2.resize(im, (256, 256), interpolation=cv2.INTER_AREA).astype(np.float32) / 255)[None])
    it.invoke()
    p = it.get_tensor(O)[0]
    p = np.exp(p - p.max(-1, keepdims=True))
    p /= p.sum(-1, keepdims=True)
    return cv2.resize(p, im.shape[1::-1], interpolation=cv2.INTER_CUBIC).clip(0, 1)


def frame(lm):
    a, b, c = [np.array(lm[i]) for i in (234, 454, 152)]
    s = 2 * HALF / np.hypot(*(b - a))
    m = (a + b) / 2
    return np.array([[s, 0, S / 2 - m[0] * s], [0, s, CHIN - c[1] * s]], np.float32)


warp = lambda x, M: cv2.warpAffine(x, M, (S, S), flags=cv2.INTER_AREA if M[0, 0] < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def gain(im, lm):
    q = np.array([lm[i] for i in (50, 280, 205, 425, 151)]).astype(int)
    m = np.median(np.concatenate([im[y - 6 : y + 7, x - 6 : x + 7].reshape(-1, 3) for x, y in q]), 0)
    return TONE / m


lit = lambda im, g: np.clip(im.astype(np.float32) * g, 0, 255)


def save(p, rgb, a):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    rgba = np.dstack([np.clip(rgb, 0, 255), np.clip(a, 0, 1) * 255]).astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(p, quality=84, method=6, alpha_quality=90)


def blank(im, l, ids, hair):
    """눈·눈썹·코·입을 지우고 둘레의 살빛으로 메운 밑얼굴(라플라스 방정식을 반 크기에서 푼다)"""
    m = np.zeros((S, S), np.uint8)
    for q, r in ids:
        cv2.fillConvexPoly(m, cv2.convexHull(l[q].astype(np.int32)), 1)
    out = np.zeros_like(m)
    for q, (rx, ry) in ids:
        t = np.zeros_like(m)
        cv2.fillConvexPoly(t, cv2.convexHull(l[q].astype(np.int32)), 1)
        out |= cv2.dilate(t, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * rx + 1, 2 * ry + 1)))
    out = cv2.morphologyEx(out, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (71, 71)))
    a = im.astype(np.float32)
    hr = cv2.dilate((hair > 0.25).astype(np.uint8), np.ones((9, 9)))
    keep = out
    out = out & (1 - hr)
    w = (1 - (keep | hr)).astype(np.float32)
    sm = cv2.GaussianBlur(a * w[..., None], (0, 0), 5) / np.maximum(cv2.GaussianBlur(w, (0, 0), 5), 1e-3)[..., None]  # 가장자리의 잔무늬가 안으로 번지지 않게
    h = S // 2
    o = cv2.resize(out, (h, h), interpolation=cv2.INTER_NEAREST) > 0
    s2 = cv2.resize(sm, (h, h), interpolation=cv2.INTER_AREA)
    H = cv2.resize(hr, (h, h), interpolation=cv2.INTER_NEAREST) > 0
    ix = -np.ones((h, h), int)
    ys, xs = np.nonzero(o)
    n = len(ys)
    ix[ys, xs] = np.arange(n)
    R = [np.arange(n)]
    C = [np.arange(n)]
    V = []
    D = np.full(n, 1e-4)
    B = np.zeros((n, 3))
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        k = ix[ys + dy, xs + dx]
        i = k >= 0
        free = H[ys + dy, xs + dx]
        D += ~free
        e = ~i & ~free
        R.append(np.nonzero(i)[0])
        C.append(k[i])
        V.append(np.full(i.sum(), -1.0))
        B[e] += s2[(ys + dy)[e], (xs + dx)[e]]
    A = coo_matrix((np.concatenate([D] + V), (np.concatenate(R), np.concatenate(C))), (n, n)).tocsc()
    s2[ys, xs] = np.stack([spsolve(A, B[:, c]) for c in range(3)], 1)
    f = cv2.resize(s2, (S, S), interpolation=cv2.INTER_CUBIC)
    g = cv2.GaussianBlur(cv2.erode(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))).astype(np.float32), (0, 0), 7)[..., None]
    g = np.clip(g * 1.35 - 0.05, 0, 1)
    grain = cv2.GaussianBlur(np.random.default_rng(3).normal(0, 1, (S, S)).astype(np.float32), (0, 0), 0.9)[..., None] * 4.5
    f = np.where(cv2.resize(out, (S, S))[..., None] > 0, f, a)
    g = g * np.clip(1 - 1.3 * cv2.GaussianBlur(cv2.dilate(hr, np.ones((7, 7))).astype(np.float32), (0, 0), 4)[..., None], 0, 1)
    return a * (1 - g) + (f + grain) * g


EL = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7]
ER = [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249]
LP = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146]
BL = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46]
BR = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]
NO = [168, 193, 122, 196, 236, 198, 209, 49, 48, 64, 98, 97, 2, 326, 327, 294, 278, 279, 429, 420, 456, 419, 351, 417]


def box(l, ids, c=None):
    q = l[ids]
    a, b = q.min(0), q.max(0)
    return [round(float(v), 1) for v in (*((a + b) / 2), *((b - a) / 2))]


def tolm(k, M):
    return np.array(LM[k], np.float32) @ M[:, :2].T + M[:, 2]


UR = [33, 246, 161, 160, 159, 158, 157, 173, 133]
UL = [263, 466, 388, 387, 386, 385, 384, 398, 362]
DR = [33, 7, 163, 144, 145, 153, 154, 155, 133]
DL = [263, 249, 390, 373, 374, 380, 381, 382, 362]
OVAL = [
    10,
    338,
    297,
    332,
    284,
    251,
    389,
    356,
    454,
    323,
    361,
    288,
    397,
    365,
    379,
    378,
    400,
    377,
    152,
    148,
    176,
    149,
    150,
    136,
    172,
    58,
    132,
    93,
    234,
    127,
    162,
    21,
    54,
    103,
    67,
    109,
]


def under(rgb, a, jaw):
    """턱에 가린 목을 세로로 이어 그린 목 그림"""
    edge = np.where(jaw.any(0), S - 1 - jaw[::-1].argmax(0), 0) + 7
    x = np.arange(S)
    row = np.maximum(np.arange(S)[:, None], np.where(np.abs(x - S / 2) < HALF, np.minimum(edge, CHIN + 8), 0)[None])
    c, m = rgb[row, x], a[row, x]
    wide = np.nonzero(a[CHIN + 8] > 0.5)[0]
    m = m * ((x >= wide[0] - 1) & (x <= wide[-1] + 1) | (np.arange(S)[:, None] > CHIN + 8))
    return cv2.GaussianBlur(c, (0, 0), 1), cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1)


F = {'w': [], 'm': []}
REF = {}
bgcol = lambda im: np.median(np.concatenate([im[6:60, 6:60].reshape(-1, 3), im[6:60, -60:-6].reshape(-1, 3)]), 0)
dl = lambda m, r: cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1,) * 2))
er = lambda m, r: cv2.erode(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1,) * 2))
L = lambda a: a.astype(np.float32) @ np.array([0.3, 0.59, 0.11], np.float32)
for g in 'wm':
    for i in range(1, 200):
        k = f'{g}{i}'
        if k not in LM:
            continue
        im = rd(f'{WORK}/{k}.png')
        M = frame(LM[k])
        gn = gain(im, LM[k])
        a = warp(im, M)
        l = tolm(k, M)
        p = seg(a)
        person = soft(a, (p[..., 1] + p[..., 2] + p[..., 3] + p[..., 5]).astype(np.float32), 6)
        person = np.clip((person - 0.25) / 0.55, 0, 1)
        yy = np.arange(S)[:, None]
        person = person * (1 - np.clip(soft(a, p[..., 1].astype(np.float32), 4) * 3 - 0.7, 0, 1) * np.clip((yy - (CHIN - 66)) / 14, 0, 1))  # 목 옆에 삐져나온 묶은 머리
        # 옷은 옷 그림이 덮으므로 목 아래는 지운다
        y = np.arange(S)[:, None]
        person = person * np.clip((CHIN + 150 - y) / 40, 0, 1)
        bg = bgcol(a)
        al = np.clip(person, 0.02, 1)[..., None]
        col = (a - (1 - al) * bg) / al
        rgb = np.where(person[..., None] > 0.05, col, a)
        G = lit(rgb, gn)
        if i >= FROM > 0:
            # 짙은 피부는 밝힌 만큼 그늘도 진해지므로 결을 부드럽게 줄이고, 머리에는 피부의 밝힘을 쓰지 않는다
            up = float(np.clip(gn.mean() - 1.1, 0, 1.6))
            soft_ = 1 / (1 + 0.42 * up)
            hr = np.clip(soft(a, p[..., 1].astype(np.float32), 4) * 1.6 - 0.3, 0, 1)[..., None]
            lum = np.maximum(L(G), 2)[..., None]
            ref = float(L(TONE))
            G = G * np.clip((lum / ref) ** (soft_ - 1), 0.5, 2.6)
            G = np.clip(G * (1 - hr) + rgb * hr, 0, 255).astype(np.float32)
            # 바탕의 잿빛이 섞인 가장자리는 바로 안쪽의 색으로 바꾼다
            core = er((person > 0.97).astype(np.uint8), 3).astype(np.float32)
            near = cv2.GaussianBlur(G * core[..., None], (0, 0), 4) / np.maximum(cv2.GaussianBlur(core, (0, 0), 4), 1e-3)[..., None]
            rim = cv2.GaussianBlur(1 - core, (0, 0), 1)[..., None] * (cv2.GaussianBlur(core, (0, 0), 4) > 0.01)[..., None]
            G = G * (1 - rim) + near * rim
        sk = np.clip((p[..., 3] + p[..., 2]) * 1.5 - 0.3, 0, 1).astype(np.float32)
        hole = np.zeros((S, S), np.uint8)
        for q in (EL, ER, LP):
            cv2.fillConvexPoly(hole, cv2.convexHull(l[q].astype(np.int32)), 1)
        sk = cv2.GaussianBlur(sk * (1 - dl(hole, 3)), (0, 0), 3)[..., None]
        lg = L(G)
        hot = np.clip((lg - 204) / 34, 0, 1)[..., None]
        Lc = np.where(lg > 208, 208 + (lg - 208) * 0.75, lg)[..., None]
        W2 = G * (1 - hot) + TONE / (TONE @ np.array([0.3, 0.59, 0.11])) * Lc * hot
        G = G * (1 - sk) + W2 * sk  # 번들거리는 곳도 살빛을 띠게 해야 피부색을 바꿀 때 얼룩지지 않는다
        # 그을린 얼굴을 기준 피부색으로 밝히면 그늘과 입술에 보랏빛이 돌아, 더 밝힌 만큼 파란 기를 누른다
        if i >= FROM > 0:
            # 짙은 피부에 맞춰 밝히면 눈 흰자가 청록이 되므로 눈 안쪽은 거의 무채색으로 되돌린다
            eye = np.zeros((S, S), np.uint8)
            for q in (EL, ER):
                cv2.fillConvexPoly(eye, cv2.convexHull(l[q].astype(np.int32)), 1)
            eye = cv2.GaussianBlur(eye.astype(np.float32), (0, 0), 1.5)[..., None] * min(1, up * 2.5)
            G = G * (1 - eye) + np.clip(L(G)[..., None] * [0.96, 1.0, 1.05] * 1.08, 0, 255) * eye
            # 아주 짙은 얼굴의 입술은 잿빛이 되므로 붉은 기를 돌려준다
            lip = np.zeros((S, S), np.uint8)
            cv2.fillConvexPoly(lip, cv2.convexHull(l[LP].astype(np.int32)), 1)
            lip = cv2.GaussianBlur(lip.astype(np.float32), (0, 0), 3)[..., None] * min(1, up * 1.6) * 0.85
            G = G * (1 - lip) + np.clip(L(G)[..., None] * [1.2, 0.92, 0.84], 0, 255) * lip
            tan = np.clip((gn[2] / gn[0] - 1.08) / 0.25, 0, 1) * 0.85
            top = G[..., 1] * 0.93
            G[..., 2] -= np.maximum(G[..., 2] - top, 0) * tan * np.clip((lg - 50) / 50, 0, 1)
        # 볼만 붉은 사람은 볼에 맞추면 나머지가 누렇거나 잿빛이 되므로, 넓은 살빛의 색만 기준 쪽으로 당긴다(밝기는 그대로)
        if i >= FROM > 0:
            z = sk + 1e-3
            wide = cv2.GaussianBlur(G * z, (0, 0), 14) / cv2.GaussianBlur(z, (0, 0), 14)[..., None]
            k2 = (TONE / L(TONE)) / np.maximum(wide / np.maximum(L(wide), 1)[..., None], 0.05)
            G = G * (1 + (np.clip(k2, 0.8, 1.25) - 1) * 0.7 * sk)
        # 남자 코밑의 거뭇한 수염 자국: 결은 두고 넓은 그늘만 볼 살빛 쪽으로 올린다
        if g == 'm' and i >= FROM > 0:
            lip = np.zeros((S, S), np.uint8)
            cv2.fillConvexPoly(lip, cv2.convexHull(l[[98, 2, 327, 410, 291, 0, 61, 186]].astype(np.int32)), 1)
            lips = np.zeros((S, S), np.uint8)
            cv2.fillConvexPoly(lips, cv2.convexHull(l[LP].astype(np.int32)), 1)
            nose = np.clip((y - l[2][1] - 2) / 6, 0, 1)
            z = (dl(lip, 4) * (1 - dl(lips, 1))).astype(np.float32)
            wide = cv2.GaussianBlur(G * z[..., None], (0, 0), 3.5) / np.maximum(cv2.GaussianBlur(z, (0, 0), 3.5), 0.02)[..., None]
            cheek = np.median(G[int(l[2][1]) - 12:int(l[2][1]) + 12, np.r_[int(l[205][0]) - 12:int(l[205][0]) + 12, int(l[425][0]) - 12:int(l[425][0]) + 12]].reshape(-1, 3), 0)
            k2 = np.clip(cheek * 0.97 / np.maximum(wide, 1), 1, 1.35)
            G = G * (1 + (k2 - 1) * 0.95 * (cv2.GaussianBlur(z, (0, 0), 2.5) * nose)[..., None])
        # 귀 아래부터는 얼굴 안쪽만 이 사람이고, 목은 모두 첫 얼굴의 것을 쓴다(목 너비가 달라 옷과 어긋나지 않게)
        jaw = np.zeros((S, S), np.uint8)
        cv2.fillPoly(jaw, [l[OVAL].astype(np.int32)], 1)
        if i == 1:
            NECK = under(G, person * np.clip(soft(a, (p[..., 2] + p[..., 3]).astype(np.float32), 5) * 2.4 - 0.8, 0, 1), jaw)
        lobe = (l[132][1] + l[361][1]) / 2 + 8
        # 턱 밑의 반사광이 잿빛 줄로 남아, 새 얼굴은 턱선을 조금 안쪽에서 부드럽게 자른다
        head = np.maximum(cv2.GaussianBlur(er(jaw, 5 if i >= FROM > 0 else 1).astype(np.float32), (0, 0), 2.6 if i >= FROM > 0 else 1.6), np.clip((lobe - y) / 14, 0, 1)) * person
        nk = NECK[1] * (1 - head) * np.clip((y - lobe + 14) / 14, 0, 1)
        person = head + nk
        G = (G * head[..., None] + NECK[0] * nk[..., None]) / np.maximum(person, 1e-3)[..., None]
        if i >= FROM:
            save(f'{OUT}/{k}.webp', G, person)
            save(f'{OUT}/{k}b.webp', blank(G, l, [(BL, (20, 20)), (BR, (20, 20)), (EL, (27, 24)), (ER, (27, 24)), (NO, (24, 16)), (LP, (32, 24))], p[..., 1]), person)
        f = dict(
            n=i,
            mid=round(float((l[234][0] + l[454][0]) / 2), 1),
            chin=CHIN,
            half=HALF,
            top=round(float(l[10][1]), 1),
            brow=round(float((l[105][1] + l[334][1]) / 2), 1),
            eyeR=box(l, EL),
            eyeL=box(l, ER),
            browR=box(l, BL),
            browL=box(l, BR),
            nose=box(l, NO),
            mouth=box(l, LP),
            **{n: [round(float(v), 1) for v in l[ids].ravel()] for n, ids in (('upR', UR), ('upL', UL), ('lowR', DR), ('lowL', DL))},
        )
        if i >= FROM:
            F[g].append(f)
        if i == 1:
            REF[g] = dict(im=im, M=M, gn=gn, a=a, l=l, f=f, bg=bg)
json.dump(dict(F=F, HAIR_AT={g: dict(top=REF[g]['f']['top'], brow=REF[g]['f']['brow']) for g in REF}), open(f'{WORK}/faces.json', 'w'))
if FROM:
    sys.exit()
ap = lambda n: n in LM


def layer(n, g):
    r = REF[g]
    im = rd(f'{WORK}/{n}.png')
    return warp(im, frame(LM[n])), r


def solid(a, p):
    """모자처럼 단단한 것: 매끈한 배경을 2차 면으로 맞춰 빼고 남은 가장 큰 덩어리"""
    y, x = np.mgrid[:S, :S] / S - 0.5
    A = np.stack([np.ones_like(x), x, y, x * x, y * y, x * y], -1)
    w = (er((p[..., 0] > 0.9).astype(np.uint8), 12) > 0) & (y < 0.1)
    f = a.astype(np.float32)
    for _ in range(3):
        bg = A @ np.linalg.lstsq(A[w], f[w], rcond=None)[0]
        d = np.abs(f - bg).max(-1)
        w &= d < 9
    k = np.clip((cv2.GaussianBlur(d.astype(np.float32), (0, 0), 0.8) - 9) / 12, 0, 1)
    n, c, st, _ = cv2.connectedComponentsWithStats(cv2.morphologyEx((k > 0.4).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)))
    big = (c == 1 + st[1:, 4].argmax()).astype(np.uint8)
    full = np.zeros_like(big)
    cv2.drawContours(full, cv2.findContours(big, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], -1, 1, -1)
    # 배경과 색이 비슷해 이가 빠진 가장자리를 메운다
    pad = cv2.copyMakeBorder(full, 60, 60, 60, 60, cv2.BORDER_CONSTANT)
    full = er(dl(pad, 40), 40)[60:-60, 60:-60]
    full = (cv2.GaussianBlur(full.astype(np.float32), (0, 0), 3) > 0.5).astype(np.uint8)
    return np.maximum(k * dl(big, 2), er(full, 1)).astype(np.float32), bg


for g in REF:
    for kind, cnt in (('h', 14), ('t', 4)):
        for i in range(1, cnt + 1):
            if not ap(f'{g}{kind}{i}'):
                continue
            a, r = layer(f'{g}{kind}{i}', g)
            p = seg(a)
            h = (p[..., 1] + (p[..., 5] + p[..., 4] * (np.arange(S)[:, None] < r['f']['brow']) if kind == 't' else 0)).astype(np.float32)
            y, x = np.mgrid[:S, :S]
            core = er((h > 0.6).astype(np.uint8), 4)
            near = dl((h > 0.35).astype(np.uint8), 9)
            under = cv2.GaussianBlur(r['a'], (0, 0), 2).astype(np.float32)
            skin = p[..., 3] + p[..., 2]
            # 머리 아닌 곳의 밝기: 둘레에서 가장 밝은 값
            lo = cv2.erode(L(a), np.ones((9, 9)))
            hi = cv2.dilate(L(a), np.ones((25, 25)))
            al = np.clip((hi * 0.93 - L(a)) / np.maximum(hi * 0.93 - np.minimum(lo, 60), 25), 0, 1)
            s = np.clip((soft(a, h, 5) - 0.15) / 0.6, 0, 1)
            m = np.where(core > 0, 1, np.where(near > 0, np.minimum(1, np.maximum(s * (0.35 if kind == 'h' else 1), al * np.clip(s * 3 + 0.25, 0, 1))), 0)).astype(np.float32)
            if kind == 't':
                fg, bg = solid(a, p)
                up = np.clip((r['f']['brow'] + 60 - y) / 30, 0, 1)  # 눈썹 위쪽은 모자, 아래는 머리카락
                face = np.clip(soft(a, skin.astype(np.float32), 3) * 2 - 0.5, 0, 1)
                ear = dl((face > 0.3).astype(np.uint8), 5) * (y > r['f']['brow'] - 14) * (np.abs(x - r['f']['mid']) > HALF - 4)
                hat = fg * (1 - face) * (1 - cv2.GaussianBlur(ear.astype(np.float32), (0, 0), 1))
                m = m * (1 - up) + hat * up
            m = cv2.GaussianBlur(m, (0, 0), 0.6)
            q = np.clip(m, 0.15, 1)[..., None]
            B = cv2.dilate(a, np.ones((15, 15))).astype(np.float32) if kind == 'h' else np.where((y < r['f']['brow'] + 45)[..., None], bg, cv2.dilate(a, np.ones((15, 15))))
            col = np.where(m[..., None] > 0.97, a, np.clip((a - (1 - q) * B) / q, 0, 255))
            if kind == 't':  # 모자 아래로 내려온 검은 머리 가장자리에 남은 밝은 배경
                low = np.clip((y - r['f']['brow'] - 70) / 30, 0, 1)
                m = m * (1 - low * np.clip((L(col) - 90) / 60, 0, 1)).astype(np.float32)
            # 그림 위 끝에서 잘린 머리는 납작해 보이므로 둥글게 깎는다
            row = np.nonzero((m > 0.5).any(1))[0][0]
            on = np.nonzero(m[row + 2] > 0.5)[0]
            wide = np.nonzero(m[row + 22] > 0.5)[0]
            if on.size and on[-1] - on[0] > 60:
                c, w = (wide[0] + wide[-1]) / 2, (wide[-1] - wide[0]) / 2 + 2
                m = m * np.clip((y - row - 20 * np.minimum(1, ((x - c) / w) ** 2) + 0.5) / 1.5, 0, 1).astype(np.float32)
            save(f'{OUT}/{g}{kind}{i}.webp', col, m)
    for i in range(0, 9):
        if i and not ap(f'{g}c{i}'):
            continue
        a, r = layer(f'{g}c{i}', g) if i else (REF[g]['a'], REF[g])
        p = seg(a)
        c = p[..., 4].astype(np.float32)
        s = np.clip((soft(a, (p[..., 4] + p[..., 2] + p[..., 5]).astype(np.float32), 5) - 0.25) / 0.5, 0, 1)
        cl = np.clip((soft(a, c, 4) - 0.3) / 0.4, 0, 1)
        y = np.arange(S, dtype=np.float32)[:, None]
        fade = np.clip((y - (CHIN + 22)) / 46, 0, 1)
        bgc = bgcol(a)
        key = np.clip((cv2.GaussianBlur(np.abs(a.astype(np.float32) - bgc).max(-1), (0, 0), 0.8) - 30) / 20, 0, 1)
        nc, cc = cv2.connectedComponents(cv2.morphologyEx((key > 0.3).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5))))
        ok = np.zeros(nc, bool)
        ok[np.unique(cc[(cl > 0.5) & (y > CHIN + 60)])] = 1
        ok[0] = 0
        key *= cv2.GaussianBlur(dl(ok[cc].astype(np.uint8), 2).astype(np.float32), (0, 0), 1)
        s = np.maximum(np.clip((soft(a, 1 - p[..., 0], 5) - 0.25) / 0.5, 0, 1), key)
        al = np.maximum(
            np.maximum(cl, key * (1 - np.clip(soft(a, (p[..., 1] * (y < CHIN + 4) + p[..., 2] + p[..., 3]).astype(np.float32), 4) * 3 - 1, 0, 1)))
            * np.where(y > CHIN - 24, 1, np.clip((y - (CHIN - 84)) / 14, 0, 1) * (cl > 0.05)),
            s * fade,
        )
        # 깃 바로 안쪽의 목 살을 조금 붙여 목이 가는 얼굴에서도 틈이 보이지 않게
        inner = (
            cv2.GaussianBlur(dl((cl > 0.5).astype(np.uint8), 10).astype(np.float32), (0, 0), 3)
            * np.clip(soft(a, p[..., 2].astype(np.float32), 3) * 2 - 0.4, 0, 1)
            * np.clip((y - (CHIN - 84)) / 14, 0, 1)
        )
        al = np.maximum(al, inner)
        s = np.maximum(s, inner)
        sk = np.clip(1 - cl, 0, 1)[..., None]
        q = a[(p[..., 2] > 0.8) & (y > CHIN + 30) & (y < CHIN + 90)]
        gg = r['gn']
        col = a * (sk * gg + (1 - sk))
        w2 = col.copy()
        w2[..., 2] = np.minimum(col[..., 2], col[..., 0] - 44)
        w2[..., 1] = np.minimum(col[..., 1], col[..., 0] - 26)
        sn = np.clip(soft(a, p[..., 2].astype(np.float32), 4) * 1.6 - 0.3, 0, 1)[..., None]
        col = col * (1 - sn) + w2 * sn
        ad = np.clip(np.maximum(s, cl), 0.2, 1)[..., None]
        col = np.where(np.maximum(s, cl)[..., None] > 0.97, col, np.clip((col - (1 - ad) * bgc) / ad, 0, 255))
        save(f'{OUT}/{g}c{i}.webp', col, al)
