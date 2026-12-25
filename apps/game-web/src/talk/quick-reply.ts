/** 자주 쓰는 답: 운영자와 사장님이 미리 적어 둔 글을 입력 칸에 넣는다. 바로 보내지 않아 고쳐 쓸 수 있다. 내 톡 계정에만 둔다 */
import '../shops.css';
import '../guard.css';
import { h, raw, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { MatrixClient } from './matrix.ts';
import { MAX_QUICK, QUICK, QUICK_LEN, readQuick } from './quick-data.ts';
import { actBtn } from './session.ts';

export function openQuick(c: MatrixClient, input: HTMLTextAreaElement) {
  const text = h('textarea', { class: 'inp', rows: 3, maxlength: QUICK_LEN, 'aria-label': '새로 적어 둘 답' }), box = h('div', {}), now = () => readQuick(c.account.get(QUICK));
  const save = async (list: string[]) => { await c.setAccount(QUICK, { list }); draw(list); };
  const put = (x: string) => { m.close(); input.value = input.value.trim() ? `${input.value.trimEnd()}\n${x}` : x; input.dispatchEvent(new Event('input', { bubbles: true })); input.focus(); };
  const draw = (list: string[]) => set(box, list.length ? h('ul', { class: 'gd-devices' }, ...list.map((x) => h('li', { class: 'adm-row' }, h('p', {}, raw(x)), h('div', { class: 'adm-acts' }, h('button', { type: 'button', class: 'btn btn--sm', onclick: () => put(x) }, '넣기'), actBtn('지우기', 'btn--ghost btn--sm', () => save(now().filter((y) => y !== x))))))) : h('p', { class: 'muted' }, '아직 적어 둔 답이 없어요.'));
  const m = openModal(h('section', { class: 'sheet talk-ask club adm' }, h('h2', {}, '자주 쓰는 답'), box, h('label', { class: 'field' }, '새로 적어 둘 답', text), actBtn('더하기', 'btn--block', async () => {
    const x = text.value.trim(), list = now(); if (!x) throw new Error('적어 둘 답을 써 주세요.');
    if (list.length >= MAX_QUICK) throw new Error('자주 쓰는 답은 20개까지 둘 수 있어요.');
    await save([...list.filter((y) => y !== x), x]); text.value = ''; toast('더했어요.');
  })), { label: '자주 쓰는 답' });
  draw(now());
}
