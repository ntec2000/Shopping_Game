/** 꿈해몽: 꿈에 나온 것을 고르면(또는 적으면 찾아서) 카드로 놓고, 하나씩 뒤집어 풀이를 본다. 적은 꿈은 저장하지도 보내지도 않는다 */
import { h, set, toast, tr } from '../ui/dom.ts';
import { flipCards } from '../ui/flip-cards.ts';
import { actBtn } from '../talk/session.ts';
import { drawSymbols, findSymbols, KINDS, MAX, MOODS, SYMBOLS, tipOf, titleOf, type Kind, type Mood, type Symbol } from '../fortune/dream.ts';

const src = (s: Symbol) => `./dream/${s.id}.svg`;
const pic = (s: Symbol) => h('img', { src: src(s), alt: '', width: 32, height: 32, decoding: 'async' });

export function dreamView(rand: (n: number) => number, seen: () => void): HTMLElement {
  const root = h('section', { class: 'sheet dr' });
  let picked: Symbol[] = [], kind: Kind = KINDS[0][0], mood: Mood | '' = '', text = '';

  function choose() {
    const memo = h('textarea', { class: 'inp dr-memo', rows: 2, maxlength: 300, placeholder: '예: 돼지를 쫓아가다가 바다에 빠졌어요' }); memo.value = text; memo.addEventListener('input', () => { text = memo.value; });
    const grid = h('div', { class: 'dr-grid', role: 'group', 'aria-label': '꿈에 나온 것' }), tabs = h('div', { class: 'pc-pills', role: 'group', 'aria-label': '종류' }), feel = h('div', { class: 'pc-pills', role: 'group', 'aria-label': '꿈속 기분' });
    const count = h('p', { class: 'dr-count', role: 'status' }), go = h('button', { class: 'btn btn--block', type: 'button', onclick: () => lay(picked) }, '카드 놓기');
    const toggle = (s: Symbol) => {
      if (picked.includes(s)) picked = picked.filter((x) => x !== s); else if (picked.length < MAX) picked = [...picked, s]; else { toast(`${MAX}장까지 고를 수 있어요.`); return; }
      paint();
    };
    const pills = <T extends string>(box: HTMLElement, list: readonly (readonly [T, string, ...unknown[]])[], now: T | '', on: (k: T) => void) => set(box, ...list.map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(k === now), onclick: () => { on(k); paint(); ([...box.children] as HTMLElement[])[list.findIndex((x) => x[0] === k)]?.focus(); } }, n)));
    const paint = () => {
      const at = (document.activeElement as HTMLElement | null)?.dataset.id;
      pills(tabs, KINDS, kind, (k) => { kind = k; }); pills(feel, MOODS, mood, (k) => { mood = mood === k ? '' : k; });
      set(grid, ...SYMBOLS.filter((s) => s.kind === kind).map((s) => h('button', { type: 'button', class: 'dr-pick', 'data-id': s.id, 'aria-pressed': String(picked.includes(s)), onclick: () => toggle(s) }, pic(s), h('span', {}, s.name))));
      if (at) grid.querySelector<HTMLElement>(`[data-id="${at}"]`)?.focus();
      set(count, picked.length ? `고른 카드: ${picked.map((s) => tr(s.name)).join(', ')}` : `꿈에 나온 것을 ${MAX}장까지 골라 주세요.`); go.disabled = !picked.length;
    };
    const find = () => { const got = findSymbols(text); if (!got.length) { toast(text.trim() ? '아는 카드를 찾지 못했어요. 아래에서 골라 주세요.' : '꿈 내용을 먼저 적어 주세요.', 'err'); return; } picked = got; kind = got[0]!.kind; paint(); };
    paint();
    set(root, h('label', { class: 'field' }, '어떤 꿈을 꾸었나요?', memo), h('button', { class: 'btn btn--line btn--block', type: 'button', onclick: find }, '꿈에서 카드 찾기'),
      h('h3', { class: 'ft-h3' }, '꿈에 나온 것'), tabs, grid, h('h3', { class: 'ft-h3' }, '꿈속 기분 (고르지 않아도 돼요)'), feel, count, go,
      h('button', { class: 'link dr-luck', type: 'button', onclick: () => lay(drawSymbols(rand)) }, '꿈이 기억나지 않아요. 아무 카드나 뽑기'), h('p', { class: 'tr-credit' }, '적은 꿈은 이 기기에서만 읽고 저장하지 않아요. 카드 그림: Fluent Emoji(MIT)'));
  }

  function lay(list: Symbol[]) {
    const notes = list.map((s) => h('li', { class: s.tone === 'care' ? 'is-low' : '', hidden: true }, h('b', {}, s.name), h('span', {}, s.line))), end = h('div', { class: 'rc-end' });
    const title = titleOf(list), tip = mood && tipOf(mood), head = h('h3', { class: 'dr-title', role: 'status' }, '카드를 눌러 뒤집어 보세요.');
    const row = flipCards(list.map((s, i) => ({ slot: `${i + 1}번째`, name: s.name, cls: 'dr-front', front: [pic(s), h('b', {}, s.name)] })), {
      onOpen: (i) => { notes[i]!.hidden = false; },
      onAll: () => {
        set(head, title);
        end.append(tip ? h('p', { class: 'dr-tip' }, tip) : '',
          actBtn('결과 카드 만들기', 'btn--block', async () => (await import('../fortune/result-card.ts')).openResult({ kind: '내 꿈 카드', title, tip, cards: list.map((s) => ({ src: src(s), name: s.name, text: s.line, mark: true })) })),
          h('button', { class: 'btn btn--line btn--block', type: 'button', onclick: () => { picked = []; text = ''; mood = ''; choose(); } }, '다른 꿈 풀기'),
          h('p', { class: 'muted' }, '재미로 보는 풀이예요. 앞일을 알려 주거나 마음을 진단하지 않아요.'));
        seen();
      } });
    set(root, head, row, h('ul', { class: 'gh-notes' }, ...notes), end);
    root.scrollIntoView({ block: 'nearest' }); row.querySelector('button')!.focus({ preventScroll: true });
  }

  choose();
  return root;
}
