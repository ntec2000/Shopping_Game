"""전신 그림에서 머리와 배경을 떼고 옷(NAME.webp)과 맨살(NAMEs.webp)로 나눠 OUT에 넣는다. 얼굴 자리와 크기를 모두 같은 틀(720x1280)에 맞춘다.
쓰기: python scripts/avatar-photo/body.py heads WORK          (머리 부분만 크게 잘라 WORK/heads에)
      node scripts/avatar-photo/marks.mjs WORK/heads
      python scripts/avatar-photo/body.py cut WORK selfie_multiclass_256x256.tflite birefnet_lite.onnx public/avatar-mix
배경을 떼는 모델: https://huggingface.co/onnx-community/BiRefNet_lite-ONNX (MIT, 앱에는 넣지 않는다)
WORK에는 draw.py가 그린 전신 그림 wb1.png, mb1.png... (640x1152)이 있다."""

import glob, json, os, sys
import cv2
import numpy as np
from PIL import Image

STEP, WORK = sys.argv[1:3]
TOPLESS = ('mb26', 'mb27', 'mb28')  # 웃옷 없는 수영복
TAN = {'wb18': 640}  # 살빛 긴소매: 손이 시작하는 높이
SCARF = ('mb19',)  # 턱 옆까지 올라오는 목도리
HEAD = (170, 30, 300)  # 머리 부분의 왼쪽, 위, 한 변
names = sorted((os.path.basename(p)[:-4] for p in glob.glob(f'{WORK}/[wm]b*.png')), key=lambda n: (n[0], int(n[2:])))
if STEP == 'heads':
    os.makedirs(f'{WORK}/heads', exist_ok=True)
    for n in names:
        x, y, s = HEAD
        im = Image.open(f'{WORK}/{n}.png').convert('RGB')
        im.crop((x, y, x + s, y + s)).resize((720, 720), Image.LANCZOS).save(f'{WORK}/heads/{n}.png')
    sys.exit()

import onnxruntime
from ai_edge_litert.interpreter import Interpreter

SEG, MATTE, OUT = sys.argv[3:6]
W, H, LONG, X, CHIN, HALF, FOOT = 720, 1280, 1360, 360, 232, 50, 1236  # src/talk/face-mix.ts의 BODY와 같은 값
TONE = np.array([238, 206, 190.0])
LM = json.load(open(f'{WORK}/heads/marks.json'))
it = Interpreter(SEG)
it.allocate_tensors()
I, O = it.get_input_details()[0]['index'], it.get_output_details()[0]['index']


def seg(im):
    it.set_tensor(I, (cv2.resize(im, (256, 256), interpolation=cv2.INTER_AREA).astype(np.float32) / 255)[None])
    it.invoke()
    p = it.get_tensor(O)[0]
    p = np.exp(p - p.max(-1, keepdims=True))
    return cv2.resize(p / p.sum(-1, keepdims=True), im.shape[1::-1], interpolation=cv2.INTER_CUBIC).clip(0, 1)


def soft(im, p, r=5, e=1e-4):
    g = im.astype(np.float32) / 255 @ np.array([0.3, 0.59, 0.11], np.float32)
    b = lambda a: cv2.boxFilter(a, -1, (2 * r + 1,) * 2)
    m, q = b(g), b(p)
    a = (b(g * p) - m * q) / (b(g * g) - m * m + e)
    return np.clip(b(a) * g + b(q - a * m), 0, 1)


net = onnxruntime.InferenceSession(MATTE, providers=['CPUExecutionProvider'])


def matte(im):
    x = (cv2.resize(im, (1024, 1024), interpolation=cv2.INTER_AREA).astype(np.float32) / 255 - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    y = net.run(None, {net.get_inputs()[0].name: x.transpose(2, 0, 1)[None].astype(np.float32)})[-1][0, 0]
    return cv2.resize(1 / (1 + np.exp(-y)) if y.min() < -0.01 or y.max() > 1.01 else y, im.shape[1::-1], interpolation=cv2.INTER_CUBIC).clip(0, 1)


ell = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1,) * 2)
blur = lambda a, s: cv2.GaussianBlur(a.astype(np.float32), (0, 0), s)


def save(name, rgb, a):
    Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.clip(a, 0, 1) * 255]).astype(np.uint8), 'RGBA').save(f'{OUT}/{name}.webp', quality=82, method=6, alpha_quality=88)


