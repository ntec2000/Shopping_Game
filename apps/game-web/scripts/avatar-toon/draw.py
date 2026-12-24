"""3D 카툰 아바타의 그림을 공개 그림 모델로 그린다. 준비와 모델은 ../avatar-photo/draw.py와 같다(FLUX.2 klein 4B, Apache-2.0).
순서: draw.py -> ../avatar-photo/marks.mjs -> ../avatar-photo/cut.py -> data.mjs
쓰기: python scripts/avatar-toon/draw.py MODEL WORK [이름 ...]      (한 장에 1~2분, 이미 있는 그림은 건너뛴다)
새 그림은 목록의 끝에 더한다. 나이는 언제나 20살이 넘게 적고, 실제로 있는 사람이나 작품의 이름, 사진은 쓰지 않는다."""

import gc, os, sys, time
import torch
from PIL import Image
from diffusers import Flux2KleinPipeline

MODEL, WORK, *ONLY = sys.argv[1:]
N = 640
STYLE = "Stylized 3D cartoon character render, a friendly polished app avatar. Rounded simplified head slightly larger than life, glossy dark brown irises, smooth matte clay-like light skin with one even natural skin tone across the whole face and cheeks. Lips closed, no teeth. Clearly a mature grown adult: adult head-to-shoulder proportions, adult neck, defined chin. Perfectly frontal bust from the chest up, head upright and centered, looking straight at the viewer, both shoulders inside the frame, small space above the head. Large soft light from the front, very even, only faint shadows. Plain seamless light grey background. Clean silhouette, high detail 3D render. No text, no logo."
BARE = {
    'w': "Black hair slicked back flat and tied out of sight behind the head, whole forehead and both ears visible, nothing beside the neck.",
    'm': "Very short neat black buzz cut, whole forehead and both ears visible, clean shaven.",
}
# 나이, 얼굴형(계란·둥근·긴·각진·하트를 네 번씩), 눈, 눈썹, 코, 입
FACES = {
    'w': [
        (26, "soft oval", "almond double-lidded eyes", "softly arched", "small straight nose", "medium lips, faint closed-mouth smile"),
        (24, "round with full cheeks", "large round double-lidded eyes", "short straight soft", "tiny button nose", "small plump lips, gentle smile"),
        (31, "long and slim", "long almond eyes with upturned corners", "long thin arched", "slim longer nose", "wide thin lips, calm smile"),
        (34, "square with a clear jaw", "medium monolid eyes", "straight thick", "wider rounded nose", "full wide lips, confident smile"),
        (23, "heart-shaped, wide forehead and small pointed chin", "wide-set big round eyes", "light feathery", "tiny upturned nose", "small heart-shaped lips"),
        (28, "slim oval", "crescent smiling monolid eyes", "thin rounded", "small rounded nose", "wide smile, closed lips with upturned corners"),
        (33, "round and wide, short chin", "small narrow monolid eyes", "short thick straight", "low flat small nose", "tiny thin lips"),
        (36, "long with a high forehead", "gentle downturned puppy-like eyes", "straight medium", "long straight nose", "medium lips, soft smile"),
        (27, "soft square with full cheeks", "large deep double-lidded eyes", "dark angled", "broad soft nose", "very full lips"),
        (25, "heart-shaped with high cheekbones", "fox-like strongly upturned eyes", "sleek angled long", "small pointed nose", "plump cupid's-bow lips"),
        (38, "gently mature oval", "hooded almond eyes", "neat thin arched", "medium rounded nose", "medium lips, kind smile"),
        (30, "softly round with defined adult cheekbones", "medium round monolid eyes", "long straight soft", "small rounded nose", "full lips, calm smile"),
        (29, "long with a pointed chin", "large almond eyes with heavy double lids", "thick straight dark", "slim high nose", "small neat lips"),
        (35, "square with wide cheekbones", "long thin sharp monolid eyes", "flat straight dark", "strong straight nose", "wide medium lips"),
        (30, "heart-shaped with soft cheeks", "sleepy half-lidded double-lidded eyes", "soft arched thick", "small soft nose", "thin upper lip and full lower lip"),
        (32, "small egg-shaped oval", "close-set round eyes", "short rounded", "narrow small nose", "small smiling lips"),
        (37, "round with a soft chin", "crescent double-lidded eyes with laugh folds", "medium arched", "short wide nose", "wide cheerful closed-mouth smile"),
        (24, "long soft rectangular", "wide-set monolid eyes", "thin high arched", "long soft nose", "plump medium lips"),
        (39, "square mature with firm jaw", "medium double-lidded eyes", "neat angled", "medium straight nose", "medium lips, relaxed smile"),
        (26, "heart-shaped with a tiny chin", "very large sparkling downturned eyes", "straight soft light", "tiny round nose", "tiny rosebud lips"),
    ],
    'm': [
        (27, "soft oval with a defined jaw", "medium almond eyes", "straight thick", "straight nose", "medium lips, faint closed-mouth smile"),
        (30, "round with full cheeks and an adult jaw", "medium puppy-like double-lidded eyes", "thick soft straight", "medium rounded nose", "wide medium lips, gentle smile"),
        (33, "long and slim", "long narrow monolid eyes", "flat straight medium", "long straight nose", "wide thin lips"),
        (36, "square with a strong jaw", "deep-set double-lidded eyes", "very thick straight", "broad strong nose", "wide full lips, warm smile"),
        (23, "heart-shaped, wide forehead and small chin", "big sparkling double-lidded eyes", "soft light straight", "small upturned nose", "full small lips"),
        (30, "slim oval", "crescent smiling monolid eyes", "rounded medium", "medium rounded nose", "wide closed smile with upturned corners"),
        (35, "round and wide, short chin", "small friendly monolid eyes", "short thick rounded", "wide low nose", "medium lips, cheerful smile"),
        (38, "long with a high forehead", "gentle downturned hooded eyes", "long straight thick", "long nose with a round tip", "medium lips, kind smile"),
        (28, "square with wide cheekbones", "narrow upturned eyes, relaxed friendly gaze", "level horizontal thick, relaxed", "high-bridged nose", "thin lips, friendly smile"),
        (25, "heart-shaped with high cheekbones", "long fox-like eyes, friendly gaze", "level horizontal slim, relaxed", "slim pointed nose", "small neat lips, friendly smile"),
        (34, "gently mature oval", "medium hooded eyes", "natural medium", "medium straight nose", "full lower lip, calm smile"),
        (31, "softly round with a firm adult chin", "large monolid eyes", "straight medium", "rounded medium nose", "medium full lips, faint smile"),
        (31, "long with a pointed chin", "large almond eyes with deep double lids", "thick arched", "slim high nose", "medium flat lips"),
        (39, "broad square", "small triangular hooded eyes", "bushy thick", "large rounded nose", "wide thick lips"),
        (29, "heart-shaped with a slim jaw", "sleepy half-lidded eyes", "straight dark", "medium soft nose", "bow-shaped lips"),
        (26, "small egg-shaped oval", "wide-set clear round eyes", "thin tidy", "short small nose", "soft smiling lips"),
        (37, "round with a soft chin", "crescent double-lidded eyes with laugh folds", "thick soft arched", "short wide nose", "wide cheerful closed-mouth smile"),
        (32, "long rectangular", "close-set narrow eyes", "flat thin", "long narrow nose", "small thin lips"),
        (35, "square with a cleft chin", "medium almond double-lidded eyes", "straight dense dark", "strong straight nose", "medium lips, confident smile"),
        (24, "heart-shaped with soft cheeks", "very large downturned eyes", "soft rounded light", "small round nose", "small full smiling lips"),
    ],
}
KEEP = "Keep the same 3D cartoon character: identical face, identical head size and position, expression, framing, clay-like 3D render style, flat even lighting and plain light grey background. "
SCULPT = " Hair sculpted in soft thick clumps with fine strand grooves, natural black. The face, white t-shirt and everything else stay exactly the same."
HAIR = {
    'w': [
        "long straight hair with a center part, falling over the shoulders",
        "long softly waved hair parted on the side, falling over the shoulders",
        "long straight hair with light see-through bangs over the forehead",
        "a sleek chin-length bob parted on the side",
        "a shoulder-length layered cut with ends flipped outward",
        "medium C-curl hair curving inward at the shoulders with full curtain bangs",
        "a sleek high ponytail, the thick long tail falling forward over one shoulder",
        "a low bun with soft curtain bangs parted in the middle",
        "a short pixie cut with side-swept fringe",
        "long voluminous big curly perm",
        "a short soft wavy perm just covering the ears, side-parted, with gentle loose S-shaped waves and a smooth crown",
        "a jaw-length wavy bob",
        "long hair half tied up with a small top knot, half down over the shoulders",
        "a long thick side braid over one shoulder",
    ],
    'm': [
        "a dandy cut with a natural straight fringe covering the forehead",
        "medium hair with a soft center part falling to the cheekbones",
        "a two-block cut with the top swept up off the forehead",
        "a thick side-parted fringe swept down over half of the forehead",
        "a short textured crop with a short choppy fringe",
        "a soft curly perm with a curly fringe",
        "a wolf cut with longer hair at the nape",
        "a glossy slicked-back undercut",
        "a neat classic side part",
        "shoulder-length hair tucked behind the ears",
        "a short wavy side-parted hairstyle",
        "a voluminous two-block cut with light see-through bangs",
        "a man bun: all hair combed straight back off the forehead into one single small round bun sitting on top of the crown, sides and nape slicked tight, nothing hanging beside the neck or ears, no pigtails",
        "wavy medium hair with a long wavy fringe reaching the eyebrows",
    ],
}
HB = " Korean traditional hanbok jeogori jacket that wraps across the chest in a diagonal V-shaped neckline, edged by a narrow plain white collar band, bare neck, no buttons, fastened with a single-loop ribbon."
TOP = {
    'w': [
        "an ivory cable knit sweater",
        "a crisp white collared shirt with the top button open",
        "a tailored black blazer over a white blouse",
        "a mid-blue denim jacket over a white tee",
        "a pale pink silk" + HB,
        "a forest green and white zip-up track jacket",
        "a black turtleneck",
        "a light grey hoodie",
    ],
    'm': [
        "a cream crew-neck knit sweater",
        "a light blue oxford shirt with the top button open",
        "a black suit, white shirt and slim black tie",
        "an indigo denim jacket over a white tee",
        "a pale sky blue silk" + HB,
        "a black and white zip-up track jacket",
        "a charcoal turtleneck",
        "a heather grey hoodie",
    ],
}
HAT = ["a plain black baseball cap", "a beige cotton bucket hat", "a charcoal ribbed knit beanie", "a cream wool beret"]


