/** 연락처 보내기: 휴대폰 주소록이나 까까바톡 친구를 여러 명 골라 대화방에 보낸다 */
import './phone-share.css';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { lucide } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { askApp, inApp, saveFile } from '../ui/app-shell.ts';
import { toVcard } from './app/own.ts';
import { blockedOf, friendsOf } from './friends.ts';
import { friendList } from './kit/contacts.ts';
import { PHONES_MAX, phoneRows, phonesContent, readPhones, smsMany, type Phone } from './kit/phones.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';
import { picker } from './phonebook.ts';
import { CONTACT } from './room-more-data.ts';
import { actBtn, avatar, txnId } from './session.ts';

interface Row { key: string; name: string; sub?: string; face?: string }
const MAX = 100;
/** 여러 명 고르기 창. ways: 고른 사람으로 할 일(첫째가 큰 단추) */
function pickMany(title: string, note: string, rows: Row[], on: readonly string[], ...ways: [string, (keys: string[]) => Promise<unknown>][]) {
  const picked = new Set(on), list = h('ul', { class: 'ps-list' }), find = h('input', { class: 'inp', type: 'search', placeholder: '이름이나 번호 찾기', 'aria-label': '이름이나 번호 찾기' }), count = h('b', { role: 'status' }), all = h('input', { type: 'checkbox' });
  const hits = () => { const q = find.value.trim().toLowerCase(), n = q.replace(/\D/g, ''); return rows.filter((x) => !q || x.name.toLowerCase().includes(q) || (!!n && !!x.sub?.replace(/\D/g, '').includes(n))); };
  const buttons = ways.map(([t, go], i) => actBtn(t, i ? 'btn--ghost' : 'btn--primary', async () => { await go([...picked]); m.close(); }));
  const mark = () => { count.textContent = tr('{0}명 고름').replace('{0}', String(picked.size)); for (const b of buttons) b.disabled = !picked.size; const now = hits(); all.checked = now.length > 0 && now.every((x) => picked.has(x.key)); };
  const add = (key: string) => { if (picked.size >= MAX) { toast(tr('한 번에 {0}명까지 고를 수 있어요.').replace('{0}', String(MAX)), 'err'); return false; } picked.add(key); return true; };
  const draw = () => { const now = hits(); set(list, ...now.slice(0, 500).map((x) => { const box = h('input', { type: 'checkbox', checked: picked.has(x.key) }); box.onchange = () => { if (!box.checked) picked.delete(x.key); else if (!add(x.key)) box.checked = false; mark(); }; return h('li', {}, h('label', {}, avatar(x.name, x.face, x.key), h('span', {}, h('b', {}, raw(x.name)), x.sub ? h('small', {}, raw(x.sub)) : null), box)); }), now.length ? null : h('li', { class: 'muted' }, '맞는 사람이 없어요.')); mark(); };
  all.onchange = () => { for (const x of hits()) if (!all.checked) picked.delete(x.key); else if (!picked.has(x.key) && !add(x.key)) break; draw(); };
  find.oninput = draw; draw();
  const m = openModal(h('section', { class: 'sheet talk-ask ps' }, h('h2', {}, title), h('p', { class: 'muted' }, note), find, h('label', { class: 'ps-all' }, count, h('span', {}, '모두 고르기'), all), list, h('div', { class: 'ps-acts' }, ...buttons)), { label: title });
}
export function openFriends(c: MatrixClient, r: Room) {
  const names = new Map<string, string>(), faces = new Map<string, string | undefined>(); for (const x of c.rooms.values()) for (const [id, p] of Object.entries(x.members)) { names.set(id, p.name); faces.set(id, p.avatar); }
  const rows = friendList(friendsOf(c), names, blockedOf(c)).map((f): Row => ({ key: f.id, name: f.name.slice(0, 40), face: faces.get(f.id) })); if (!rows.length) { toast('보낼 수 있는 친구가 없어요.'); return; }
  pickMany('친구 연락처 보내기', '받은 사람이 프로필을 보고 친구로 더할 수 있어요.', rows, [], ['보내기', async (keys) => { for (const x of rows.filter((y) => keys.includes(y.key))) await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `👤 ${x.name}`, [CONTACT]: { user_id: x.key, name: x.name } }, txnId()); toast('연락처를 보냈어요.'); }]);
}
/** 앱에서는 주소록 전체, 안드로이드 크롬에서는 브라우저의 연락처 창에서 고른 사람. 주소록은 서버에 올리지 않는다 */
export async function openPhones(c: MatrixClient, r: Room) {
  const p = picker(); let got: { name?: string; phones?: string[] }[], all = false;
  if (inApp()) { const x = await askApp({ do: 'contacts', ask: true }); if (x.denied) throw new Error('연락처 권한이 꺼져 있어요. 휴대폰 설정의 까까바톡에서 켤 수 있어요.'); got = (x.contacts ?? []) as typeof got; }
  else if (p) { got = (await p.select(['name', 'tel'], { multiple: true })).map((x) => ({ name: x.name?.[0], phones: x.tel })); all = true; if (!got.length) return; }
  else { const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '휴대폰 연락처'), h('p', {}, '이 브라우저에서는 휴대폰 주소록을 열 수 없어요. 안드로이드 앱이나 안드로이드 크롬에서 열면 여러 명을 골라 보낼 수 있어요.'), actBtn('까까바톡 친구에서 고르기', 'btn--primary btn--block', async () => { m.close(); openFriends(c, r); })), { label: '휴대폰 연락처' }); return; }
  const rows = phoneRows(got); if (!rows.length) throw new Error('휴대폰 번호가 있는 연락처를 찾지 못했어요.');
  const chosen = (keys: string[]): Phone[] => rows.filter((x) => keys.includes(x.phone));
  pickMany('휴대폰 연락처 보내기', '고른 사람의 이름과 번호만 보내요. 보내도 괜찮다고 한 사람만 골라 주세요.', rows.map((x) => ({ key: x.phone, name: x.name, sub: x.phone })), all ? rows.slice(0, MAX).map((x) => x.phone) : [],
    ['대화방에 보내기', async (keys) => { const list = chosen(keys); for (let i = 0; i < list.length; i += PHONES_MAX) await c.event(r.id, 'm.room.message', phonesContent(list.slice(i, i + PHONES_MAX)), txnId()); toast('연락처를 보냈어요.'); }],
    ['문자로 초대', async (keys) => { const text = `${await (await import('./phone-sync.ts')).inviteText()} ${location.origin}`; location.href = smsMany(chosen(keys), text, /iPhone|iPad/.test(navigator.userAgent)); }]);
}
export function phoneCard(m: Msg): HTMLElement | null {
  const list = m.deleted ? [] : readPhones(m.content); if (!list.length) return null;
  return h('div', { class: 'ps-card' }, h('b', {}, lucide('contact'), h('span', {}, `연락처 ${list.length}명`)), h('ul', {}, ...list.map((x) => h('li', {}, h('span', {}, h('b', {}, raw(x.name)), h('small', {}, raw(x.phone))), h('a', { class: 'icon-btn', href: `tel:${x.phone}`, 'aria-label': tr('{0}님에게 전화').replace('{0}', () => x.name) }, lucide('phone'))))),
    actBtn('내 연락처에 저장', 'btn--ghost btn--sm', async () => { const v = list.map((x) => toVcard({ name: x.name, en: '', company: '', title: '', phone: x.phone, tel: '', email: '', address: '', web: '', sns: '' })).join('\r\n'); await saveFile('contacts.vcf', new Blob([v], { type: 'text/vcard;charset=utf-8' })); }));
}
