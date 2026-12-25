import '../fortune.css';
import { emoji3d } from '../ui/emoji3d.ts';
import { flipCards } from '../ui/flip-cards.ts';
/** 운세 메뉴: 사주·토정비결·궁합·성명학·주역·별자리·타로·꿈해몽·탄생석 (모두 기기 안에서 계산, 재미로 보는 풀이) */
import { h, prefersReducedMotion, set, toast, tr } from '../ui/dom.ts';
import { play as sfx } from '../ui/sfx.ts';
import { adviceFor, GUA_EASY, GUA_TEXT, LINE_MEANING, lineName, TOPICS, trigrams, type Topic } from '../fortune/iching.ts';
import type { Page } from '../ui/shell.ts';
import { EL_INFO, fnv, kstYmd, starSign, CAREFUL, GUA, type El } from '../fortune/calc.ts';
import { castGua, GUA_BITS, DAY_MASTER, EL_LESS, EL_MORE, fourPillars, gunghap, tojeong } from '../fortune/saju.ts';
import { birthForm, birthText, KEY2, readProfile, saveProfile, toLunar, type Profile } from '../fortune/profile.ts';
import { candidates, flow, soundEl, suri, yinYang } from '../fortune/name.ts';
import { savedDay, shuffle, SPREADS, yesNo, type Pick } from '../fortune/cards.ts';
import { SIGN_INFO, STAR_DAY, STAR_ITEM, TAROT } from '../fortune/tarot.ts';
import { actBtn } from '../talk/session.ts';
import { birthView } from './birth.ts';
import { dreamView } from './dream.ts';
import { claimFortune, FORTUNE_MENU, fortuneMenu } from './fortune.ts';

const ELS: El[] = ['목', '화', '토', '금', '수'];
const rand = (n: number) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]! % n; };
const elChip = (e: El) => h('span', { class: `el el--${ELS.indexOf(e)}` }, `${EL_INFO[e].name}(${e})`);