def face(x, age, shape, eyes, brow, nose, mouth):
    return f"A fictional Korean {'woman' if x == 'w' else 'man'} aged {age}, a unique character with exaggerated, very distinctive facial features that clearly differ from a standard cartoon face. FACE SHAPE: very {shape}. EYES: {eyes}. EYEBROWS: {brow}, black. NOSE: {nose}. MOUTH: {mouth}. {BARE[x]} Plain white crew-neck t-shirt. {STYLE}"


SEED = {'w20': 4519}  # 빛이 한쪽으로 치우쳐 다시 뽑은 그림
jobs = []
for x in 'wm':
    she, ref = 'she' if x == 'w' else 'he', f'{x}1'
    jobs += [(f'{x}{i + 1}', face(x, *v), SEED.get(f'{x}{i + 1}', 4000 + i + (100 if x == 'm' else 0)), None) for i, v in enumerate(FACES[x])]
    jobs += [(f'{x}h{i + 1}', KEEP + f"Change only the hairstyle: {she} now has {v}." + SCULPT, 5000 + i, ref) for i, v in enumerate(HAIR[x])]
    jobs += [(f'{x}c{i + 1}', KEEP + f"The hair stays {'slicked back' if x == 'w' else 'very short'}. Change only the clothing: {v}" + ('' if v.endswith('.') else '.') + " No logo, no text.", 5100 + i, ref) for i, v in enumerate(TOP[x])]
    jobs += [(f'{x}t{i + 1}', KEEP + f"Now {she} wears {v}, " + ("long straight black hair falls behind the shoulders." if x == 'w' else "short black hair.") + " No logo.", 5300 + i, ref) for i, v in enumerate(HAT if x == 'w' else HAT[:3])]
