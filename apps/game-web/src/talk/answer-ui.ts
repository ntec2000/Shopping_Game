/** AI 답을 표·순서·체크 목록으로 그린다. 요소는 여기서 정한 것만 만들고 글은 모두 글자로만 넣는다(HTML 실행 없음) */
import { h, raw, tr } from '../ui/dom.ts';
import { lucide } from '../ui/lucide.ts';
import { bits, type Block, isRisky, type Item, parseAnswer, plain } from './kit/answer.ts';

const inline = (s: string) => bits(s).map((b) => (b.as ? h(b.as, {}, raw(b.text)) : raw(b.text)));
const more = (x: Item) => (x.sub.length ? h('ul', {}, ...x.sub.map((s) => h('li', {}, ...inline(s)))) : null);
/** 칸 맨 앞의 ✓ ✗ 는 아이콘으로 바꾸고 읽어 주는 말을 붙인다 */
const cell = (s: string) => {
  const m = /^(?:([✓✔✅☑])|[✗✘❌✕])\uFE0F?\s*/u.exec(s); if (!m) return inline(s);
  return [h('span', { class: 'ans-mark', 'data-on': String(!!m[1]), role: 'img', 'aria-label': m[1] ? '맞음' : '아님' }, lucide(m[1] ? 'check' : 'x')), ...inline(s.slice(m[0].length))];
};
function node(b: Block): HTMLElement {
  if (b.t === 'table') return h('div', { class: 'ans-table', role: 'region', tabindex: 0, 'aria-label': '답 속의 표' }, h('table', {}, h('thead', {}, h('tr', {}, ...b.head.map((c) => h('th', { scope: 'col' }, ...inline(c))))), h('tbody', {}, ...b.rows.map((r) => h('tr', {}, ...r.map((c, i) => (i ? h('td', {}, ...cell(c)) : h('th', { scope: 'row' }, ...cell(c)))))))));
  if (b.t === 'ol') return h('ol', { class: 'ans-steps', start: b.start }, ...b.items.map((x, i) => h('li', {}, h('span', { class: 'ans-n' }, raw(String(b.start + i))), h('div', {}, ...inline(x.text), more(x)))));
  if (b.t === 'ul') return h('ul', { class: 'ans-list' }, ...b.items.map((x) => h('li', {}, ...inline(x.text), more(x))));
  if (b.t === 'check') return h('ul', { class: 'ans-check' }, ...b.items.map((x) => h('li', {}, h('label', {}, h('input', { type: 'checkbox', checked: x.on }), h('span', {}, ...inline(x.text))), more(x))));
  if (b.t === 'code') return h('pre', { class: 'rich-code' }, raw(b.text));
  return b.t === 'h' ? h('h3', {}, ...inline(b.text)) : h('p', { class: b.t === 'sum' ? 'ans-sum' : undefined }, ...inline(b.text));
}
/** 계약·세금·의료·법률 이야기면 원문을 확인하라는 말 */
export const checkNote = (...texts: string[]) => (isRisky(...texts) ? h('p', { class: 'ans-care' }, h('b', {}, '원문 확인'), ' ', h('span', {}, 'AI가 쓴 글이라 틀릴 수 있어요. 계약, 세금, 의료, 법률은 결정하기 전에 원문과 전문가에게 확인하세요.')) : null);

/** AI 답 하나. text는 복사할 글(태그와 주소를 뺀 것) */
export function answerView(text: string, asked = '') {
  const { blocks, cut } = parseAnswer(text, tr('(링크 뺌)'));
  const el = h('div', { class: 'ans' }, ...blocks.map(node), blocks.length ? null : h('p', {}, '보여 줄 수 있는 글이 없는 답이에요. 다시 물어봐 주세요.'), cut ? h('p', { class: 'ans-cut' }, tr('안전을 위해 답에 있던 링크·그림 주소 {0}개를 뺐어요.').replace('{0}', String(cut))) : null, checkNote(asked, text));
  return { el, text: plain(blocks), wide: blocks.some((b) => b.t !== 'p') };
}
