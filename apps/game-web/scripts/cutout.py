#!/usr/bin/env python3
"""앱 장식용 누끼 사진 만들기 (docs/이미지_자동화.md의 '배경 지우기 → 크기 맞추기' 단계).

원본은 public/stores의 AI 생성 사진(s01~s04, 우리 것이라 출처 표시가 필요 없다).
모양이 단순한 컵·빵·그릇이라 AI 모델 대신 손으로 딴 윤곽을 쓴다. 필요한 것은 Pillow 하나.
    python3 scripts/cutout.py            # public/cut/*.webp 를 다시 만든다. 원본은 고치지 않는다
윤곽 좌표는 원본(192x192) 픽셀 기준이다.
"""
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

PUBLIC = Path(__file__).resolve().parent.parent / "public"
SS = 8  # 윤곽을 매끈하게 하려고 8배로 그린 뒤 줄인다


def oval(cx, cy, rx, ry, tilt=0.0):
    t = tilt * pi / 180
    return [(cx + rx * cos(a) * cos(t) - ry * sin(a) * sin(t), cy + rx * cos(a) * sin(t) + ry * sin(a) * cos(t))
            for a in (2 * pi * i / 120 for i in range(120))]


def smooth(pts, steps=12):
    """점들을 지나는 닫힌 곡선(Catmull-Rom)"""
    out, n = [], len(pts)
    for i in range(n):
        p0, p1, p2, p3 = (pts[(i + k) % n] for k in (-1, 0, 1, 2))
        for s in range(steps):
            t = s / steps
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
                             for a, b, c, d in zip(p0, p1, p2, p3)))
    return out


# 이름: (원본, [남길 모양], [뚫을 모양])
CUTS = {
    "latte": ("s02-3", [
        oval(97.6, 114, 78.6, 51.5), oval(95, 61.5, 57.6, 29.6),
        smooth([(60, 62), (40.5, 76), (44, 90), (52, 106), (66, 124), (84, 134), (106, 134), (126, 126), (141, 110), (150, 88), (152, 62)]),
        smooth([(148, 68), (156, 62.5), (167, 63), (175, 71), (175.5, 83), (169, 96), (157, 105), (146, 108)]),
    ], [smooth([(153, 73), (161, 69), (168.5, 73), (168.5, 83), (162, 93), (153, 97.5), (149.5, 95), (151.5, 84)])]),
    "iced": ("s02-1", [
        oval(95.4, 25, 38.4, 15.2), [(57, 25), (133.8, 25), (127, 163), (63.6, 163)], oval(95.4, 165, 31, 13.6)], []),
    "bun": ("s03-4", [smooth([(x / 2.604, y / 2.604) for x, y in [
        (61, 235), (69, 190), (91, 146), (126, 109), (171, 83), (240, 72), (310, 79), (367, 106), (411, 146), (435, 190), (442, 240),
        (427, 299), (394, 349), (349, 384), (290, 407), (240, 411), (181, 401), (131, 374), (91, 334), (68, 285)]])], []),
    "croissant": ("s03-3", [smooth([(x / 2.604, y / 2.604) for x, y in [
        (27, 372), (32, 336), (52, 291), (84, 246), (97, 219), (131, 175), (161, 141), (201, 107), (250, 86), (300, 79), (345, 83), (380, 81),
        (419, 79), (453, 93), (476, 126), (478, 165), (463, 204), (438, 234), (398, 269), (348, 303), (289, 333), (239, 353), (190, 368),
        (130, 391), (80, 408), (56, 407), (40, 394)]])], []),
    "bowl": ("s01-1", [oval(82.6, 78, 83.4, 67.2, 2), smooth([(20, 100), (12, 118), (32, 142), (60, 157), (88, 160), (118, 154), (140, 137), (152, 117), (140, 90), (80, 60)])], []),
}


def cut(src, keep, holes):
    im = Image.open(PUBLIC / "stores" / f"{src}.webp").convert("RGB")
    w, h = im.size
    mask = Image.new("L", (w * SS, h * SS), 0)
    d = ImageDraw.Draw(mask)
    for fill, shapes in ((255, keep), (0, holes)):
        for s in shapes:
            d.polygon([(x * SS, y * SS) for x, y in s], fill=fill)
    # 배경색이 테두리에 남지 않게 0.6px 안쪽으로 깎는다
    mask = mask.filter(ImageFilter.MinFilter(9)).resize((w, h), Image.LANCZOS)
    im.putalpha(mask)
    return im.crop(ImageChops.offset(mask, 0).getbbox())


def main():
    out = PUBLIC / "cut"
    out.mkdir(exist_ok=True)
    for name, (src, keep, holes) in CUTS.items():
        im = cut(src, keep, holes)
        im.save(out / f"{name}.webp", quality=88, method=6)
        print(name, im.size, (out / f"{name}.webp").stat().st_size)


if __name__ == "__main__":
    main()