os.makedirs(WORK, exist_ok=True)
path = lambda n: f'{WORK}/{n}.png'
jobs = sorted((j for j in jobs if not os.path.exists(path(j[0])) and (not ONLY or j[0] in ONLY)), key=lambda j: bool(j[3]))
if jobs:
    p = Flux2KleinPipeline.from_pretrained(MODEL, transformer=None, vae=None, torch_dtype=torch.bfloat16)
    with torch.no_grad():
        said = [p.encode_prompt(prompt=j[1], device='cpu')[0] for j in jobs]
    del p
    gc.collect()  # 글 읽는 모델과 그리는 모델을 함께 올리면 메모리가 모자란다
    p = Flux2KleinPipeline.from_pretrained(MODEL, text_encoder=None, tokenizer=None, torch_dtype=torch.bfloat16)
    for (name, _, seed, ref), e in zip(jobs, said):
        im = p(
            image=Image.open(path(ref)).convert('RGB').resize((512, 512), Image.LANCZOS) if ref else None,
            prompt_embeds=e,
            height=N,
            width=N,
            num_inference_steps=4,
            guidance_scale=1.0,
            generator=torch.Generator().manual_seed(seed),
        ).images[0]
        im.save(path(name))
        print(name, time.strftime("%T"), flush=True)
