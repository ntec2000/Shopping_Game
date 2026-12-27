"""3D 카툰 그림을 실사와 같은 틀(720x720, 턱 끝 480, 얼굴 너비의 반 138)에 놓고 얼굴, 밑얼굴, 머리, 모자, 옷으로 오려 OUT에 넣는다.
쓰기: node scripts/avatar-photo/marks.mjs WORK
      python scripts/avatar-toon/cut.py selfie_multiclass_256x256.tflite birefnet_lite.onnx WORK public/avatar-toon
카툰은 색이 또렷해서 배경만 모델로 떼고(BiRefNet lite, MIT) 머리와 살은 색으로 가른다. 두 모델 모두 앱에는 넣지 않는다."""

import json, os, sys
import cv2
import numpy as np
import onnxruntime
from PIL import Image
from ai_edge_litert.interpreter import Interpreter
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve

SEG, MATTE, WORK, OUT = sys.argv[1:5]
LM = json.load(open(f'{WORK}/marks.json'))
S, HALF, CHIN = 720, 138, 480
TONE = np.array([238, 206, 190.0])
GRAY = np.array([0.3, 0.59, 0.11], np.float32)
it = Interpreter(SEG)
it.allocate_tensors()
I, O = it.get_input_details()[0]['index'], it.get_output_details()[0]['index']
opt = onnxruntime.SessionOptions()
opt.intra_op_num_threads = 4
net = onnxruntime.InferenceSession(MATTE, opt, providers=['CPUExecutionProvider'])
Y, X = np.mgrid[:S, :S].astype(np.float32)
L = lambda a: a.astype(np.float32) @ GRAY
ell = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1,) * 2)
dl = lambda m, r: cv2.dilate(m.astype(np.uint8), ell(r))
er = lambda m, r: cv2.erode(m.astype(np.uint8), ell(r))
blur = lambda a, s: cv2.GaussianBlur(a.astype(np.float32), (0, 0), s)
ramp = lambda a, lo, hi: np.clip((a - lo) / (hi - lo), 0, 1)

OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
EL = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7]
ER = [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249]
LP = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146]
BL = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46]
BR = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]
NO = [168, 193, 122, 196, 236, 198, 209, 49, 48, 64, 98, 97, 2, 326, 327, 294, 278, 279, 429, 420, 456, 419, 351, 417]
LIDS = {'upR': [33, 246, 161, 160, 159, 158, 157, 173, 133], 'upL': [263, 466, 388, 387, 386, 385, 384, 398, 362], 'lowR': [33, 7, 163, 144, 145, 153, 154, 155, 133], 'lowL': [263, 249, 390, 373, 374, 380, 381, 382, 362]}

EARS = {'wh13'}  # 귀가 머리 가장자리에 걸려, 다른 얼굴에 씌우면 바탕이 비치는 머리


def seg(im):
    it.set_tensor(I, (cv2.resize(im, (256, 256), interpolation=cv2.INTER_AREA).astype(np.float32) / 255)[None])
    it.invoke()
    p = it.get_tensor(O)[0]
    p = np.exp(p - p.max(-1, keepdims=True))
    return cv2.resize(p / p.sum(-1, keepdims=True), (S, S), interpolation=cv2.INTER_CUBIC).clip(0, 1)


