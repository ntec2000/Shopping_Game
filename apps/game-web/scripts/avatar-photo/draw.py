"""몽타주 아바타의 그림을 공개 그림 모델로 그린다. 순서: draw.py -> marks.mjs -> cut.py -> data.mjs -> body.py(전신) -> ../avatar-photo-pick.mjs
준비: pip install torch diffusers transformers accelerate pillow numpy opencv-python-headless scipy ai-edge-litert
      https://huggingface.co/black-forest-labs/FLUX.2-klein-4B 를 MODEL 폴더에 받기 (Apache-2.0)
쓰기: python scripts/avatar-photo/draw.py MODEL WORK [이름,이름...]      (이름을 적으면 그것만 그린다. 메모리 15GB, CPU 4개에서 한 장에 1~2분, 이미 있는 그림은 건너뛴다)
새 얼굴, 머리, 옷은 목록의 끝에 더하고 src/talk/avatar-photo.ts에도 더한다. 나이는 언제나 20살이 넘게 적고, 실제로 있는 사람의 이름이나 사진은 쓰지 않는다.
w1과 m1은 머리와 옷을 입혀 볼 본보기 얼굴이라 먼저 그리고 나머지는 그 그림을 보여 주며 그린다."""

import gc, os, sys
import torch
from PIL import Image
from diffusers import Flux2KleinPipeline

MODEL, WORK = sys.argv[1:3]
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
N = 640
T = "ID-photo, perfectly frontal, head upright and centered, eyes at the upper third, relaxed face with a very faint closed-mouth smile, looking straight at the camera. Plain white crew-neck t-shirt. Large softbox directly behind the camera: completely flat, even, shadowless lighting, matte natural skin with real texture. Plain light grey paper background, 85mm lens, sharp focus."


def P(x, age, shape, eyes, brow, nose, mouth, extra=''):
    who = 'woman' if x == 'w' else 'man'
    hair = (
        "Hair slicked back flat and tied out of sight behind the head, whole forehead and both ears visible, nothing beside the neck."
        if x == 'w'
        else "Very short neat buzz cut, whole forehead and both ears visible, clean shaven."
    )
    return f"Unretouched documentary ID photo of an everyday Korean {who} aged {age}, a fictional person, not a model, with very distinctive facial features. FACE SHAPE: {shape}. EYES: {eyes}. EYEBROWS: {brow}. NOSE: {nose}. MOUTH: {mouth}. {extra} {hair} {T}"


