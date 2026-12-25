# 3D 그림 받기: Microsoft Fluent Emoji 3D (MIT) → public/3d/<유니코드 번호>.webp (128px)
# 쓰는 법: python3 scripts/emoji3d.py 🎲 🏎️ ...   (메뉴에 새 이모지를 넣었을 때만 실행)
# 이름이 유니코드 이름과 다른 이모지는 OVR에 Fluent 폴더 이름을 적는다.
import sys, os, io, json, unicodedata, urllib.request, urllib.parse
from PIL import Image
OVR = {"📈": "Chart increasing", "🙋": "Person raising hand", "⏳": "Hourglass not done", "🃏": "Joker", "💥": "Collision", "🎯": "Bullseye", "🏓": "Ping pong", "🔢": "Input numbers", "🏃": "Person running", "🔟": "Keycap 10", "♠️": "Spade suit", "♣️": "Club suit", "🧩": "Puzzle piece", "⚫": "Black circle", "⚪": "White circle", "♟️": "Chess pawn", "🔵": "Blue circle", "🔴": "Red circle", "🟤": "Brown circle", "🂡": "Joker", "💵": "Dollar banknote", "↕️": "Up-down arrow", "🔻": "Red triangle pointed down", "🎁": "Wrapped gift", "⚡": "High voltage", "🛒": "Shopping cart", "❓": "Red question mark", "⚖️": "Balance scale", "🔍": "Magnifying glass tilted left", "🚩": "Triangular flag", "🌍": "Globe showing europe-africa", "🏔️": "Snow-capped mountain", "🖼️": "Framed picture", "🧑‍🚀": "Astronaut", "🧑‍🎓": "Student", "🧑‍🏫": "Teacher", "🗣️": "Speaking head", "🈶": "Japanese not free of charge button", "🔤": "Input latin letters", "💡": "Light bulb", "🌾": "Sheaf of rice", "➕": "Plus", "✖️": "Multiply", "💹": "Chart increasing with yen", "🖌️": "Paintbrush", "💻": "Laptop", "🏠": "House", "🖋️": "Fountain pen", "⭐": "Star", "❤️": "Red heart", "🧑‍🍳": "Cook", "📣": "Megaphone", "➗": "Divide", "⭕": "Hollow red circle", "🇰🇷": "Flag south korea", "☀️": "Sun", "🎣": "Fishing pole", "🌏": "Globe showing asia-australia"}
BASE = 'https://raw.githubusercontent.com/microsoft/fluentui-emoji/main/assets/'
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', '3d')
key = lambda e: '-'.join(f'{ord(c):x}' for c in e if c != '\ufe0f')
def fetch(e):
    cps = [c for c in e if c not in '\ufe0f\u200d']
    n = OVR.get(e) or (unicodedata.name(cps[0]).capitalize() if len(cps) == 1 else None)
    if not n: return None
    for f in {n.lower().replace(' ', '_').replace('-', '_'), n.lower().replace(' ', '_')}:
        for p in (f'{n}/3D/{f}_3d.png', f'{n}/Default/3D/{f}_3d_default.png'):
            try: return urllib.request.urlopen(BASE + urllib.parse.quote(p), timeout=20).read()
            except Exception: pass
for e in sys.argv[1:]:
    data = fetch(e)
    if not data: print('없음:', e); continue
    im = Image.open(io.BytesIO(data)).convert('RGBA'); im.thumbnail((128, 128), Image.LANCZOS)
    im.save(os.path.join(OUT, key(e) + '.webp'), 'WEBP', quality=82, method=6); print('받음:', e, key(e))