def matte(im, n):
    """배경 떼기는 느려서 WORK/matte에 남겨 두고 다시 쓴다"""
    was = f'{WORK}/matte/{n}.png'
    if os.path.exists(was) and os.path.getmtime(was) > os.path.getmtime(f'{WORK}/{n}.png'):
        return cv2.imread(was, 0).astype(np.float32) / 255
    x = (cv2.resize(im, (1024, 1024), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255 - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    y = net.run(None, {net.get_inputs()[0].name: x.transpose(2, 0, 1)[None].astype(np.float32)})[-1][0, 0]
    y = cv2.resize(1 / (1 + np.exp(-y)) if y.min() < -0.01 or y.max() > 1.01 else y, im.shape[1::-1], interpolation=cv2.INTER_AREA).clip(0, 1)
    os.makedirs(f'{WORK}/matte', exist_ok=True)
    cv2.imwrite(was, np.round(y * 255))
    return y


def frame(lm):
    a, b, c = [np.array(lm[i]) for i in (234, 454, 152)]
    s = 2 * HALF / np.hypot(*(b - a))
    m = (a + b) / 2
    return np.array([[s, 0, S / 2 - m[0] * s], [0, s, CHIN - c[1] * s]], np.float32)


def poly(q):
    m = np.zeros((S, S), np.uint8)
    cv2.fillConvexPoly(m, cv2.convexHull(q.astype(np.int32)), 1)
    return m


def load(n, lm=None):
    """틀에 맞춘 그림, 사람 가림막, 배경색을 뺀 색, 부위 자리"""
    im = cv2.cvtColor(cv2.imread(f'{WORK}/{n}.png'), cv2.COLOR_BGR2RGB)
    lm = lm or LM[n]
    M = frame(lm)
    way = dict(flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    a = cv2.warpAffine(im, M, (S, S), **way)
    fg = ramp(cv2.warpAffine(matte(im, n), M, (S, S), **way), 0.08, 0.94)
    fg = np.maximum(fg, ramp(120 - L(a), 0, 40)) * cv2.warpAffine(np.ones(im.shape[:2], np.float32), M, (S, S))  # 배경은 밝은 회색뿐이라 어두우면 사람이다
    out = (fg < 0.02).astype(np.float32)
    bg = blur(a * out[..., None], 25) / np.maximum(blur(out, 25), 1e-3)[..., None]
    q = np.clip(fg, 0.15, 1)[..., None]
    col = np.where(fg[..., None] > 0.97, a, np.clip((a - (1 - q) * bg) / q, 0, 255)).astype(np.float32)
    return a, fg.astype(np.float32), col, np.array(lm, np.float32) @ M[:, :2].T + M[:, 2]


def warm(c):
    """살처럼 붉은 정도"""
    return ramp(c[..., 0] - c[..., 2], 24, 44)


def dark(c):
    """검은 머리인 정도. 검은 머리의 빛나는 곳도 회색이라 살과 갈린다"""
    l = L(c)
    return ramp(128 - l, 0, 36) * np.maximum(1 - warm(c), ramp(62 - l, 0, 22)) * (1 - ramp((c[..., 0] - c[..., 2]) / (c[..., 0] + 14), 0.24, 0.4) * ramp(c[..., 0] - c[..., 2], 24, 38))  # 귀와 목의 붉은 그늘은 뺀다


def gain(a, l):
    q = l[[50, 280, 205, 425, 151]].astype(int)
    return TONE / np.median(np.concatenate([a[y - 6 : y + 7, x - 6 : x + 7].reshape(-1, 3) for x, y in q]), 0)


def save(n, rgb, a):
    os.makedirs(OUT, exist_ok=True)
    Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.clip(a, 0, 1) * 255]).astype(np.uint8), 'RGBA').save(f'{OUT}/{n}.webp', quality=86, method=6, alpha_quality=92)


