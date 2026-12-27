"""배경에 얹는 고운 입자(그레인) 무늬를 만든다. 실행: python3 scripts/grain.py → public/grain.png
직접 만든 무늬라 저작권 걱정이 없다. 같은 씨앗이라 다시 만들어도 같은 그림이 나온다.
가장 진한 점도 검정 5%라 글자 대비가 달라지지 않는다. 가장자리가 이어지는 무작위 점이라 타일 이음매가 보이지 않는다."""
from pathlib import Path
import numpy as np
from PIL import Image

SIZE, ALPHA = 128, [0, 4, 8, 13]  # 투명도 네 단계(255 가운데 13 = 5%)
steps = np.random.default_rng(7).choice(4, (SIZE, SIZE), p=[.52, .24, .15, .09]).astype(np.uint8)
img = Image.fromarray(steps, 'P')
img.putpalette([16, 16, 16] * 4)
out = Path(__file__).parent.parent / 'public' / 'grain.png'
img.save(out, transparency=bytes(ALPHA), bits=2)
print(out, out.stat().st_size, 'bytes')