export function fortuneSubPage(kind: string): Page {
  const item = FORTUNE_MENU.find((x) => x[0] === kind)!;
  const el = h('div', { class: 'ft' });
  const head = () => h('section', { class: 'ft-today ft-today--sub' }, h('span', { class: 'ft-fun' }, '재미로 보는 운세'),
    h('h2', {}, item[2]), h('p', {}, item[3]));
  const need = (title: string, then: () => void) => {
    const p = readProfile();
    if (p) return null;
    return birthForm({ id: 'fm', title, button: '풀이 보기', onSave: (np) => { saveProfile(np); then(); } });
  };
  const meLine = (p: Profile, redo: () => void) => h('p', { class: 'ft-birth' }, `내 생일: ${birthText(p)} `,
    h('button', { class: 'link', type: 'button', onclick: () => { saveProfile(null); redo(); } }, '바꾸기'));

  function render() {
    const body = ({ saju, tojeong: tj, match, name, iching, star, tarot, dream: () => dreamView(rand, () => void claimFortune()), birth: () => birthView(() => void claimFortune()) } as Record<string, () => Node>)[kind]!();
    el.replaceChildren(head(), body, fortuneMenu(kind), // 고른 운세를 바로 하도록 메뉴는 아래에 둔다
      kind === 'dream' || kind === 'birth' ? '' : h('p', { class: 'notice' }, '간지·절기·괘·별자리는 달력으로 계산하고, 풀이는 재미로 쓴 문장이에요. 생일과 이름은 이 기기에만 저장되고 서버로 보내지 않아요.'));
  }

  function saju(): Node {
    const p = readProfile();
    if (!p) return need('사주를 볼 생일을 알려 주세요', render)!;
    const r = fourPillars(p.y, p.m, p.d, p.hour ?? -1);
    const dm = DAY_MASTER[r.dayStem]!;
    const max = ELS.reduce((a, e) => (r.count[e] > r.count[a] ? e : a)), min = ELS.reduce((a, e) => (r.count[e] < r.count[a] ? e : a));
    const total = ELS.reduce((t, e) => t + r.count[e], 0);
    void claimFortune();
    return h('div', {},
      h('section', { class: 'sheet' }, meLine(p, render),
        h('div', { class: 'sj-grid', role: 'table', 'aria-label': '사주 네 기둥' },
          ...[...r.pillars].reverse().map((x) => h('div', { class: 'sj-col', role: 'row' },
            h('small', { role: 'cell' }, x.label),
            h('b', { class: `sj-c el--${ELS.indexOf(x.els[0])}`, role: 'cell', 'aria-label': `${x.ko[0]} ${x.els[0]}` }, x.hanja[0]!, h('i', {}, x.ko[0]!)),
            h('b', { class: `sj-c el--${ELS.indexOf(x.els[1])}`, role: 'cell', 'aria-label': `${x.ko[1]} ${x.els[1]}` }, x.hanja[1]!, h('i', {}, x.ko[1]!))))),
        p.hour === undefined || p.hour < 0 ? h('p', { class: 'muted' }, '태어난 시를 모르면 세 기둥으로 풀어요.') : null,
        h('ul', { class: 'sj-bar', 'aria-label': '오행 분포' }, ...ELS.map((e) => {
          const bar = h('span', { class: `sj-bar__fill el--${ELS.indexOf(e)}` });
          bar.style.width = `${Math.round((r.count[e] / total) * 100)}%`;
          return h('li', {}, h('b', {}, `${EL_INFO[e].name}`), h('span', { class: 'sj-bar__track' }, bar), h('span', { class: 'num' }, `${r.count[e]}`));
        }))),
      h('section', { class: 'sheet' },
        h('div', { class: 'sheet__head' }, h('h2', {}, `나를 뜻하는 글자: ${dm[0]} (${dm[1]})`)), h('p', {}, dm[2]),
        h('h3', { class: 'ft-h3' }, '많은 기운'), h('p', {}, elChip(max), ' ', EL_MORE[max]),
        h('h3', { class: 'ft-h3' }, r.count[min] === 0 ? '없는 기운' : '적은 기운'), h('p', {}, elChip(min), ' ', EL_LESS[min]),
        h('p', { class: 'muted' }, `${r.animal}띠 · 월주는 절기 경계를 해마다 같은 날로 어림해서 하루 차이가 날 수 있어요.`)));
  }

  function tj(): Node {
    const p = readProfile();
    if (!p) return need('토정비결을 볼 생일을 알려 주세요', render)!;
    const box = h('div', {}, h('p', { class: 'muted' }, '풀이를 만드는 중이에요…'));
    const [year] = kstYmd(new Date());
    void toLunar(p).then((l) => {
      const t = tojeong(l, year);
      box.replaceChildren(
        h('section', { class: 'sheet' }, meLine(p, render),
          h('div', { class: 'tj-code' }, h('small', {}, `${year}년 · 세는나이 ${t.age}살 · 괘 번호`), h('b', { class: 'num' }, String(t.code))),
          h('h3', { class: 'ft-h3' }, t.title), h('p', {}, t.body)),
        h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '열두 달 풀이')),
          h('ol', { class: 'tj-months' }, ...t.months.map((s, i) => h('li', {}, h('b', {}, `${i + 1}월`), h('span', {}, s))))));
      void claimFortune();
    });
    return box;
  }

  function match(): Node {
    const me = readProfile();
    if (!me) return need('먼저 내 생일을 알려 주세요', render)!;
    const pt = readProfile(KEY2);
    if (!pt) return h('div', {}, h('section', { class: 'sheet' }, meLine(me, render)),
      birthForm({ id: 'fp', title: '상대의 생일', button: '궁합 보기', onSave: (np) => { saveProfile(np, KEY2); render(); } }));
    const a = fourPillars(me.y, me.m, me.d, -1), b = fourPillars(pt.y, pt.m, pt.d, -1);
    const r = gunghap({ yb: a.yearBranch, ds: a.dayStem, sign: starSign(me.m, me.d).name }, { yb: b.yearBranch, ds: b.dayStem, sign: starSign(pt.m, pt.d).name });
    const ring = h('div', { class: 'gh-ring', role: 'img', 'aria-label': `궁합 점수 ${r.score}점` }, h('b', { class: 'num' }, String(r.score)), h('small', {}, '점'));
    ring.style.setProperty('--p', `${r.score}`);
    void claimFortune();
    return h('section', { class: 'sheet' }, meLine(me, render),
      h('p', { class: 'ft-birth' }, `상대 생일: ${birthText(pt)} `, h('button', { class: 'link', type: 'button', onclick: () => { saveProfile(null, KEY2); render(); } }, '바꾸기')),
      h('div', { class: 'gh-top' }, ring, h('h3', {}, r.title)),
      h('ul', { class: 'gh-notes' }, ...r.notes.map((n) => h('li', { class: n.s < 0 ? 'is-low' : '' }, h('b', {}, n.k), h('span', {}, n.v)))));
  }

  function name(): Node {
    const KEYN = 'kkb-fortune-name';
    let saved: { sur: string; given: string; pick: Record<number, string> } | null = null;
    try { saved = JSON.parse(localStorage.getItem(KEYN) ?? 'null'); } catch { /* 무시 */ }
    const sur = h('input', { class: 'input', maxlength: 2, placeholder: '성 (예: 김)', 'aria-label': '성', value: saved?.sur ?? '' });
    const given = h('input', { class: 'input', maxlength: 3, placeholder: '이름 (예: 민준)', 'aria-label': '이름', value: saved?.given ?? '' });
    const pickBox = h('div', {}), out = h('div', {});
    let pick: Record<number, string> = saved?.pick ?? {};
    const valid = (s: string) => /^[가-힣]+$/.test(s);
    const save = () => { try { localStorage.setItem(KEYN, JSON.stringify({ sur: sur.value, given: given.value, pick })); } catch { /* 무시 */ } };
    async function draw() {
      const all = sur.value.trim() + given.value.trim(), ns = sur.value.trim().length;
      if (!valid(sur.value.trim()) || !valid(given.value.trim())) { pickBox.replaceChildren(); out.replaceChildren(); return; }
      const lists = await Promise.all([...all].map((c) => candidates(c)));
      pickBox.replaceChildren(...[...all].map((c, i) => {
        const list = lists[i]!;
        return h('details', { class: 'nm-pick', open: !pick[i] },
          h('summary', {}, h('b', {}, c), ' ', pick[i] ? h('span', {}, h('span', { class: 'nm-hj' }, pick[i]![0]!), h('small', { class: 'muted num' }, ` ${pick[i]!.slice(1)}획`)) : h('span', { class: 'muted' }, list.length ? '한자 고르기' : '고를 한자가 없어요')),
          h('div', { class: 'nm-list' }, ...list.map((x) => h('button', { type: 'button', class: 'nm-btn', 'aria-pressed': String(pick[i] === x.ch + x.strokes),
            onclick: () => { pick[i] = x.ch + x.strokes; save(); void draw(); } }, h('b', {}, x.ch), h('small', { class: 'num' }, `${x.strokes}획`)))));
      }));
      const els = [...all].map((c) => soundEl(c)!).filter(Boolean);
      const fl = flow(els);
      const parts: Node[] = [h('h3', { class: 'ft-h3' }, '소리 오행 (발음)'),
        h('p', { class: 'nm-flow' }, ...els.flatMap((e, i) => [elChip(e), i < els.length - 1 ? h('span', { class: 'nm-arrow', 'aria-label': fl.steps[i] === 'gen' ? '상생' : fl.steps[i] === 'ctrl' ? '상극' : '같음' }, fl.steps[i] === 'gen' ? '＋' : fl.steps[i] === 'ctrl' ? '−' : '＝') : ''])),
        h('p', {}, fl.text)];
      const strokes = [...all].map((_, i) => (pick[i] ? +pick[i]!.slice(1) : 0));
      if (strokes.every((n) => n > 0)) {
        const g = suri(strokes.slice(0, ns), strokes.slice(ns)), yy = yinYang(strokes);
        parts.push(h('h3', { class: 'ft-h3' }, '획수 풀이 (원형이정 4격)'),
          h('ul', { class: 'nm-geok' }, ...g.map((x) => h('li', { class: x.good ? 'is-good' : 'is-low' }, h('b', {}, x.k), h('span', { class: 'num' }, `${x.n}수`), h('em', {}, x.good ? '좋은 수' : '조심 수'), h('small', {}, x.about)))),
          h('h3', { class: 'ft-h3' }, '음양 (획수 홀짝)'), h('p', {}, yy.marks.join(' · '), ' — ', yy.text));
        const good = g.filter((x) => x.good).length;
        parts.unshift(h('div', { class: 'gh-top' }, h('h3', {}, good >= 4 ? '네 격이 모두 좋은 수예요' : good >= 3 ? '대체로 좋은 수예요' : '조심 수가 섞여 있어요')));
        void claimFortune();
      } else parts.push(h('p', { class: 'muted' }, '글자마다 한자를 고르면 획수 풀이가 나와요.'));
      out.replaceChildren(h('section', { class: 'sheet' }, ...parts));
    }
    const onInput = () => { pick = {}; save(); void draw(); };
    sur.addEventListener('change', onInput); given.addEventListener('change', onInput);
    void draw();
    return h('div', {},
      h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '이름 넣기')), h('div', { class: 'nm-in' }, sur, given),
        h('p', { class: 'muted' }, '한글로 쓰고, 글자마다 한자를 고르세요. 획수는 부수를 본디 글자로 세는 원획이에요.'), pickBox),
      out);
  }

  function iching(): Node {
    const lines: number[] = []; let topic: Topic = 'etc';
    const stage = h('div', { class: 'ic-stage' }, h('span', { class: 'ic-ready', 'aria-hidden': 'true' }, emoji3d('🪙', 44), emoji3d('🪙', 52), emoji3d('🪙', 44))); // 던지기 전: 빈 상자 대신 동전 세 개
    const coins = h('p', { class: 'ic-coins', 'aria-live': 'polite' });
    const res = h('div', {}), book = h('div', {});
    const btn = h('button', { class: 'btn btn--block', type: 'button' }, '동전 세 개 던지기 (1/6)');
    const lineEl = (v: number) => h('li', { class: `ic-line ${v === 7 || v === 9 ? 'is-yang' : 'is-yin'}${v === 6 || v === 9 ? ' is-moving' : ''}` }, h('span', {}), h('span', {}));
    const pills = h('div', { class: 'pc-pills', role: 'group', 'aria-label': '무엇이 궁금한가요' });
    const drawPills = () => set(pills, ...TOPICS.map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(k === topic), onclick: () => { topic = k; drawPills(); } }, n)));
    drawPills();
    const guaPic = (no: number) => h('ol', { class: 'ic-gua ic-gua--sm', reversed: true, 'aria-hidden': 'true' }, ...[...GUA_BITS[no - 1]!].reverse().map((b) => lineEl(b === '1' ? 7 : 8)));
    const guaHead = (no: number) => { const t = trigrams(no), [hz, text] = GUA_TEXT[no - 1]!; return [h('small', {}, `${no}번 괘 · ${t.upper[0]} 위 ${t.upper[2]}(${t.upper[1]}) · ${t.lower[0]} 아래 ${t.lower[2]}(${t.lower[1]})`), h('h3', {}, `${GUA[no - 1]![0]} `, h('span', { lang: 'zh-Hant' }, hz)), h('p', { class: 'ic-han', lang: 'zh-Hant' }, text), h('p', {}, tr(GUA_EASY[no - 1]!))]; };
    const SAVE = 'kkb-iching';
    const saved = (): { at: number; no: number; moving: number[]; topic: Topic }[] => { try { const v = JSON.parse(localStorage.getItem(SAVE) ?? '[]'); return Array.isArray(v) ? v.slice(0, 30) : []; } catch { return []; } };
    btn.addEventListener('click', () => {
      if (lines.length >= 6) { lines.length = 0; res.replaceChildren(); }
      const c = [rand(2), rand(2), rand(2)]; // 앞면=3, 뒷면=2
      const v = c.reduce((t, x) => t + (x ? 3 : 2), 0);
      lines.push(v); sfx('flip');
      coins.replaceChildren(...c.map((x) => h('span', { class: 'ic-coin', 'aria-hidden': 'true' }, x ? '앞' : '뒤')), ' ', tr(`→ ${v === 9 ? '노양(변함)' : v === 7 ? '양' : v === 8 ? '음' : '노음(변함)'}`));
      stage.replaceChildren(h('ol', { class: 'ic-gua', reversed: true }, ...[...lines].reverse().map(lineEl)), h('p', { class: 'muted ic-step' }, tr(`아래에서 ${lines.length}번째 효가 놓였어요`)));
      btn.textContent = tr(lines.length < 6 ? `동전 세 개 던지기 (${lines.length + 1}/6)` : '처음부터 다시 던지기');
      if (lines.length === 6) {
        const g = castGua(lines), q = TOPICS.find((x) => x[0] === topic)![1];
        const share = async () => { const text = `${tr('재미로 보는 주역')}: ${g.no}. ${GUA[g.no - 1]![0]}(${GUA_TEXT[g.no - 1]![0]}) — ${tr(GUA_EASY[g.no - 1]!)}`; try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('풀이를 복사했어요.'); } } catch { /* 닫음 */ } };
        res.replaceChildren(h('section', { class: `sheet ft-card ic-res${CAREFUL.has(g.no) ? ' is-careful' : ''}` }, guaPic(g.no), ...guaHead(g.no),
          g.moving.length ? h('div', {}, h('h4', {}, '변하는 효'), ...g.moving.map((pos) => h('p', {}, h('b', { lang: 'zh-Hant' }, lineName(g.no, pos)), ` ${tr(`아래에서 ${pos}번째`)} · `, tr(LINE_MEANING[pos - 1]!)))) : h('p', { class: 'muted' }, '변하는 효가 없어요. 지금 흐름이 그대로 이어져요.'),
          g.changed ? h('div', {}, h('h4', {}, '앞으로의 흐름 (변괘)'), h('p', {}, h('b', {}, `${g.changed.no}. ${g.changed.name} `), h('span', { lang: 'zh-Hant' }, GUA_TEXT[g.changed.no - 1]![0]), ` — ${tr(GUA_EASY[g.changed.no - 1]!)}`)) : null,
          h('div', { class: 'ic-advice' }, h('h4', {}, tr(`${q}에 대한 조언`)), h('p', {}, tr(adviceFor(topic, g.no)))),
          h('p', { class: 'muted' }, '재미로 보는 풀이예요. 중요한 결정은 스스로 판단하고, 건강은 전문가와 상의하세요.'),
          h('div', { class: 'ml-qty' }, h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: () => { try { localStorage.setItem(SAVE, JSON.stringify([{ at: Date.now(), no: g.no, moving: g.moving, topic }, ...saved()].slice(0, 30))); toast('저장했어요.'); drawBook(); } catch { toast('저장하지 못했어요.', 'err'); } } }, '저장'),
            h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: () => void share() }, '공유'))));
        sfx('win'); void claimFortune();
      }
    });
    const drawBook = () => { const mine = saved(); set(book,
      mine.length ? h('details', { class: 'sheet' }, h('summary', {}, tr(`저장한 풀이 ${mine.length}개`)), h('ul', { class: 'talk-list' }, ...mine.map((x) => h('li', {}, `${new Date(x.at).toLocaleDateString()} · ${tr(TOPICS.find((t) => t[0] === x.topic)?.[1] ?? '')} · ${x.no}. ${GUA[x.no - 1]![0]}${x.moving.length ? ` (${x.moving.map((m) => lineName(x.no, m)).join(', ')})` : ''}`)))) : null,
      h('details', { class: 'sheet' }, h('summary', {}, '64괘 사전'), h('ul', { class: 'ic-dict' }, ...GUA.map((_, i) => h('li', {}, h('details', {}, h('summary', {}, `${i + 1}. ${GUA[i]![0]} `, h('span', { lang: 'zh-Hant' }, GUA_TEXT[i]![0])), guaPic(i + 1), ...guaHead(i + 1))))))); };
    drawBook();
    return h('section', { class: 'sheet ic' },
      h('p', { class: 'muted' }, '무엇이 궁금한지 고르고, 그 일을 떠올리며 동전을 여섯 번 던지세요. 아래 효부터 쌓여요.'), pills,
      stage, coins, btn, res, book);
  }

  function star(): Node {
    const p = readProfile();
    const mine = p ? starSign(p.m, p.d).name : null;
    const [y, m, d] = kstYmd(new Date());
    const day = `${y}-${m}-${d}`;
    const card = (s: (typeof SIGN_INFO)[number]) => {
      const k = fnv(`star:${day}:${s[0]}`);
      return h('li', { class: `st-card${s[0] === mine ? ' is-me' : ''}` },
        h('span', { class: 'st-sym', 'aria-hidden': 'true' }, s[1]), h('b', {}, s[0]), h('small', { class: 'num' }, `${s[2]} · ${s[3]}`),
        h('p', {}, STAR_DAY[k % STAR_DAY.length]!), h('small', {}, `행운의 물건: ${STAR_ITEM[(k >>> 8) % STAR_ITEM.length]!}`));
    };
    if (p) void claimFortune();
    const list = [...SIGN_INFO].sort((a, b) => (a[0] === mine ? -1 : b[0] === mine ? 1 : 0));
    return h('section', { class: 'sheet' },
      mine ? h('p', { class: 'ft-birth' }, `내 별자리: ${mine}`) : h('p', { class: 'muted' }, h('a', { href: '#/fortune' }, '오늘의 운세'), '에서 생일을 넣으면 내 별자리가 맨 위에 나와요.'),
      h('ul', { class: 'st-list' }, ...list.map(card)));
  }

  function tarot(): Node {
    const KEY = 'kkb-tarot-day', today = kstYmd(new Date()).join('-'), tabs = h('div', { class: 'pc-pills', role: 'group', 'aria-label': '펼치기 방식' }), box = h('div', {}); let now: (typeof SPREADS)[number] = SPREADS[0];
    const src = (p: Pick) => `./tarot/tarot-${String(p.i).padStart(2, '0')}.webp`;
    const nameOf = (p: Pick) => `${TAROT[p.i]![1]}${p.rev ? ' (역)' : ''}`, textOf = (p: Pick) => TAROT[p.i]![p.rev ? 5 : 4]!;
    /** 고른 카드를 뒷면으로 놓고 하나씩 눌러 뒤집는다. open이면 오늘 이미 본 카드 */
    const lay = (got: Pick[], open = false) => {
      const kind = now, notes = got.map((p, k) => h('li', { class: p.rev ? 'is-low' : '', hidden: !open }, h('b', {}, `${kind.slots[k]!} · ${nameOf(p)}`), h('span', {}, textOf(p)))), end = h('div', { class: 'rc-end' });
      const say = h('p', { role: 'status', class: 'rc-say' }, '카드를 눌러 뒤집어 보세요.');
      const row = flipCards(got.map((p, k) => ({ slot: kind.slots[k]!, name: nameOf(p), cls: p.rev ? 'is-rev' : '', front: [h('img', { class: 'tr-img', src: src(p), alt: '', decoding: 'async' }), h('b', {}, TAROT[p.i]![1])] })), {
        open, onOpen: (k) => { notes[k]!.hidden = false; },
        onAll: () => {
          if (kind.id === 'yes') say.replaceWith(h('p', { class: 'tr-answer', role: 'status' }, yesNo(got[0]!))); else say.remove();
          end.append(actBtn('결과 카드 만들기', 'btn--block', async () => (await import('../fortune/result-card.ts')).openResult({ kind: `타로 · ${kind.name}`, title: kind.id === 'yes' ? yesNo(got[0]!) : got.length === 1 ? textOf(got[0]!) : got.map((p) => tr(TAROT[p.i]![1])).join(', '),
            cards: got.map((p, k) => ({ src: src(p), rev: p.rev, name: got.length === 1 ? nameOf(p) : `${kind.slots[k]!} · ${nameOf(p)}`, text: textOf(p) })) })),
            kind.id === 'day' ? h('p', { class: 'muted' }, '내일 새 카드를 뽑을 수 있어요.') : h('button', { class: 'btn btn--line btn--block', type: 'button', onclick: deal }, '다시 뽑기'));
          void claimFortune();
        } });
      box.replaceChildren(row, say, h('ul', { class: 'gh-notes' }, ...notes), end);
      if (!open) row.querySelector('button')!.focus({ preventScroll: true });
    };
    function deal() {
      const old = now.id === 'day' ? savedDay(localStorage.getItem(KEY), today) : null; if (old) { lay([old], true); return; }
      const got: Pick[] = [], say = h('p', { role: 'status', class: 'rc-say' }, `${now.slots.length}장을 고르세요.`), fan = h('div', { class: 'tr-fan', role: 'group', 'aria-label': '뒤집힌 카드 22장' });
      const mix = h('button', { class: 'btn btn--line btn--block', type: 'button', onclick: () => spread() }, '카드 섞기');
      const spread = () => {
        fan.replaceChildren(...shuffle(rand).map((p, k) => { const b = h('button', { type: 'button', 'aria-label': `${k + 1}번째 카드`, style: `--k:${(k % 11) - 5}` }, '✦'); b.addEventListener('click', () => {
          if (b.disabled || got.length >= now.slots.length) return; b.disabled = true; mix.disabled = true; sfx('flip'); got.push(p); say.textContent = tr(`${now.slots.length - got.length}장 남았어요.`);
          if (got.length < now.slots.length) return;
          if (now.id === 'day') try { localStorage.setItem(KEY, JSON.stringify({ day: today, ...p })); } catch { /* 저장을 못 하면 다시 뽑을 수 있다 */ }
          lay(got);
        }); return b; }));
        gather();
      };
      /** 가운데로 모였다가 다시 펼쳐진다 */
      const gather = () => {
        if (!fan.isConnected || prefersReducedMotion()) return; sfx('whoosh');
        const f = fan.getBoundingClientRect(); [...fan.children].forEach((b, k) => { const r = b.getBoundingClientRect(), x = f.x + f.width / 2 - r.x - r.width / 2, y = f.y + f.height / 2 - r.y - r.height / 2;
          b.animate([{ transform: `translate(${x}px, ${y}px) rotate(${(k % 5) * 3 - 6}deg)` }, { transform: getComputedStyle(b).transform }], { duration: 420, delay: 80 + k * 14, easing: 'cubic-bezier(.23, 1, .32, 1)', fill: 'backwards' }); });
      };
      box.replaceChildren(h('p', { class: 'muted' }, now.ask), fan, say, mix); spread();
    }
    const paint = () => { tabs.replaceChildren(...SPREADS.map((x) => h('button', { type: 'button', 'aria-pressed': String(x === now), onclick: () => { now = x; paint(); } }, x.name))); deal(); };
    paint();
    return h('section', { class: 'sheet' }, tabs, box, h('p', { class: 'tr-credit' }, '재미로 보는 풀이예요. 카드 그림: 라이더-웨이트 타로(1909, 파멜라 콜먼 스미스), 퍼블릭 도메인 · 위키미디어 공용'));
  }

  render();
  return { el, title: item[2] };
}