def blank(im, l, hair):
    """눈·눈썹·코·입을 지우고 둘레의 살빛으로 메운 밑얼굴(라플라스 방정식을 반 크기에서 푼다)"""
    keep = np.zeros((S, S), np.uint8)
    for q, rx, ry in ((BL, 20, 20), (BR, 20, 20), (EL, 27, 24), (ER, 27, 24), (NO, 24, 16), (LP, 32, 24)):
        keep |= cv2.dilate(poly(l[q]), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * rx + 1, 2 * ry + 1)))
    keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, ell(35))
    hr = dl(hair > 0.2, 5)
    out = keep & (1 - hr)
    w = (1 - (keep | hr)).astype(np.float32)
    sm = blur(im * w[..., None], 5) / np.maximum(blur(w, 5), 1e-3)[..., None]
    h = S // 2
    o = cv2.resize(out, (h, h), interpolation=cv2.INTER_NEAREST) > 0
    H = cv2.resize(hr, (h, h), interpolation=cv2.INTER_NEAREST) > 0
    s2 = cv2.resize(sm, (h, h), interpolation=cv2.INTER_AREA)
    ix = -np.ones((h, h), int)
    ys, xs = np.nonzero(o)
    n = len(ys)
    ix[ys, xs] = np.arange(n)
    R, C, V, D, B = [np.arange(n)], [np.arange(n)], [], np.full(n, 1e-4), np.zeros((n, 3))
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
    f = np.where(out[..., None] > 0, cv2.resize(s2, (S, S), interpolation=cv2.INTER_CUBIC), im)
    g = np.clip(blur(er(keep, 6), 7) * 1.35 - 0.05, 0, 1) * np.clip(1 - 1.3 * blur(dl(hr, 3), 3), 0, 1)
    a = im * (1 - g[..., None]) + f * g[..., None]
    # 웃을 때 생기는 볼 주름처럼 가늘고 어두운 자국만 둘레의 밝기로 메운다(넓은 음영은 그대로 둔다)
    cheek = np.zeros((S, S), np.uint8)
    cv2.fillPoly(cheek, [l[OVAL].astype(np.int32)], 1)
    cheek = blur(er(cheek, 20) & (Y > l[NO][:, 1].mean()) & (Y < l[LP][:, 1].max() + 30), 6)[..., None]
    return a * (1 - cheek) + blur(cv2.morphologyEx(a.astype(np.float32), cv2.MORPH_CLOSE, ell(16)), 5) * cheek


def under(rgb, a, jaw):
    """턱에 가린 목을 세로로 이어 그린 목 그림"""
    edge = np.where(jaw.any(0), S - 1 - jaw[::-1].argmax(0), 0) + 7
    x = np.arange(S)
    row = np.maximum(x[:, None], np.where(np.abs(x - S / 2) < HALF, np.minimum(edge, CHIN + 8), 0)[None])
    c, m = rgb[row, x], a[row, x]
    wide = np.nonzero(a[CHIN + 8] > 0.5)[0]
    m = m * ((x >= wide[0] - 1) & (x <= wide[-1] + 1) | (Y > CHIN + 8))
    return blur(c, 1), blur(m, 1)


def box(l, ids):
    a, b = l[ids].min(0), l[ids].max(0)
    return [round(float(v), 1) for v in (*((a + b) / 2), *((b - a) / 2))]


FACES, REF = {'w': [], 'm': []}, {}
for g in 'wm':
    i = 0
    while os.path.exists(f'{WORK}/{g}{i + 1}.png'):
        i += 1
        k = f'{g}{i}'
        a, fg, col, l = load(k)
        gn = gain(a, l)
        jaw = np.zeros((S, S), np.uint8)
        cv2.fillPoly(jaw, [l[OVAL].astype(np.int32)], 1)
        parts = np.zeros((S, S), np.uint8)
        for q in (EL, ER, BL, BR, LP):
            parts |= dl(poly(l[q]), 14)
        hair = dark(col) * (1 - parts) * (1 - dl(poly(l[NO]), 6)) * fg
        _, lab = cv2.connectedComponents((hair > 0.3).astype(np.uint8))
        hair *= blur(dl(np.isin(lab, np.setdiff1d(np.unique(lab[(Y < l[10][1] + 10) & (hair > 0.3)]), [0])), 2), 0.8)  # 정수리에서 이어진 것만(눈꼬리, 콧구멍은 머리가 아니다)
        fg = np.maximum(fg, blur(er(jaw, 8), 1))
        lobe = (l[132][1] + l[361][1]) / 2 + 8
        rgb = np.where(hair[..., None] > 0.5, col, col * gn)  # 피부 밝기를 모두 같게. 검은 머리는 그대로
        lg = L(rgb)[..., None]
        ball = dl(poly(l[EL]) | poly(l[ER]), 4)
        lids = blur(dl(ball | poly(l[BL]) | poly(l[BR]), 16), 5)[..., None]  # 눈꺼풀이 노랗게 뜨지 않게 눈 둘레는 더 넓게 살빛에 맞춘다
        hot = np.maximum(ramp(lg, 206, 236), ramp(lg, 160, 190) * lids) * (hair[..., None] < 0.5) * np.where(ball > 0, warm(col), 1)[..., None]
        rgb = rgb * (1 - hot) + TONE / (TONE @ GRAY) * np.where(lg > 206, 206 + (lg - 206) * 0.6, lg) * hot  # 하얗게 뜬 빛도 살빛을 띠게
        if i == 1:
            NECK = under(rgb, fg * warm(col) * (hair < 0.3), jaw)
        # 귀 아래부터는 얼굴 안쪽만 이 사람이고, 목은 모두 첫 얼굴의 것을 쓴다(옷과 어긋나지 않게)
        head = np.maximum(blur(er(jaw, 1), 1.2), ramp(lobe - Y, 0, 14)) * fg
        nk = NECK[1] * (1 - head) * ramp(Y, lobe - 14, lobe) * ramp(CHIN + 150 - Y, 0, 40)
        al = head + nk
        rgb = (rgb * head[..., None] + NECK[0] * nk[..., None]) / np.maximum(al, 1e-3)[..., None]
        save(k, rgb, al)
        save(f'{k}b', blank(rgb, l, hair * (Y < lobe)), al)
        f = dict(
            mid=round(float((l[234][0] + l[454][0]) / 2), 1),
            chin=CHIN,
            half=HALF,
            top=round(float(l[10][1]), 1),
            brow=round(float((l[105][1] + l[334][1]) / 2), 1),
            **{n: box(l, q) for n, q in (('eyeR', EL), ('eyeL', ER), ('browR', BL), ('browL', BR), ('nose', NO), ('mouth', LP))},
            **{n: [round(float(v), 1) for v in l[q].ravel()] for n, q in LIDS.items()},
        )
        FACES[g].append(f)
        if i == 1:
            REF[g] = dict(l=l, f=f, gn=gn, parts=parts, a=a)
        print(k, flush=True)