# 나이, 얼굴형, 눈, 눈썹, 코, 입
FIRST = {
    'w': (26, "soft oval", "almond double-lidded eyes", "natural softly arched", "medium straight nose", "medium lips"),
    'm': (27, "soft oval with a defined jaw", "medium almond eyes", "straight thick", "straight nose", "medium lips"),
}
W = [
    (
        27,
        "very round and wide, full chubby cheeks, short chin",
        "small narrow single-eyelid monolid eyes, puffy lids",
        "short thin straight",
        "small flat button nose with a low bridge",
        "tiny thin lips",
    ),
    (24, "very slim V-line with a small pointed chin", "very large round double-lidded eyes", "soft straight medium", "slim high-bridged nose", "small plump heart-shaped lips"),
    (
        33,
        "square with a strong angular jaw",
        "long narrow almond eyes with upturned outer corners",
        "sharp high arched dark",
        "defined straight nose with a pointed tip",
        "wide full lips",
    ),
    (
        38,
        "diamond, very prominent wide cheekbones, narrow forehead and chin",
        "deep-set eyes with a thin inner double eyelid",
        "tapered angled",
        "medium nose with a wide base",
        "medium lips with a flat cupid's bow",
    ),
    (29, "long rectangular with a high forehead", "gentle downturned puppy-like eyes", "long straight thick", "long nose", "thin wide lips"),
    (47, "soft oval with slightly full jowls", "hooded medium eyes with light under-eye lines", "neat arched thin", "rounded nose tip", "medium lips with faint smile lines"),
    (
        62,
        "long, prominent cheekbones, softly sagging jawline",
        "hooded eyes with drooping outer corners, crow's feet",
        "sparse light",
        "long nose with a wide tip",
        "wide thin lips, smile lines",
    ),
    (22, "heart-shaped, wide forehead, tiny chin", "wide-set big round eyes", "light feathery short", "tiny upturned nose", "small rosebud lips"),
    (
        31,
        "wide soft square with full cheeks",
        "small round eyes with a slight inner fold",
        "thick natural straight",
        "broad low-bridged nose with rounded nostrils",
        "very full thick lips",
    ),
    (35, "small egg-shaped", "close-set sharp monolid eyes", "thin rounded", "narrow aquiline nose with a slight bump", "thin upper lip and full lower lip"),
    (42, "round with a soft double chin", "crescent smiling eyes with puffy under-eyes", "soft rounded medium", "short wide nose", "wide medium lips with upturned corners"),
    (55, "square with softly sagging cheeks", "small hooded triangular eyes", "tattooed neat dark arched", "wide nose with a flat bridge", "full lips with fine lines"),
    (68, "round, soft wrinkled cheeks", "small deeply hooded narrow eyes with wrinkles", "very sparse grey", "short rounded wide nose", "small thin lips with wrinkles around"),
    (26, "long oval with a slightly long chin", "large almond eyes with heavy double lids", "straight thick dark", "straight medium nose", "wide thin smiling lips"),
    (21, "peach-like, chubby lower cheeks and small chin", "round innocent monolid eyes", "faint straight short", "small round nose", "small full pouty lips"),
    (36, "trapezoid, wide jaw and narrower forehead", "long thin eyes with straight lids", "flat straight dark", "large straight nose", "medium-wide full lips"),
    (45, "thin gaunt with high cheekbones", "large tired eyes with deep double folds", "thin high arched", "long thin nose", "thin downturned lips"),
    (58, "oval, gently aged", "medium double-lidded eyes with crow's feet", "medium soft brown", "medium nose with rounded tip", "medium lips"),
    (28, "wide diamond with flat broad cheeks", "narrow fox-like strongly upturned eyes", "sleek angled long", "flat bridge with a small tip", "medium heart-shaped lips"),
    (23, "short square baby-faced", "very wide-set sleepy half-lidded eyes", "thick bushy", "short nose with a round tip", "wide lips with a thick upper lip"),
    (39, "long narrow with a pointed chin", "small close-set round eyes", "soft arched light", "very slim long nose with thin nostrils", "tiny full lips"),
    (50, "wide round with strong cheekbones", "long monolid eyes with light wrinkles", "short thick", "wide strong nose", "wide thin lips"),
    (65, "narrow long with hollow cheeks", "deep-set double-lidded aged eyes", "thin arched grey-brown", "high-bridged thin nose", "thin wide lips with fine lines"),
]
M = [
    (
        24,
        "very narrow long V-shaped with a sharp pointed chin and hollow cheeks",
        "very large round double-lidded eyes",
        "thin arched",
        "high slim bridge, narrow",
        "small pouty full lips",
    ),
    (45, "broad square, heavy wide jaw", "deep-set hooded eyes with slight bags", "very thick bushy dark", "big wide nose with a rounded tip", "wide thick lips"),
    (28, "round with full cheeks and a soft chin", "small friendly monolid eyes", "short soft rounded", "rounded broad nose", "medium full lips"),
    (33, "diamond, strong wide cheekbones, narrow chin", "sharp narrow upturned eyes", "tapered angled dark", "aquiline high-bridged nose", "thin straight lips"),
    (26, "soft oval", "large gentle downturned double-lidded eyes", "straight thick", "straight medium nose", "small full lips"),
    (38, "long rectangular, long chin", "long monolid eyes", "flat straight medium", "long straight nose", "wide thin lips"),
    (
        63,
        "long, sagging cheeks and high forehead",
        "hooded drooping eyes with crow's feet and bags",
        "bushy greying",
        "long nose with a wide tip",
        "thin wide lips with deep smile lines",
    ),
    (22, "small smooth egg-shaped", "wide-set clear round eyes", "light tidy thin", "short small nose", "soft bow-shaped lips"),
    (35, "wide square with a cleft chin", "medium almond eyes with inner double eyelid", "very straight dark dense", "strong straight nose", "full lips"),
    (30, "trapezoid, jaw wider than the forehead", "small triangular hooded eyes", "thick angular", "broad flat-bridged nose", "thick wide lips"),
    (42, "oval with slightly full jowls", "tired medium eyes with under-eye lines", "natural medium", "medium nose with a round tip", "medium lips"),
    (52, "round heavy with a double chin", "small puffy monolid eyes", "short thick", "short wide bulbous nose", "wide medium lips"),
    (69, "wide square aged, deep wrinkles", "small deeply hooded eyes with wrinkles", "sparse grey", "large wide nose", "thin lips with wrinkles"),
    (25, "heart-shaped, wide forehead, small chin", "big sparkling double-lidded eyes", "soft straight", "small upturned nose", "full heart-shaped lips"),
    (29, "long narrow with flat cheeks", "close-set narrow eyes", "thin flat", "very long narrow nose", "thin small lips"),
    (
        37,
        "strong angular with a protruding jawline",
        "deep-set intense eyes with heavy brow ridge",
        "thick arched",
        "crooked strong nose with a bump",
        "medium lips, thin upper lip",
    ),
    (48, "gaunt with hollow cheeks and high cheekbones", "deep-set double-lidded eyes with wrinkles", "thin angled", "thin high-bridged nose", "thin downturned lips"),
    (57, "oval, gently aged", "medium monolid eyes with crow's feet", "medium greying", "medium straight nose", "medium lips with smile lines"),
    (21, "baby-faced short round", "round puppy eyes with puffy under-eyes", "faint short straight", "small button nose", "small plump lips"),
    (27, "wide flat broad cheeks, short chin", "long crescent smiling eyes", "long rounded", "wide nose with a low bridge", "wide upturned lips"),
    (34, "slim square with a defined jaw", "fox-like strongly upturned long eyes", "sleek angled long", "sharp pointed nose", "medium flat lips"),
    (40, "wide round forehead, tapering jaw", "large round heavy-lidded eyes", "very bushy", "large rounded nose", "thick lower lip"),
    (66, "narrow long with hollow cheeks", "deep-set aged double-lidded eyes", "long bushy grey", "high thin nose", "thin wide lips with fine lines"),
]
# 새 얼굴(2026-12-24)은 옛 번호 뒤에 더한다: w25, m25부터. 끝 칸은 피부와 인상
CLEAR = "Healthy clear skin, bright rested look, well groomed."
SHAVEN = CLEAR + " Upper lip, chin and jaw perfectly smooth and freshly shaven with the same even skin color as the cheeks, no stubble, no beard shadow."
W += [
    (25, "soft oval with a gently tapered jaw", "clear almond eyes with a soft inner double eyelid", "natural straight, softly filled", "slim straight nose with a rounded tip", "medium lips with a defined cupid's bow", f"Fair skin. {CLEAR}"),
    (43, "slightly long oval with smooth cheekbones", "calm long monolid eyes with faint smile lines", "neat gently arched", "straight medium nose", "medium full lips", f"Medium beige skin. {CLEAR}"),
    (22, "small round with soft cheeks", "big clear round eyes with thin double eyelids", "light straight short", "small softly upturned nose", "small full lips", f"Fair skin. {CLEAR}"),
    (24, "heart-shaped with a neat small chin", "bright almond double-lidded eyes", "soft straight medium", "slim nose with a small tip", "plump heart-shaped lips", f"Fair skin. {CLEAR}"),
    (26, "long oval with a high forehead", "long elegant monolid eyes", "long softly angled", "long straight slim nose", "medium thin lips", f"Medium beige skin. {CLEAR}"),
    (23, "soft square with a delicate jaw angle", "round gently downturned eyes", "natural thick straight", "medium rounded nose", "wide smiling lips", f"Medium beige skin. {CLEAR}"),
    (28, "diamond with elegant cheekbones", "cat-like slightly upturned double-lidded eyes", "neat angled dark", "high narrow bridge", "full defined lips", f"Fair skin. {CLEAR}"),
    (21, "round baby-faced with a short chin", "puffy cute monolid eyes", "faint soft straight", "small button nose", "small pouty lips", f"Fair skin. {CLEAR}"),
    (27, "oval with a slightly wide jaw", "medium inner-fold eyes, wide-set", "straight medium brown", "straight nose with a soft wide base", "medium full lips", f"Lightly tanned skin. {CLEAR}"),
    (29, "slim oval with a pointed chin", "large deep double-lidded eyes", "thin gently arched", "defined straight nose", "medium lips, fuller lower lip", f"Fair skin. {CLEAR}"),
    (25, "square with a clear jawline", "narrow calm almond eyes", "thick natural straight", "medium nose with a rounded tip", "wide medium lips", f"Lightly tanned skin. {CLEAR}"),
    (24, "long face with soft cheeks", "crescent smiling eyes with soft under-eyes", "soft rounded medium", "medium long nose", "wide thin smiling lips", f"Medium beige skin. {CLEAR}"),
    (28, "heart-shaped with full upper cheeks", "small bright monolid eyes", "short feathery natural", "low soft bridge, small rounded tip", "bow-shaped medium lips", f"Fair skin. {CLEAR}"),
    (31, "oval with balanced features", "clear medium double-lidded eyes", "neat softly arched", "straight medium nose", "medium rose lips", f"Medium beige skin. {CLEAR}"),
    (34, "round with smooth full cheeks", "warm inner-fold crescent eyes", "natural rounded", "small wide nose", "full smiling lips", f"Fair skin. {CLEAR}"),
    (36, "slightly square with a strong chin", "long sharp monolid eyes", "straight dark sleek", "high straight nose", "medium flat lips", f"Medium beige skin. {CLEAR}"),
    (32, "long slim with a neat chin", "large calm almond eyes", "long thin straight", "slim long nose", "small full lips", f"Fair skin. {CLEAR}"),
    (38, "heart-shaped with visible cheekbones", "deep-set double-lidded eyes", "tapered arched", "defined nose with a pointed tip", "thin upper lip and full lower lip", f"Lightly tanned skin. {CLEAR}"),
    (35, "diamond with soft cheeks", "gentle downturned inner-fold eyes", "medium straight brown", "medium nose with rounded nostrils", "wide medium lips", f"Medium beige skin. {CLEAR}"),
    (46, "round, softly mature", "crescent double-lidded eyes with light smile lines", "soft neat medium", "rounded medium nose", "medium full lips", f"Fair skin. {CLEAR}"),
    (48, "square, softly mature", "medium hooded eyes with light lines", "neat arched dark", "strong straight nose", "wide medium lips", f"Lightly tanned skin. {CLEAR}"),
    (53, "oval, gently aged", "medium double-lidded eyes with fine crow's feet", "soft brown arched", "straight nose with a rounded tip", "medium lips with light smile lines", f"Medium beige skin. {CLEAR}"),
    (57, "heart-shaped, gently aged", "long monolid eyes with crow's feet", "thin neat straight", "slim medium nose", "thin gentle lips", f"Fair skin. {CLEAR}"),
    (63, "round, kind and wrinkled", "small hooded smiling eyes with wrinkles", "soft sparse grey-brown", "short rounded nose", "medium lips with fine lines", f"Medium beige skin. {CLEAR}"),
    (69, "long, elegant and wrinkled", "deep-set double-lidded aged eyes", "thin grey arched", "long straight nose", "thin wide lips with fine lines", f"Fair skin. {CLEAR}"),
]
M += [
    (25, "slim oval with a clean jawline", "long clear monolid eyes", "straight dark tidy", "high straight nose", "medium lips", f"Fair skin. {SHAVEN}"),
    (36, "soft square with a firm jaw", "warm almond eyes with a thin inner double eyelid", "thick natural straight", "strong straight nose with a rounded tip", "medium full lips", f"Lightly tanned skin. {SHAVEN}"),
    (22, "small oval with a soft chin", "big clear round double-lidded eyes", "light straight tidy", "small straight nose", "soft full lips", f"Fair skin. {SHAVEN}"),
    (24, "round with soft cheeks", "friendly crescent monolid eyes", "soft rounded medium", "rounded medium nose", "wide smiling lips", f"Medium beige skin. {SHAVEN}"),
    (27, "square with a clean strong jaw", "calm almond eyes with an inner fold", "thick dark straight", "strong straight nose", "medium full lips", f"Lightly tanned skin. {SHAVEN}"),
    (23, "heart-shaped with a neat narrow chin", "bright gently downturned eyes", "soft straight medium", "slim nose with a small tip", "small plump lips", f"Fair skin. {SHAVEN}"),
    (28, "long with flat smooth cheeks", "long narrow monolid eyes", "long straight dark", "long high nose", "thin wide lips", f"Medium beige skin. {SHAVEN}"),
    (26, "diamond with defined cheekbones", "slightly upturned sharp eyes", "sleek angled", "high-bridged narrow nose", "medium defined lips", f"Fair skin. {SHAVEN}"),
    (21, "baby-faced round with a short chin", "large puppy-like monolid eyes", "natural bushy short", "small button nose", "small full lips", f"Fair skin. {SHAVEN}"),
    (29, "soft oval with a firm chin", "deep-set double-lidded eyes", "thick natural arched", "defined nose with a slight bump", "medium lips", f"Lightly tanned skin. {SHAVEN}"),
    (25, "trapezoid with a wide jaw", "small bright monolid eyes", "thick straight short", "broad straight nose", "thick lips", f"Medium beige skin. {SHAVEN}"),
    (24, "long slim with a pointed chin", "wide-set almond eyes", "thin straight light", "slim medium nose", "bow-shaped medium lips", f"Fair skin. {SHAVEN}"),
    (28, "slightly square with full cheeks", "warm round inner-fold eyes", "medium rounded dark", "medium nose with a rounded tip", "wide full smiling lips", f"Lightly tanned skin. {SHAVEN}"),
    (31, "oval with balanced features", "medium double-lidded eyes", "neat natural straight", "straight medium nose", "medium lips", f"Medium beige skin. {SHAVEN}"),
    (33, "long square with a strong chin", "long calm monolid eyes", "flat dark straight", "long strong nose", "wide medium lips", f"Fair skin. {SHAVEN}"),
    (35, "round with a soft jaw", "small smiling crescent eyes", "soft short thick", "short rounded nose", "medium full lips", f"Medium beige skin. {SHAVEN}"),
    (38, "diamond with a narrow chin", "sharp hooded eyes", "angled tapered dark", "high aquiline nose", "thin straight lips", f"Lightly tanned skin. {SHAVEN}"),
    (32, "heart-shaped with a clean jaw", "large gentle eyes with thin double lids", "straight soft medium", "slim straight nose", "small full lips", f"Fair skin. {SHAVEN}"),
    (42, "oval, softly mature", "medium almond eyes with light smile lines", "natural medium dark", "medium straight nose", "medium lips", f"Medium beige skin. {SHAVEN}"),
    (45, "square, softly mature", "hooded monolid eyes with light lines", "thick straight", "strong wide nose", "wide full lips", f"Lightly tanned skin. {SHAVEN}"),
    (48, "long, softly mature", "deep-set double-lidded eyes with fine lines", "long tidy dark", "long high nose", "thin wide lips", f"Fair skin. {SHAVEN}"),
    (52, "round, gently aged", "small smiling monolid eyes with crow's feet", "short soft greying", "rounded wide nose", "medium lips with smile lines", f"Medium beige skin. {SHAVEN}"),
    (56, "square, gently aged", "medium double-lidded eyes with crow's feet", "thick greying straight", "strong straight nose", "medium wide lips", f"Lightly tanned skin. {SHAVEN}"),
    (62, "oval, kind and wrinkled", "hooded gentle eyes with wrinkles", "medium grey", "long nose with a rounded tip", "thin lips with smile lines", f"Medium beige skin. {SHAVEN}"),
    (68, "long, dignified and wrinkled", "deep-set aged monolid eyes", "bushy grey", "high straight nose", "thin wide lips with fine lines", f"Fair skin. {SHAVEN}"),
]
K = "Keep the same person: identical face, identical head size and position, expression, framing, flat even lighting, white t-shirt and plain grey background. "
C = "Keep the same person: identical face, identical head size and position, hair pulled back, expression, framing, flat even lighting and plain grey background. Change only the clothing: "
HB = "traditional hanbok. The top is a silk jeogori jacket that wraps across the chest in a diagonal V-shaped neckline, the left panel overlapping, edged by a narrow plain white collar band, bare neck, no shirt collar, no buttons, fastened with a single-loop ribbon."
H = {
    'w': [
        "long straight black hair with a center part, falling over the shoulders",
        "long softly waved black hair parted on the side",
        "long straight black hair with light see-through bangs over the forehead",
        "a sleek black chin-length bob parted on the side",
        "a shoulder-length layered black cut with ends flipped outward",
        "a black C-curl medium hair with full curtain bangs",
        "a sleek high ponytail, the thick long tail falling forward over one shoulder, no loose strands",
        "a low bun with thick soft curtain bangs parted in the middle, no thin loose strands",
        "a short black pixie cut with side-swept fringe",
        "long voluminous curly black perm",
    ],
    'm': [
        "a black dandy cut with a natural straight fringe covering the forehead",
        "black medium hair with a soft center part (gareuma style) falling to the cheekbones",
        "a two-block cut with the top swept up and to the side off the forehead",
        "a thick side-parted fringe swept down over half of the forehead, all its tips curving inward",
        "a short textured crop with a short choppy fringe",
        "a soft black curly perm with fringe",
        "a black wolf cut with longer hair at the nape",
        "a glossy slicked-back undercut",
        "a neat classic side part",
        "shoulder-length black hair tucked behind the ears",
    ],
}
L = {
    'w': [
        "an ivory cable knit sweater",
        "a crisp white collared shirt with the top button open",
        "a tailored black blazer over a white blouse",
        "a mid-blue denim jacket over a white tee",
        "a pale pink women's Korean " + HB,
        "a forest green and white zip-up track jacket",
        "a black turtleneck",
        "a light grey hoodie",
    ],
    'm': [
        "a cream crew-neck knit sweater",
        "a light blue oxford shirt with the top button open",
        "a black suit, white shirt and slim black tie",
        "an indigo denim jacket over a white tee",
        "a pale sky blue men's Korean " + HB,
        "a black and white zip-up track jacket",
        "a charcoal turtleneck",
        "a heather grey hoodie",
    ],
}
HX = {
    'w': [
        "short tight curly perm of a middle-aged woman, above the ears",
        "jaw-length wavy black bob",
        "long black hair half tied up, half down",
        "a long black side braid over one shoulder",
    ],
    'm': ["a short wavy side-parted hairstyle of a middle-aged man", "a voluminous two-block cut with see-through bangs"],
}
HATS = ["a plain black baseball cap", "a beige cotton bucket hat", "a charcoal ribbed knit beanie", "a cream wool beret"]
# 전신: 첫 그림을 보여 주며 옷차림만 바꿔 그려 자세와 크기를 맞춘다. 오려 내기는 body.py
BODY = "Full-length catalog photo from head to shoes, the whole body including both shoes inside the frame with a little empty space above the head and below the shoes. Perfectly frontal, standing upright and straight, head level, arms relaxed at the sides with both hands visible, feet slightly apart. Camera at chest height, no perspective distortion. Large softbox directly behind the camera: flat, even lighting, almost no shadow. Plain light grey paper background. Sharp focus, natural fabric texture."
WHO = {
    'w': "a fictional Korean woman aged 30, slim natural build, hair slicked back flat and tied out of sight behind the head, neck fully visible",
    'm': "a fictional Korean man aged 30, slim natural build, very short neat hair, neck fully visible",
}
WEAR = {
    'w': [
        "a plain white crew-neck t-shirt, straight mid-blue jeans and white sneakers",
        "a cream crew-neck knit sweater, beige wide-leg slacks and beige loafers",
        "a light blue cotton shirt with the top button open, tucked into a long navy A-line skirt below the knee, and navy flat shoes",
        "a tailored black pantsuit with a single-button blazer over a white blouse, and black low-heel pumps",
        "an elegant short-sleeved forest green midi dress reaching mid-calf with a round neckline and a thin belt, and nude low heels",
        "a beige belted trench coat worn closed to below the knee over a white crew-neck top, slim black trousers, black ankle boots and a small brown leather crossbody bag",
        "a traditional Korean hanbok: a pale pink jeogori jacket with a crossed white collar and a long tied ribbon, and a full floor-length soft purple chima skirt, white flower shoes just visible",
        "a forest green and white zip-up track jacket, matching track pants and white running shoes",
        "a light grey hoodie, black wide jogger pants and white chunky sneakers",
        "an indigo denim jacket over a white t-shirt, off-white straight cotton trousers and white canvas sneakers",
        "a cream hip-length puffer jacket zipped halfway over a grey knit, black slim trousers and brown winter boots",
        "a soft lavender buttoned cardigan over a white round-neck top, a long ivory pleated skirt and white flats",
        "an elegant floor-length burgundy evening gown with a modest round neckline and long sleeves, and silver shoes",
        "a red hiking windbreaker jacket, black outdoor trousers and grey hiking boots",
    ],
    'm': [
        "a plain white crew-neck t-shirt, straight dark-blue jeans and white sneakers",
        "a navy crew-neck knit sweater, grey slacks and brown leather loafers",
        "a light blue oxford shirt with the top button open, beige chino trousers and white sneakers",
        "a tailored charcoal suit, white shirt, slim navy tie and black leather oxford shoes",
        "a navy casual blazer over a white t-shirt, light grey slacks and white leather sneakers",
        "a camel wool overcoat to the knee worn open over a black turtleneck, black trousers and black chelsea boots",
        "a traditional Korean men's hanbok: a pale sky blue jeogori jacket with a crossed white collar and a tied ribbon, loose ivory baji trousers gathered at the ankle, and black traditional shoes",
        "a black and white zip-up track jacket, matching track pants and white running shoes",
        "a heather grey hoodie, black jogger pants and white chunky sneakers",
        "an indigo denim jacket over a white t-shirt, black straight trousers and white canvas sneakers",
        "a black hip-length puffer jacket zipped halfway over a grey hoodie, dark jeans and brown winter boots",
        "a forest green short-sleeved polo shirt, beige knee-length shorts and white sneakers",
        "an oatmeal buttoned cardigan over a white t-shirt, brown corduroy trousers, brown suede shoes and a canvas crossbody bag",
        "a black tuxedo with a satin lapel, white dress shirt, black bow tie and black patent shoes",
        "a blue hiking windbreaker jacket, black outdoor trousers and grey hiking boots",
    ],
}
# 새 옷차림(2026-12-24)도 옛 번호 뒤에: wb15, mb16부터. 상표, 로고, 특정 회사의 무늬는 적지 않는다
PLAIN = ", all fabrics plain with no logo, no lettering and no brand pattern"
WEAR['w'] += [
    "an elegant floor-length champagne satin evening gown with a high boat neckline that covers the whole chest, short cap sleeves, a softly draped waist and a flowing A-line skirt whose hem reaches the shoes, and champagne heels" + PLAIN,
    "a spring midi dress in light cotton with a small scattered flower print on ivory, round neckline, short puff sleeves, and beige flats" + PLAIN,
    "a sleeveless summer linen midi dress in pale sage with a round neckline and wide shoulders, and tan leather sandals" + PLAIN,
    "an autumn ribbed knit midi dress in warm caramel with a high round neckline and long sleeves, a slim brown leather belt, and brown knee-high boots" + PLAIN,
    "a winter velvet midi dress in deep emerald with a round neckline and long sleeves, opaque black tights and black pumps" + PLAIN,
    "a floor-length mermaid evening gown in midnight navy covered with fine tiny beads, high round neckline and long sheer-free sleeves, softly flared at the hem, and silver shoes" + PLAIN,
    "a grand ball gown in dusty rose with a satin bodice, a high round neckline, short sleeves and a very full layered tulle skirt to the floor" + PLAIN,
    "an elegant ivory and black tweed two-piece: a collarless cropped jacket with plain buttons and a matching knee-length skirt, and black low-heel pumps" + PLAIN,
    "an ivory silk blouse with a plain burgundy silk scarf tied at the neck, high-waisted camel wide-leg slacks and black pointed flats" + PLAIN,
    "a camel cashmere cape coat to the knee over a cream turtleneck, slim ivory trousers and brown leather boots" + PLAIN,
    "a plain navy classic triangle two-piece swimsuit with full-coverage bottoms, barefoot, like a neutral swimwear catalog photo" + PLAIN,
    "a plain forest green two-piece swimsuit with a wide-strap top and high-waisted full-coverage bottoms, barefoot, like a neutral swimwear catalog photo" + PLAIN,
    "a plain black sports two-piece swimsuit with a racerback crop top and boy-short bottoms, barefoot, like a neutral sportswear catalog photo" + PLAIN,
    "a navy and white long-sleeved zip-up rash guard and matching knee-length swim leggings, barefoot, like a neutral sportswear catalog photo" + PLAIN,
]
WEAR['m'] += [
    "a classic beige double-breasted trench coat to the knee worn open over a cream fine knit and white shirt collar, charcoal wool trousers and dark brown leather derby shoes" + PLAIN,
    "a spring pastel mint casual blazer over a white crew-neck t-shirt, ivory chino trousers and white leather sneakers" + PLAIN,
    "a summer white linen shirt with rolled sleeves and the top button open, beige linen knee-length shorts and tan leather loafers" + PLAIN,
    "a long charcoal wool winter overcoat to below the knee worn open over a grey knit, a thick plain navy scarf around the neck, black trousers and black leather boots" + PLAIN,
    "a deep burgundy velvet tuxedo jacket with a black satin lapel, white dress shirt, black bow tie, black trousers and black patent shoes" + PLAIN,
    "an ivory dinner jacket with a satin shawl lapel, white dress shirt, black bow tie, black trousers and black patent shoes" + PLAIN,
    "a navy three-piece suit with a matching buttoned waistcoat, white shirt, plain silver-grey tie and black leather oxford shoes" + PLAIN,
    "a long black cashmere coat to the knee worn open over a cream turtleneck, light grey wool slacks and black leather shoes" + PLAIN,
    "a navy double-breasted blazer with plain dark buttons over a light blue shirt, cream trousers and brown suede loafers" + PLAIN,
    "a smooth black leather jacket over a charcoal fine knit, dark grey tailored slacks and black leather shoes" + PLAIN,
    "plain navy square-cut swim trunks, bare chest, barefoot, like a neutral swimwear catalog photo" + PLAIN,
    "knee-length teal board shorts, bare chest, barefoot, like a neutral swimwear catalog photo" + PLAIN,
    "plain olive mid-thigh swim shorts, bare chest, barefoot, like a neutral swimwear catalog photo" + PLAIN,
    "a black and grey long-sleeved rash guard and knee-length black swim shorts, barefoot, like a neutral sportswear catalog photo" + PLAIN,
]
KB = "Keep exactly the same person, face, slicked hair, visible neck, standing pose, arm and hand position, body size, framing, camera, flat lighting and plain light grey background. The whole body including both shoes stays inside the frame. Change only the outfit: "
jobs = []
for x, rest in (('w', W), ('m', M)):
    she, ref = 'she' if x == 'w' else 'he', f'{x}1'
    jobs += [(f'{x}{i + 1}', P(x, *v), 700 + i + (100 if x == 'm' else 0), None) for i, v in enumerate([FIRST[x], *rest])]
    jobs += [(f'{x}h{i + 1}', K + f"Change only the hairstyle: {she} now has {v}. Natural dark hair with fine visible strands.", 1000 + i, ref) for i, v in enumerate(H[x] + HX[x])]
    jobs += [(f'{x}c{i + 1}', C + v + ('' if v.endswith('.') else '.'), 1100 + i, ref) for i, v in enumerate(L[x])]
    jobs += [
        (f'{x}t{i + 1}', K + f"Now {she} wears {v}, " + ("long straight black hair falls behind the shoulders." if x == 'w' else "short black hair."), 1300 + i, ref)
        for i, v in enumerate(HATS if x == 'w' else HATS[:3])
    ]
    jobs += [(f'{x}b{i + 1}', KB + v + '.' if i else f'{WHO[x]}, wearing {v}. {BODY}', 2000 + i + (100 if x == 'm' else 0), f'{x}b1' if i else None) for i, v in enumerate(WEAR[x])]
