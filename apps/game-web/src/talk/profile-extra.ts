import { h, set, toast, raw, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn, paint } from './session.ts';
import { friendsOf, blockedOf } from './friends.ts';
import { PROFILE2, STATUS_TTL, setStatus, setLinks, setBirthday, statusNow } from './kit/profile2.ts';
import { readProfileExtra, monthBirthdays, savePublicProfile } from './profile-extra-data.ts';
import type { MatrixClient } from './matrix.ts';
import { api } from '../api/index.ts';
import { BADGES, badgeLevel } from '../pages/badges.ts';
import './world-ui.css';

const badgeText = (id: string, lv: number) => { const b = BADGES.find((x) => x.key === id); return b ? `${b.icon} ${tr(b.name)} ${tr(['동', '은', '금', '보라'][lv - 1] ?? '')}` : ''; };

const button = (label: string, run: () => Promise<unknown>) => actBtn(label, 'btn--ghost', run);
export async function editProfileExtra(c: MatrixClient) {
  const current = await c.profile(c.session.userId), p = readProfileExtra(current.extra);
  const status = h('input', { class: 'inp', maxlength: 60, 'aria-label': '상태 메시지', value: current.status });
  const names: Record<keyof typeof STATUS_TTL, string> = { never: '직접 지울 때까지', hour: '1시간', today: '오늘 자정', week: '7일' };
  const ttl = h('select', { 'aria-label': '상태 표시 기간' }, p.status?.until ? h('option', { value: 'keep', selected: true }, '남은 기간 유지') : null, ...Object.keys(STATUS_TTL).map((k) => h('option', { value: k }, names[k as keyof typeof STATUS_TTL])));
  const links = Array.from({ length: 5 }, (_, i) => ({ label: h('input', { class: 'inp', maxlength: 20, 'aria-label': `링크 ${i + 1} 이름`, value: p.links[i]?.label ?? '' }), url: h('input', { class: 'inp', type: 'url', maxlength: 300, placeholder: 'https://', 'aria-label': `링크 ${i + 1} 주소`, value: p.links[i]?.url ?? '' }) }));
  const birthday = h('input', { type: 'checkbox', 'aria-label': '생일 월일 공개', checked: !!p.birthday });
  const own = readProfileExtra(c.account.get(PROFILE2));
  const month = h('input', { class: 'inp', type: 'number', min: 1, max: 12, 'aria-label': '생일 월', value: p.birthday?.m ?? own.birthday?.m ?? '' });
  const day = h('input', { class: 'inp', type: 'number', min: 1, max: 31, 'aria-label': '생일 일', value: p.birthday?.d ?? own.birthday?.d ?? '' });
  const shelf = h('div', {}, h('p', {}, '배지를 불러오고 있어요.')); let picks: { id: string; lv: number; el: HTMLInputElement }[] | undefined;
  void api.badges().then(({ stats }) => {
    picks = BADGES.map((b) => ({ b, lv: badgeLevel(stats[b.key], b.tiers) })).filter((x) => x.lv > 0).map(({ b, lv }) => ({ id: b.key, lv, el: h('input', { type: 'checkbox', 'aria-label': b.name, checked: p.showcase.some((x) => x.id === b.key) }) }));
    set(shelf, ...(picks.length ? picks.map((x) => h('label', {}, x.el, badgeText(x.id, x.lv))) : [h('p', {}, '아직 얻은 배지가 없어요.')]));
  }, () => set(shelf, h('p', {}, '배지를 불러오지 못했어요.')));
  const m = openModal(h('div', { class: 'sheet talk-world' }, h('h2', {}, '상태·링크·생일'), h('p', {}, '공개한 항목은 내 아이디를 아는 사람이 볼 수 있어요. 상태는 시간이 지나면 이 앱에서 숨겨져요. 서버 원본의 자동 삭제는 아니에요.'),
    h('label', {}, '상태 메시지', status), h('label', {}, '상태 표시 기간', ttl), h('h3', {}, '공개 링크 (최대 5개)'), ...links.map((x, i) => h('section', {}, h('label', {}, `링크 ${i + 1} 이름`, x.label), h('label', {}, 'https 주소', x.url))),
    h('label', {}, birthday, '생일 월일을 공개할게요 (연도 제외)'), h('label', {}, '월', month), h('label', {}, '일', day),
    h('h3', {}, '배지 진열장 (최대 6개)'), shelf,
    button('공개 프로필 저장', async () => {
      const k = ttl.value as keyof typeof STATUS_TTL | 'keep';
      if (picks && picks.filter((x) => x.el.checked).length > 6) throw new Error('배지는 6개까지 고를 수 있어요.');
      if (k !== 'keep' && !Object.hasOwn(STATUS_TTL, k)) throw new Error('표시 기간을 골라 주세요.');
      let next = setStatus(setLinks(p, links.filter((x) => x.url.value.trim()).map((x) => ({ label: x.label.value, url: x.url.value.trim() }))), status.value, undefined, k === 'keep' ? 'never' : k);
      if (k === 'keep' && next.status) next.status.until = p.status?.until;
      next = { ...next, birthday: birthday.checked ? setBirthday(next, Number(month.value), Number(day.value)).birthday : undefined };
      try { await savePublicProfile(c, { links: next.links, status: next.status, birthday: next.birthday, showcase: picks ? picks.filter((x) => x.el.checked).map((x) => ({ id: x.id, lv: x.lv })) : p.showcase.map((x) => ({ id: x.id, lv: Number(x.value) })) }); } catch { throw new Error('저장하지 못했어요. 서버가 공개 프로필 추가 항목을 지원하는지 확인해 주세요.'); }
      m.close(); toast('공개 프로필을 저장했어요.'); paint();
    })), { label: '상태·링크·생일' });
}
export function profileDetails(c: MatrixClient, id: string, host: HTMLElement) {
  let stopped = false;
  void c.profile(id).then((p) => {
    if (stopped) return;
    const extra = readProfileExtra(p.extra), status = h('p', {}, raw(p.status));
    set(host, status, ...extra.links.map((link) => button(link.label, async () => {
      const m = openModal(h('div', { class: 'sheet talk-world' }, h('h2', {}, '바깥 주소로 이동'), h('p', {}, '까까바 밖의 사이트예요. 주소를 확인해 주세요.'), h('p', {}, link.url),
        h('a', { class: 'btn', href: link.url, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer', onclick: () => m.close() }, '확인하고 열기')), { label: '바깥 주소 확인' });
    })));
    const shown = extra.showcase.map((x) => badgeText(x.id, Number(x.value))).filter(Boolean);
    if (shown.length) host.append(h('p', { class: 'talk-badges' }, ...shown.map((x) => h('span', {}, x))));
    if (extra.birthday) host.append(h('p', {}, `공개한 생일 · ${extra.birthday.m}월 ${extra.birthday.d}일`));
    if (extra.status?.until) {
      const tick = () => { status.textContent = statusNow(extra, Date.now()); };
      tick(); const timer = setInterval(tick, 1000); cleanup = () => clearInterval(timer);
    }
  }, () => { if (!stopped) host.textContent = tr('프로필을 불러오지 못했어요.'); });
  let cleanup = () => {};
  return () => { stopped = true; cleanup(); };
}
export async function birthdayFriends(c: MatrixClient) {
  const data = friendsOf(c), blocked = new Set(blockedOf(c));
  const host = h('div', { class: 'talk-world' }, h('p', {}, '생일을 불러오고 있어요.'));
  let closed = false;
  openModal(h('div', { class: 'sheet talk-world' }, h('h2', {}, '이번 달 생일 친구'), h('p', {}, '생일을 공개한 친구만 보여요. 한국 날짜 기준이에요.'), host), { label: '이번 달 생일 친구', onClose: () => { closed = true; } });
  const ids = Object.keys(data.friends).filter((id) => /^@[^\s:]+:[^\s]+$/.test(id) && id.length <= 255 && data.friends[id] && typeof data.friends[id] === 'object' && !data.friends[id]!.hidden && !blocked.has(id));
  const people: { id: string; name: string; birthday?: { m: number; d: number } }[] = [];
  let failed = 0;
  for (const id of ids) {
    if (closed) return;
    try { const p = await c.profile(id), alias = data.friends[id]?.name; people.push({ id, name: typeof alias === 'string' && alias ? alias : p.name || id, birthday: readProfileExtra(p.extra).birthday }); } catch { failed++; }
  }
  if (closed) return;
  const rows = monthBirthdays(people);
  set(host, ...rows.map((p) => h('p', {}, `${people.find((x) => x.id === p.id)!.name.slice(0, 50)} · ${p.birthday!.m}월 ${p.birthday!.d}일${p.today ? ' · 오늘 🎂' : ''}`)), rows.length ? null : h('p', {}, '이번 달에 공개된 생일이 없어요.'), failed ? h('p', {}, `${failed}명의 프로필은 확인하지 못했어요.`) : null);
}
