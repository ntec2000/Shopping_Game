"""v5.1 위키데이터(CC0) 자료로 만드는 문제: 인물 사진·인물 설명·한국 인물·영화·책·명화·도시.
사진은 세상을 떠난 인물의 자유 라이선스 사진만(출처는 public/people/credits.json), 살아 있는 사람은 설명 문제만.
"""
import json, pathlib, collections

CATS = [('person', '인물 사진', '🖼️'), ('who', '세계 인물', '🌐'), ('kwho', '한국 인물', '🇰🇷'), ('whois', '인물 설명', '🧑‍🏫'),
        ('movie', '영화와 감독', '🎞️'), ('book', '책과 작가', '📚'), ('painting', '명화와 화가', '🖌️'), ('city', '세계 도시', '🏙️')]
NO_PHOTO = {'Q302', 'Q9441', 'Q9458'}  # 종교 창시자는 사진 문제에서 뺀다


def josa(w, a, b):
    c = w[-1]
    if '가' <= c <= '힣': return w + (a if (ord(c) - 0xAC00) % 28 else b)
    return w + f'{a}({b})'


def people(Q, R, root):
    d = json.loads((root / 'data/people.json').read_text(encoding='utf-8'))
    P = d['people']
    dc = collections.Counter(r[2] for r in P)
    for r in P:  # 같은 설명이 여럿이면 태어난 해를 붙이고, 그래도 겹치면 설명 문제에서 뺀다
        if dc[r[2]] > 1: r[2] = ''  # 같은 설명이 여럿이면 답이 하나로 정해지지 않으니 뺀다
    dc = collections.Counter(r[2] for r in P)
    P = [r for r in P if r[2] and dc[r[2]] == 1]
    have = {(q[0], q[1], q[2]) for q in Q}
    def push(cat, q, ans, wr, media=None):
        if len(q) > 200 or len(ans) > 80 or any(len(w) > 80 for w in wr): return
        if (cat, q, ans) in have or len({ans, *wr}) != 4: return
        have.add((cat, q, ans)); Q.append([cat, q, ans, *wr] + ([media] if media else []))
    by_kind = collections.defaultdict(list)
    for r in P: by_kind[(r[6], r[7])].append(r)
    import re
    nat = lambda x: x[2].split('의 ')[0] if '의 ' in x[2] else x[2][:4]
    def clash(r, x):  # 오답도 설명에 들어맞을 수 있으면 쓰지 않는다
        if nat(x) != nat(r): return False
        if not re.search(r'\d', r[2]): return True  # 해·대수 없는 설명: 같은 나라 사람은 오답 금지
        return r[3] is None or x[3] is None or abs(x[3] - r[3]) < 3
    def others(r, n=3):
        pool = [x for x in by_kind[(r[6], r[7])] if x[0] != r[0] and not clash(r, x)]
        if len(pool) < 12: pool = [x for x in P if x[7] == r[7] and x[0] != r[0] and not clash(r, x)]
        near = sorted(pool, key=lambda x: abs((x[3] or 1900) - (r[3] or 1900)))[:40]
        return [x[1] for x in R.sample(near, n)]
    for r in P:
        pid, name, desc = r[0], r[1], r[2]
        if r[8] and pid not in NO_PHOTO:
            push('person', f'사진 속 인물은 누구일까요? 힌트: {desc}', name, others(r), f'person:{pid}')
        push('kwho' if r[7] else 'who', f'{desc}. 누구일까요?', name, others(r))
    top = P[:4000]
    for r in top:
        diff = [x for x in top if x[6] != r[6] and x[2] != r[2] and x[0] != r[0]]
        push('whois', f'{josa(r[1], "은", "는")} 어떤 인물일까요?', r[2], [x[2] for x in R.sample(diff, 3)])

    w = json.loads((root / 'data/wikiquiz.json').read_text(encoding='utf-8'))
    def pairq(cat, rows, fmt, limit):
        rows = rows[:limit]
        pool = sorted({x[1] for x in rows})
        for t, a, _ in rows:
            if len(pool) < 8: break
            push(cat, fmt(t), a, R.sample([p for p in pool if p != a], 3))
    pairq('movie', w['films'], lambda t: f'영화 「{t}」의 감독은 누구일까요?', 4000)
    pairq('book', w['works'], lambda t: f'「{t}」을(를) 쓴 작가는 누구일까요?', 2000)
    pairq('painting', w['paint'], lambda t: f'그림 「{t}」을(를) 그린 화가는 누구일까요?', 1000)
    cc = collections.Counter(x[1] for x in w['cities'])
    pairq('city', [x for x in w['cities'] if cc[x[1]] >= 3], lambda t: f'{josa(t, "은", "는")} 어느 나라의 도시일까요?', 4000)
