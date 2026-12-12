import { h, toast } from '../ui/dom.ts';
import { haptic } from '../bridge.ts';
import type { Page } from '../ui/shell.ts';
import { MAX, ballTone, draw, pickLine, rank } from '../lotto/lotto.ts';

/** 재미용 번호 뽑기 — 로또 6/45 규칙, 포인트·돈과 무관 (기기 안에서만 동작) */
export function lottoPage(): Page {
  type Mark = 0 | 1 | 2; // 0 없음, 1 고정, 2 제외
  const marks = new Array<Mark>(MAX + 1).fill(0);
  let lines: number[][] = [];
  const ball = (n: number, extra = '') => h('span', { class: `lball lball--${ballTone(n)} ${extra}`.trim() }, n);
  const lineEl = (l: number[], tag: string, res?: string) => h('li', { class: 'lline' }, h('b', { class: 'lline__tag' }, tag), h('span', { class: 'lline__balls' }, ...l.map((n) => ball(n))), res ? h('span', { class: 'lline__res' }, res) : null);

  const out = h('ol', { class: 'llines', 'aria-live': 'polite' });
  const drawBox = h('div', { class: 'ldraw', hidden: true });
  const count = h('select', { class: 'lcount', 'aria-label': '줄 수' }, ...[1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: n === 5 }, `${n}줄`)));
  const fixed = () => marks.flatMap((m, n) => m === 1 ? [n] : []), excl = () => marks.flatMap((m, n) => m === 2 ? [n] : []);

  const grid = h('div', { class: 'lgrid', role: 'group', 'aria-label': '번호 고정·제외 (누를 때마다 고정 → 제외 → 해제)' },
    ...Array.from({ length: MAX }, (_, i) => {
      const n = i + 1, b = h('button', { type: 'button', class: 'lcell', 'aria-pressed': 'false' }, n);
      b.addEventListener('click', () => {
        const next = ((marks[n]! + 1) % 3) as Mark;
        if (next === 1 && fixed().length >= 5) { marks[n] = 2; toast('고정은 5개까지예요. 제외로 바꿨어요'); } else marks[n] = next;
        b.dataset.mark = ['', 'fix', 'ex'][marks[n]!]!; b.setAttribute('aria-pressed', String(marks[n] !== 0));
        b.setAttribute('aria-label', `${n}번 ${['선택 안 함', '고정', '제외'][marks[n]!]}`);
      });
      return b;
    }));

  const render = (res?: (string | undefined)[]) => out.replaceChildren(...lines.map((l, i) => lineEl(l, 'ABCDE'[i]!, res?.[i])));
  const gen = () => {
    try { lines = Array.from({ length: Number(count.value) }, () => pickLine(fixed(), excl())); }
    catch (e) { toast((e as Error).message, 'err'); return; }
    drawBox.hidden = true; render(); haptic('light', false); testBtn.disabled = false; copyBtn.disabled = false;
  };
  const tryDraw = () => {
    const d = draw();
    drawBox.replaceChildren(h('p', { class: 'muted' }, '가상 추첨 결과 (재미용)'), h('div', { class: 'lline__balls' }, ...d.main.map((n) => ball(n)), h('span', { class: 'lplus', 'aria-label': '보너스' }, '+'), ball(d.bonus, 'lball--bonus')));
    drawBox.hidden = false;
    render(lines.map((l) => { const r = rank(l, d); return r ? `${r}등` : '꽝'; }));
  };
  const copy = async () => {
    const txt = lines.map((l, i) => `${'ABCDE'[i]} ${l.join(' ')}`).join('\n');
    try { await navigator.clipboard.writeText(txt); toast('번호를 복사했어요'); } catch { toast('복사할 수 없어요', 'err'); }
  };

  const genBtn = h('button', { class: 'btn btn--block btn--lg', type: 'button', onclick: gen }, '번호 뽑기');
  const testBtn = h('button', { class: 'btn btn--line', type: 'button', disabled: true, onclick: tryDraw }, '가상 추첨 해 보기');
  const copyBtn = h('button', { class: 'btn btn--line', type: 'button', disabled: true, onclick: () => void copy() }, '복사');
  const reset = h('button', { class: 'btn btn--line', type: 'button', onclick: () => { marks.fill(0); grid.querySelectorAll('button').forEach((b, i) => { delete b.dataset.mark; b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', `${i + 1}번 선택 안 함`); }); } }, '고정·제외 지우기');

  const el = h('div', {},
    h('section', { class: 'sheet', 'aria-labelledby': 'lotto-h' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'lotto-h' }, '행운 번호 뽑기'), h('span', { class: 'muted' }, '1~45 중 6개')),
      h('p', { class: 'muted' }, '로또 6/45와 같은 방식으로 번호를 골라 드려요. 공정한 난수(기기 보안 난수)를 써요.'),
      h('div', { class: 'lrow' }, count, genBtn), out, drawBox,
      h('div', { class: 'lrow' }, testBtn, copyBtn)),
    h('section', { class: 'sheet', 'aria-labelledby': 'lotto-g' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'lotto-g' }, '내 번호 넣기·빼기'), reset),
      h('p', { class: 'muted' }, '한 번 누르면 고정(꼭 넣기, 5개까지), 두 번 누르면 제외, 세 번 누르면 해제돼요.'), grid),
    h('p', { class: 'notice' }, '재미로 보는 번호 뽑기예요. 복권 판매·구매·당첨금과 관계없고 포인트도 걸지 않아요. 실제 로또 구매는 공식 판매처에서만 할 수 있어요.'));
  return { title: '행운 번호 뽑기', el };
}