for n in names:
    im = cv2.cvtColor(cv2.imread(f'{WORK}/{n}.png'), cv2.COLOR_BGR2RGB)
    at = lambda i: np.array(LM[n][i]) * HEAD[2] / 720 + HEAD[:2]
    a, b, c = at(234), at(454), at(152)
    s = 2 * HALF / np.hypot(*(b - a))
    M = np.array([[s, 0, X - (a[0] + b[0]) / 2 * s], [0, s, CHIN - c[1] * s]], np.float32)
    im = cv2.warpAffine(im, M, (W, LONG), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    y, x = np.mgrid[:LONG, :W].astype(np.float32)
    # 세로로 긴 그림이라 정사각형 세 장으로 나눠 알아본다
    P, N = np.zeros((LONG, W, 6), np.float32), np.zeros((LONG, 1, 1), np.float32)
    for t in (0, 320, 640):
        w = np.clip(np.minimum(np.arange(W) + 1, W - np.arange(W)) / 120, 0.02, 1)[:, None, None].astype(np.float32)
        P[t : t + W] += seg(im[t : t + W]) * w
        N[t : t + W] += w
    P /= N
    f = im.astype(np.float32)
    al = np.clip((matte(im) - 0.06) / 0.88, 0, 1)
    cnt, lab, st, _ = cv2.connectedComponentsWithStats((al > 0.5).astype(np.uint8))
    al *= blur(cv2.dilate((lab == 1 + st[1:, 4].argmax()).astype(np.uint8), ell(2)), 0.8)
    out = (al < 0.02).astype(np.float32)
    bg = blur(f * out[..., None], 25) / np.maximum(blur(out, 25), 1e-3)[..., None]
    # 머리와 목은 만든 얼굴이 대신한다
    red = np.clip((f[..., 0] - f[..., 2] - 20) / 14, 0, 1)
    flesh = np.clip((soft(im, P[..., 2] + P[..., 3], 4) - 0.35) / 0.3, 0, 1) * red
    if n in TOPLESS:  # 웃옷이 없으면 가슴을 옷으로 잘못 알아보므로, 바지 허리 위는 모두 살로 본다
        ratio = np.median(f[:, X - 40 : X + 40, 0] / np.maximum(f[:, X - 40 : X + 40, 1], 1), 1)
        waist = CHIN + 150 + np.argmax([np.all(ratio[k : k + 40] < 1.1) for k in range(CHIN + 150, LONG - 40)])
        rosy = np.clip((f[..., 0] / np.maximum(f[..., 1], 1) - 1.06) / 0.05, 0, 1)
        flesh = np.where(y < waist - 14, 1, np.where(y < waist + 14, np.maximum(flesh, rosy), flesh)).astype(np.float32)
    if n in TAN:  # 살빛과 비슷한 니트는 손목 위까지 살이 없다
        flesh = flesh * np.clip((y - TAN[n]) / 6, 0, 1)
    cloth = al * (1 - flesh)
    cloth *= np.clip((y - (CHIN - (34 if n in SCARF else 4))) / 6, 0, 1) * (1 - np.clip(soft(im, P[..., 1], 4) * 3 - 0.5, 0, 1) * (y < CHIN + 130))
    # 살과 바탕 사이에 실처럼 남은 옷 부스러기를 지운다
    cloth *= blur(cv2.dilate(cv2.morphologyEx((cloth > 0.5).astype(np.uint8), cv2.MORPH_OPEN, ell(7 if n in TOPLESS else 2)), ell(3)), 0.8)
    near = cv2.dilate((flesh > 0.5).astype(np.uint8), ell(4))
    skin = al * np.maximum(flesh, blur(near, 1.5)) * np.clip((y - (CHIN + 14)) / 10, 0, 1)
    # 만든 목 옆으로 원래 몸의 어깨살이 불룩 나오지 않게, 목에서 옷깃까지 비스듬히 깎는다
    for side in (-1, 1):
        d, x0, y0 = (x - X) * side, 37 if n[0] == 'm' else 31, CHIN + 20
        for yc in range(CHIN + 14, CHIN + (50 if n in TOPLESS else 90)):
            xc = d[yc][al[yc] > 0.5].max()
            if cloth[yc, int(X + side * (xc - 2))] > 0.5:
                break
        if xc > 50 and yc > CHIN + 20:  # 옷깃이 넓게 파였으면 앱이 그리는 목의 끝(face-mix.ts headOf)에서 어깨가 이어지게 모자란 살을 채운다
            v = np.clip((y - CHIN - 17) / (yc - CHIN - 17), 0, 1)
            shelf = np.clip(38 + (xc - 38) * v**1.1 - d + 0.5, 0, 1) * (d > 0) * np.clip((y - CHIN - 14) / 5, 0, 1) * (y <= yc)
            skin = np.where(d > x0, np.minimum(np.maximum(skin, shelf * (1 - cloth)), np.where(y <= yc, shelf, 1)), skin)
        elif yc > y0 + 3 and xc > x0 + 2:
            t = np.clip((d - x0) / (xc - x0), 0, 1)
            skin *= np.where(d > x0, np.clip((y - y0 - (yc - y0) * t**0.8) / 1.5 + 0.5, 0, 1), 1)
    face = np.clip(np.concatenate([f[int(at2[1]) - 3 : int(at2[1]) + 4, int(at2[0]) - 3 : int(at2[0]) + 4].reshape(-1, 3) for at2 in (M[:, :2] @ at(i) + M[:, 2] for i in (50, 280, 205, 425, 151))]), 1, 255)
    q = np.clip(al, 0.2, 1)[..., None]
    col = np.where(al[..., None] > 0.97, f, np.clip((f - (1 - q) * bg) / q, 0, 255))
    if n in TOPLESS:  # 가슴은 얼굴보다 밝게 찍혀, 가슴을 기준으로 맞춰야 목과 이어진다
        face = f[CHIN + 60 : CHIN + 160, X - 90 : X + 90].reshape(-1, 3) * 1.07
    # 맨살 그림에는 옷 색이 섞이지 않게 살만 번지게 한다
    g = flesh * al
    fill = blur(f * g[..., None], 5) / np.maximum(blur(g, 5), 1e-3)[..., None]
    bare = np.where((flesh > 0.9)[..., None], f, fill * (1 - flesh[..., None]) + f * flesh[..., None]) * (TONE / np.median(face, 0))
    foot = np.nonzero((al > 0.5).any(1))[0][-1]
    # 옷차림을 바꿔도 발끝이 움직이지 않게 턱 아래를 조금 늘이거나 줄인다
    r = (FOOT - CHIN) / (foot - CHIN)
    fit = lambda a: cv2.warpAffine(a.astype(np.float32), np.array([[1, 0, 0], [0, r, CHIN * (1 - r)]], np.float32), (W, H), flags=cv2.INTER_LINEAR)
    save(n.replace('b', 'f'), fit(col), fit(cloth))
    save(n.replace('b', 'f') + 's', fit(bare), fit(skin))
    print(n, 'fit', round(r, 3), 'scale', round(float(s), 3), flush=True)