os.makedirs(WORK, exist_ok=True)
path = lambda n: f'{WORK}/{n}.png'
jobs = sorted((j for j in jobs if (not ONLY or j[0] in ONLY) and not os.path.exists(path(j[0]))), key=lambda j: j[3] is not None)
if jobs:
    p = Flux2KleinPipeline.from_pretrained(MODEL, transformer=None, vae=None, torch_dtype=torch.bfloat16)
    with torch.no_grad():
        said = [p.encode_prompt(prompt=j[1], device='cpu')[0] for j in jobs]
    del p
    gc.collect()  # 글 읽는 모델과 그리는 모델을 함께 올리면 메모리가 모자란다
    p = Flux2KleinPipeline.from_pretrained(MODEL, text_encoder=None, tokenizer=None, torch_dtype=torch.bfloat16)
    for (name, _, seed, ref), e in zip(jobs, said):
        tall = name[1] == 'b'
        im = p(
            image=Image.open(path(ref)).convert('RGB').resize((400, 720) if tall else (512, 512), Image.LANCZOS) if ref else None,
            prompt_embeds=e,
            height=1152 if tall else N,
            width=N,
            num_inference_steps=4,
            guidance_scale=1.0,
            generator=torch.Generator().manual_seed(seed),
        ).images[0]
        im.save(path(name))
        print(name, flush=True)
