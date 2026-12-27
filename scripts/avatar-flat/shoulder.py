"""2D 평면 그림에서 어깨 끝이 옆으로 곧게 늘어난 자리를 지우고 어깨선을 아래로 이어 그린다.
쓰는 법: python scripts/avatar-flat/shoulder.py apps/game-web/public/avatar-flat  (한 번 고친 그림은 다시 고치지 않는다)"""
import sys, glob, os
import numpy as np
from PIL import Image, ImageDraw

S = 3  # 선을 매끄럽게 하려고 크게 그린 뒤 줄인다

def side(a):
    """a는 왼쪽이 바깥인 RGBA 배열. 늘어난 자리가 없으면 None"""
    h, w = a.shape[:2]
    top = np.where((a[..., 3] > 128).any(0), (a[..., 3] > 128).argmax(0), h)
    if top[2] >= h - 2: return None
    x0 = 2
    while x0 < 200 and abs(int(top[x0]) - int(top[2])) <= 1: x0 += 1
    if x0 < 6 or top[x0 + 3] >= top[2]: return None  # 옆 끝까지 자연스럽게 이어진 어깨
    y0 = int(top[x0 + 4]); fill = np.median(a[min(h - 6, y0 + 30):h - 2, x0 + 8:x0 + 16, :3].reshape(-1, 3), 0)
    line = np.array([42, 20, 12])
    # 어깨선의 기울기에서 시작해 점점 가파르게 내려가는 곡선
    m = max(1.2, (top[x0 + 4] - top[x0 + 14]) / -10 * -1); pts = [(x0 + 4 - d, y0 + m * d + .09 * d * d) for d in np.linspace(-1, x0 + 40, 160)]
    ys = np.interp(np.arange(x0 + 4), [p[0] for p in pts][::-1], [p[1] for p in pts][::-1])
    out = a.copy(); out[:, :x0 + 3] = 0
    big = Image.new('RGBA', ((x0 + 3) * S, h * S), (0, 0, 0, 0)); d = ImageDraw.Draw(big)
    P = [(x * S, y * S) for x, y in pts]; d.polygon(P + [(P[-1][0], h * S + 99), ((x0 + 9) * S, h * S + 99)], fill=tuple(int(v) for v in fill) + (255,)); d.line(P, fill=tuple(int(v) for v in line) + (255,), width=4 * S, joint='curve')
    out[:, :x0 + 3] = np.array(big.resize((x0 + 3, h), Image.LANCZOS)); return out

for f in sorted(glob.glob(os.path.join(sys.argv[1], '[mw]*.webp'))):
    a = np.array(Image.open(f).convert('RGBA')); n = 0
    for flip in (False, True):
        r = side(a[:, ::-1] if flip else a)
        if r is not None: a = r[:, ::-1].copy() if flip else r; n += 1
    if n: Image.fromarray(a).save(f, quality=88, method=6); print(os.path.basename(f), n)
