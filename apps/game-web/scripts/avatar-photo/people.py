"""새 얼굴(w50~, m50~)의 다양성 표. 나이, 나라 배경, 피부색, 얼굴형, 눈, 코, 입을 골고루 나누고 사람마다 비율(bend.py)을 다르게 정한다.
모두 지어낸 사람이다. 실제 사람의 이름, 사진, 작품은 쓰지 않는다. 순서: people.py -> more.py -> marks.mjs -> bend.py -> marks.mjs -> cut.py(시작 50) -> data.mjs -> start.py -> ../avatar-photo-pick.mjs
쓰기: python scripts/avatar-photo/people.py JOBS.json"""
import json, random, sys
import numpy as np

FIRST, COUNT = 50, 75
KEYS = ['eyeS', 'eyeH', 'eyeGap', 'eyeTilt', 'eyeY', 'browY', 'browTilt', 'noseW', 'noseL', 'mouthW', 'lip', 'mouthY', 'jaw', 'chin', 'cheek', 'fore', 'len']
# 피부색은 avatar-photo.ts의 TONES 차례
SKIN = ['very fair', 'fair beige', 'medium beige', 'sun-tanned', 'brown', 'deep brown', 'very dark brown']
AWAY = [('Vietnamese', 2), ('Thai', 3), ('Filipino', 3), ('Indonesian', 4), ('Japanese', 1), ('Chinese', 1), ('Mongolian', 3), ('Uzbek', 2), ('Kazakh', 1), ('Nepali', 4), ('North Indian', 3), ('South Indian', 5), ('Pakistani', 3), ('Sri Lankan', 5), ('Nigerian', 6), ('Ghanaian', 6), ('Ethiopian', 5), ('Egyptian', 3), ('Turkish', 2), ('Iranian', 2), ('Russian', 0), ('German', 0), ('Italian', 1), ('Irish', 0), ('Brazilian', 4), ('Mexican', 3), ('Peruvian', 4)]
JOBS = {
    'w': 'pastry cook,volleyball player,bookshop owner,market vendor,ballet dancer,taxi driver,florist,judo coach,school nurse,haenyeo diver,bus driver,painter,hairdresser,farmer,librarian,swimmer,baker,cellist,mail carrier,rock climber,tailor,chemistry teacher,wrestler,cafe owner,photographer,cook,gardener,runner,office clerk,potter,cleaner,architect,singer,hiker,pharmacist',
    'm': 'pastry cook,truck driver,bookshop owner,fisherman,dancer,taxi driver,florist,judo coach,school nurse,diver,bus driver,painter,hairdresser,farmer,librarian,swimmer,baker,cellist,mail carrier,rock climber,tailor,chemistry teacher,wrestler,cafe owner,photographer,cook,gardener,runner,office clerk,carpenter,plumber,architect,singer,hiker,pharmacist',
}
BUILD = ['slim', 'chubby', 'average-built', 'stocky', 'bony thin', 'athletic', 'plump', 'tall and lean', 'broad-shouldered', 'very heavy']
SHAPE = ['a full-moon round face', 'a long rectangular face', 'a small narrow face with a sharp chin', 'a broad square face with a big jaw', 'a heart-shaped face with a wide forehead', 'a flat wide face with broad cheekbones', 'a long bony face with hollow cheeks', 'a smooth egg-shaped face', 'a pear-shaped face with heavy lower cheeks', 'a diamond face with sharp cheekbones', 'a short face with a tiny chin', 'a long horse-like face with a strong chin']
EYES = ['tiny crescent eyes with puffy lids', 'enormous round eyes', 'long narrow eyes', 'deep-set heavy-lidded eyes', 'droopy puppy-like eyes', 'upturned cat-like eyes', 'small bead-like round eyes', 'large almond eyes', 'sleepy half-closed eyes', 'small triangular hooded eyes', 'wide-set clear eyes']
NOSE = ['a small flat button nose', 'a big wide fleshy nose', 'a long thin nose', 'a high hooked nose', 'a short upturned nose', 'a bulbous round-tipped nose', 'a broad low-bridged nose', 'a straight strong nose', 'a slightly crooked nose']
MOUTH = ['a tiny mouth', 'very full thick lips', 'a wide thin mouth', 'thin flat lips', 'a thick lower lip', 'plump heart-shaped lips', 'a wide full mouth', 'medium lips with downturned corners']
BROW = ['thick bushy eyebrows', 'faint sparse eyebrows', 'thin arched eyebrows', 'straight flat eyebrows', 'short eyebrows', 'dark angled eyebrows', 'long soft eyebrows']
MARK = ['', '', '', 'light freckles', '', 'dimples', '', 'ears that stick out', '', 'a high forehead', '', 'rosy cheeks']
HAIR = {
    'w': 'hair pulled back flat and tied out of sight behind the head, forehead and both ears visible, nothing beside the neck',
    'm': 'very short buzz cut, forehead and both ears visible, smooth clean-shaven upper lip and chin',
}


