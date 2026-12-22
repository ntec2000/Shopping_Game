/** '주소 찾기' 단추 하나: 도로명이나 건물 이름으로 찾아 고르면 우편번호와 도로명주소를 채운다.
 *  서버(talk-api/address.php)가 행정안전부 검색을 대신 부른다. 키가 없거나 실패하면 직접 적게 안내한다 */
import { h, set, toast, tr } from './dom.ts';
import { openModal } from './modal.ts';

export interface Found { zip: string; road: string; extra: string; jibun: string }

async function search(q: string): Promise<{ items: Found[]; hint?: string }> {
  const { client } = await import('../talk/session.ts');
  if (!client) throw new Error('LOGIN');
  const r = await fetch(`/talk-api/address.php?q=${encodeURIComponent(q)}`, { redirect: 'error', headers: { Authorization: `Bearer ${client.session.token}` }, signal: AbortSignal.timeout(8000) });
  if (r.status === 429) throw new Error('RATE');
  if (!r.ok) throw new Error('OFF');
  return r.json();
}

export function findAddress(fill: (a: Found) => void): HTMLButtonElement {
  return h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => open(fill) }, '주소 찾기');
}

function open(fill: (a: Found) => void) {
  const q = h('input', { class: 'inp', type: 'search', maxlength: 40, enterkeyhint: 'search', placeholder: tr('예: 테헤란로 152, 역삼동 737, 건물 이름'), 'aria-label': '찾을 주소' });
  const list = h('ul', { class: 'addr-list', 'aria-live': 'polite' }), go = h('button', { type: 'submit', class: 'btn' }, '찾기');
  const form = h('form', { class: 'addr-find' }, q, go);
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '주소 찾기'), form, list, h('p', { class: 'muted' }, '도로명주소: 행정안전부 도로명주소 안내')), { label: '주소 찾기' });
  form.onsubmit = async (e) => {
    e.preventDefault(); if (q.value.trim().length < 2) { set(list, h('li', { class: 'muted' }, '두 글자 이상 적어 주세요.')); return; }
    go.disabled = true;
    try {
      const r = await search(q.value.trim());
      set(list, ...r.items.map((a) => h('li', {}, h('button', { type: 'button', onclick: () => { m.close(); fill(a); } }, h('b', {}, a.zip), ' ', a.road + a.extra, a.jibun ? h('small', {}, a.jibun) : null))),
        r.items.length ? null : h('li', { class: 'muted' }, r.hint ?? '찾는 주소가 없어요. 도로명과 건물 번호를 함께 적어 보세요.'));
    } catch (x) {
      const why = (x as Error).message;
      if (why === 'RATE') toast('잠시 뒤에 다시 찾아 주세요.', 'err');
      else { m.close(); toast(why === 'LOGIN' ? '톡에 로그인하면 주소를 찾을 수 있어요. 지금은 직접 적어 주세요.' : '지금은 주소 찾기를 쓸 수 없어요. 직접 적어 주세요.', 'err'); }
    } finally { go.disabled = false; }
  };
  q.focus();
}
