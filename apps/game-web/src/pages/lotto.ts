import { h, toast } from '../ui/dom.ts';
import { haptic } from '../bridge.ts';
import type { Page } from '../ui/shell.ts';
import { MAX, ballTone, draw, pickLine, rank } from '../lotto/lotto.ts';
import { MODES, stats, statLine, top, type Mode, type Stats } from '../lotto/stats.ts';
import { api } from '../api/index.ts';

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

  // ───── 통계 조합: 역대 당첨 번호에서 자주 나온·오래 쉰 번호에 무게를 둠 (재미용) ─────
  let st: Stats | null = null, mode: Mode = 'hot';
  const statBox = h('div', { class: 'lstat' }, h('p', { class: 'muted' }, '역대 당첨 번호를 불러오는 중…'));
  const balance = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  const modeBtns = (Object.keys(MODES) as Mode[]).map((m) => {
    const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(m === mode), title: MODES[m][1] }, MODES[m][0]);
    b.addEventListener('click', () => { mode = m; modeBtns.forEach((x, i) => x.setAttribute('aria-pressed', String((Object.keys(MODES) as Mode[])[i] === m))); });
    return b;
  });
  const statGen = () => {
    if (!st) return;
    try { lines = Array.from({ length: Number(count.value) }, () => statLine(st!, mode, { fixed: fixed(), excluded: excl(), balance: balance.checked })); }
    catch (e) { toast((e as Error).message, 'err'); return; }
    drawBox.hidden = true; render(); haptic('light', false); testBtn.disabled = false; copyBtn.disabled = false;
    out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const statBtn = h('button', { class: 'btn btn--mint btn--block', type: 'button', disabled: true, onclick: statGen }, '통계로 조합 만들기');
  const numRow = (title: string, nums: number[], sub: (n: number) => string) => h('div', { class: 'lstat__row' }, h('b', {}, title),
    h('span', { class: 'lline__balls' }, ...nums.map((n) => h('span', { class: 'lstat__n' }, ball(n), h('small', { class: 'num' }, sub(n))))));
  function chart(s: Stats) {
    const max = Math.max(...s.count.slice(1));
    const hot = top(s.count, 3).join('·');
    return h('div', { class: 'lchart', role: 'img', 'aria-label': `번호별 역대 당첨 횟수 막대그래프. 가장 많이 나온 번호 ${hot}` },
      ...Array.from({ length: MAX }, (_, i) => { const n = i + 1, bar = h('i', { class: `lball--${ballTone(n)}` }); bar.style.height = `${Math.max(3, (s.count[n]! / Math.max(1, max)) * 100)}%`;
        return h('span', { 'aria-hidden': 'true', title: `${n}번 ${s.count[n]}회` }, bar, n % 5 === 0 || n === 1 ? h('small', {}, n) : null); }));
  }
  void api.lottoDraws().then((d) => {
    if (!d.count) { statBox.replaceChildren(h('p', { class: 'muted' }, '아직 모은 당첨 번호가 없어요. 관리자가 자료를 모으면 보여요.')); return; }
    st = stats(d.draws);
    const s = st;
    statBox.replaceChildren(
      h('p', { class: 'muted' }, `${d.source} · 1~${s.latest}회 (${s.total}회 분석)`),
      chart(s),
      numRow('역대 많이', top(s.count, 6), (n) => `${s.count[n]}회`),
      numRow(`최근 ${s.recentN}회 많이`, top(s.recent, 6), (n) => `${s.recent[n]}회`),
      numRow('오래 쉰 번호', top(s.gap, 6), (n) => `${s.gap[n]}회째`));
    statBtn.disabled = false;
  }, () => statBox.replaceChildren(h('p', { class: 'muted' }, '당첨 번호 통계를 불러오지 못했어요. 그냥 번호 뽑기는 그대로 쓸 수 있어요.')));

  const el = h('div', {},
    h('section', { class: 'sheet', 'aria-labelledby': 'lotto-h' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'lotto-h' }, '행운 번호 뽑기'), h('span', { class: 'muted' }, '1~45 중 6개')),
      h('p', { class: 'muted' }, '로또 6/45와 같은 방식으로 번호를 골라 드려요. 공정한 난수(기기 보안 난수)를 써요.'),
      h('div', { class: 'lrow' }, count, genBtn), out, drawBox,
      h('div', { class: 'lrow' }, testBtn, copyBtn)),
    h('section', { class: 'sheet', 'aria-labelledby': 'lotto-s' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'lotto-s' }, '역대 당첨 번호 통계 조합'), h('span', { class: 'muted' }, '재미용')),
      statBox,
      h('div', { class: 'lrow', role: 'group', 'aria-label': '조합 방식' }, ...modeBtns),
      h('label', { class: 'lcheck' }, balance, ' 홀짝·합계 고르게 (홀수 2~4개, 합계 100~175)'),
      statBtn,
      h('p', { class: 'lwarn', role: 'note' }, '⚠️ 로또는 매 회차 독립적인 무작위 추첨이라 과거에 자주 나온 번호가 다시 나올 확률은 다른 번호와 같아요. 통계 조합은 당첨을 예측하거나 확률을 높여 주지 않아요.')),
    h('section', { class: 'sheet', 'aria-labelledby': 'lotto-g' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'lotto-g' }, '내 번호 넣기·빼기'), reset),
      h('p', { class: 'muted' }, '한 번 누르면 고정(꼭 넣기, 5개까지), 두 번 누르면 제외, 세 번 누르면 해제돼요.'), grid),
    h('p', { class: 'notice' }, '재미로 보는 번호 뽑기예요. 복권 판매·구매·당첨금과 관계없고 포인트도 걸지 않아요. 당첨 번호는 동행복권이 공개한 자료를 모은 것이고, 실제 로또 구매는 공식 판매처에서만 할 수 있어요. 유료 "당첨 예측" 서비스에 주의하세요.'));
  return { title: '행운 번호 뽑기', el };
}