json.dump(dict(F=FACES, HAIR_AT={g: dict(top=r['f']['top'], brow=r['f']['brow']) for g, r in REF.items()}), open(f'{WORK}/faces.json', 'w'))

for g, r in REF.items():
    face = r['parts']
    for kind in 'ht':
        i = 0
        while os.path.exists(f'{WORK}/{g}{kind}{i + 1}.png'):
            i += 1
            n = f'{g}{kind}{i}'
            a, fg, col, l = load(n, LM.get(n) or LM[f'{g}1'])
            p = seg(a)
            d = dark(col)
            # 눈과 눈썹 자리의 검은 것은 머리 모델도 머리라고 할 때만 머리다
            m = d * np.where(face > 0, ramp(p[..., 1], 0.35, 0.7), 1)
            # 어깨 위에 놓인 것과 옷 주름을 가른다: 머리는 위에서부터 이어져 있다
            c, lab = cv2.connectedComponents((m > 0.3).astype(np.uint8))
            ok = np.zeros(c, bool)
            ok[np.unique(lab[(Y < r['f']['brow'] - 34) & (m > 0.3)])] = 1
            size = np.bincount(lab[Y > r['f']['brow'] + 70].ravel(), minlength=c)
            ok |= size > 900  # 목 뒤로 보이는 머리
            ok[0] = False
            m = m * blur(dl(ok[lab], 2), 0.8)
            if kind == 't':
                hat = fg * (1 - np.clip(p[..., 3] + p[..., 2], 0, 1) * warm(col)) * ramp(r['f']['brow'] + 26 + 60 * ramp(np.abs(X - r['f']['mid']), 100, 124) - Y, 0, 16)
                hat *= 1 - dl(poly(l[EL]) | poly(l[ER]), 10)
                hat = blur(hat, 0.6)
                _, lab = cv2.connectedComponents((hat > 0.3).astype(np.uint8))
                high = np.setdiff1d(np.unique(lab[(Y < r['f']['brow'] - 50) & (hat > 0.3)]), [0])
                m = np.maximum(m, hat * blur(dl(np.isin(lab, high), 2), 0.8))
                m = m * (1 - blur(dl(poly(l[BL]) | poly(l[BR]), 8), 1))  # 모자 밑으로 보이는 눈썹
            else:
                # 머리카락 사이에 난 작은 구멍을 메운다
                hole = cv2.morphologyEx((m > 0.5).astype(np.uint8), cv2.MORPH_CLOSE, ell(4)) & ((warm(col) < 0.5) & (L(col) < 165)).astype(np.uint8)
                m = np.maximum(m, blur(hole, 0.6) * (hole > 0))
                # 눈 옆에 남은 속눈썹처럼 가는 것은 머리가 아니다
                thin = (m > 0.4) & (dl(cv2.morphologyEx((m > 0.4).astype(np.uint8), cv2.MORPH_OPEN, ell(4)), 2) == 0) & (dl(poly(l[EL]) | poly(l[ER]), 34) > 0)
                m = m * (1 - blur(dl(thin, 2), 0.8))
                # 귀 언저리에 갇힌 틈으로 바탕이 비치지 않게 둘레의 머리색으로 메운다
                _, lab, st, at = cv2.connectedComponentsWithStats((m < 0.5).astype(np.uint8), connectivity=4)
                gap = np.isin(lab, [j for j in range(1, len(st)) if st[j, 4] < 3000 and at[j][1] > r['f']['brow']]) & (np.abs(X - r['f']['mid']) > HALF - 20)
                if n in EARS:
                    big = np.pad((m > 0.5).astype(np.uint8), 60)
                    gap |= (er(dl(big, 30), 30)[60:-60, 60:-60] > 0) & (m < 0.9) & (np.abs(X - r['f']['mid']) > HALF - 4) & (Y > r['f']['brow']) & (Y < CHIN - 60)
                q = blur(m, 12)[..., None]
                col = np.where(dl(gap, 2)[..., None] > 0, blur(col * m[..., None], 12) / np.maximum(q, 0.02) * 0.8, col)
                m = np.maximum(m, blur(dl(gap, 1), 0.6) * (dl(gap, 1) > 0))
                fg = np.maximum(fg, dl(gap, 1))
            if n == 'mh13':  # 왼쪽에 비친 회색 빛은 물들이면 줄무늬가 되므로 둘레 밝기를 고르게 누른다
                q = blur(L(col) * m, 9) / np.maximum(blur(m, 9), 0.02)
                g1 = np.minimum(1, 34 / np.maximum(q, 1))
                col = (L(col) * g1)[..., None] * np.array([1.0, 0.98, 0.98])
            save(n, col, np.minimum(m, fg))
            print(n, flush=True)
    i = -1
    while i < 0 or os.path.exists(f'{WORK}/{g}c{i + 1}.png'):
        i += 1
        n = f'{g}c{i}'
        a, fg, col, l = load(n if i else f'{g}1', LM.get(n) or LM[f'{g}1'])
        p = seg(a)
        skin = warm(col) * ramp(p[..., 2] + p[..., 3], 0.25, 0.6)
        cloth = fg * (1 - skin)
        jaw = np.zeros((S, S), np.uint8)
        cv2.fillPoly(jaw, [l[OVAL].astype(np.int32)], 1)
        cloth *= (1 - blur(dl(jaw, 5), 1)) * ramp(Y, CHIN - 60, CHIN - 46)
        cloth *= 1 - blur(dl((p[..., 1] > 0.4) & (Y < CHIN + 40), 3), 1)  # 목 뒤의 묶은 머리
        c, lab, st, _ = cv2.connectedComponentsWithStats((cloth > 0.4).astype(np.uint8))
        cloth *= blur(dl(lab == 1 + st[1:, 4].argmax(), 2), 0.8)
        # 깃 바로 안쪽의 목 살을 조금 붙여 목이 가는 얼굴에서도 틈이 보이지 않게
        inner = blur(dl(cloth > 0.5, 8), 3) * fg * skin * (1 - blur(dl(jaw, 5), 1)) * ramp(Y, CHIN - 40, CHIN - 20)
        al = np.maximum(cloth, inner)
        s = (skin * (al > 0))[..., None]
        # 앱은 붉은 기로 살을 알아보고 물들이므로, 크림색과 분홍 옷감은 그보다 덜 붉게 눌러 둔다
        fab = col.copy()
        fab[..., 2] = np.maximum(col[..., 2], col[..., 0] - 24)
        save(n, fab * (1 - s) + col * r['gn'] * s, al)
        print(n, flush=True)