# 처음 그림에서 눈이 거의 감겨서 다시 그린 사람
OPEN = {'w81', 'w118', 'm61', 'm85', 'm97', 'm120'}


def spread(rng, items, n):
    """목록을 골고루 되풀이해 섞는다"""
    out = []
    while len(out) < n:
        a = list(items)
        rng.shuffle(a)
        out += a
    return out[:n]


def ratios(rng, n, tries=400):
    """서로 가장 멀리 떨어진 비율을 하나씩 더한다"""
    out = []
    for _ in range(n):
        c = rng.choice([-1, -0.65, -0.3, 0.3, 0.65, 1], (tries, len(KEYS)))
        out.append(c[np.argmax(np.abs(c[:, None] - np.array(out)[None]).mean(-1).min(1))] if out else c[0])
    return np.array(out)


def table():
    rows = []
    for x in 'wm':
        r = random.Random(100 if x == 'w' else 200)
        away = [(b, s) for b, s in AWAY]
        home = [('Korean', s) for s in spread(r, [0, 1, 1, 2, 2, 3], COUNT - len(away))]
        who = home + away
        r.shuffle(who)
        ages = [r.randint(21, 29) for _ in range(24)] + [r.randint(30, 39) for _ in range(20)] + [r.randint(40, 49) for _ in range(13)] + [r.randint(50, 59) for _ in range(10)] + [r.randint(60, 69) for _ in range(8)]
        r.shuffle(ages)
        cols = [spread(r, v, COUNT) for v in (JOBS[x].split(','), BUILD, SHAPE, EYES, NOSE, MOUTH, BROW, MARK)]
        z = ratios(np.random.default_rng(7 if x == 'w' else 8), COUNT)
        for i, ((home_, skin), age, job, build, shape, eyes, nose, mouth, brow, mark) in enumerate(zip(who, ages, *cols)):
            rows.append(dict(id=f'{x}{FIRST + i}', x=x, age=age, home=home_, skin=skin, job=job, build=build, shape=shape, eyes=eyes, nose=nose, mouth=mouth, brow=brow, mark=mark, z=dict(zip(KEYS, map(float, z[i])))))
    return rows


def prompt(p):
    eyes = 'small soft almond eyes, both eyes clearly open and awake' if p['id'] in OPEN else p['eyes']
    who, her = ('woman', 'Her') if p['x'] == 'w' else ('man', 'His')
    old = '' if p['age'] < 40 else ', fine lines around the eyes' if p['age'] < 50 else ', visible wrinkles and smile lines' if p['age'] < 60 else ', deep wrinkles and greying hair'
    return (
        f"Amateur documentary photo of a fictional ordinary person, not a model. A {p['age']}-year-old {p['home']} {who}, {'an' if p['build'][0] in 'a' else 'a'} {p['build']} {p['job']}: {p['shape']}, {eyes}, {p['nose']}, {p['mouth']}, {p['brow']}, {SKIN[p['skin']]} skin{', ' + p['mark'] if p['mark'] else ''}{old}. "
        f"{her} {HAIR[p['x']]}. Calm pleasant look, relaxed forehead, lips gently closed. Perfectly frontal head-and-shoulders photo, head upright and centered, looking straight at the camera, white crew-neck t-shirt, flat even shadowless light, plain light grey background, sharp focus, natural skin texture."
    )


if __name__ == '__main__':
    T = table()
    json.dump({p['id']: [prompt(p), 31000 + i * 13 + 5 * (p['id'] in OPEN), None] for i, p in enumerate(T)}, open(sys.argv[1], 'w'))
    print(len(T), prompt(T[0]))
