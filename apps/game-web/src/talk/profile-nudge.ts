/** 프로필 완성 알림: 사진·이름·상태 메시지. 사진이 없을 때만, 앱을 열면 하루 한 번 창, 친구 탭과 홈에 작은 띠. 쓰는 것은 막지 않는다 */
import { acts, h, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { noName } from '../ui/access-gate.ts';
import { shrink } from '../ui/image.ts';
import type { MatrixClient } from './matrix.ts';
import { jpegBlob, message } from './session.ts';

const key = (c: MatrixClient) => `kkb-profile-ask:${c.session.userId}`;
/** [사진, 이름, 상태 메시지] 중 한 것 */
export const profileSteps = (c: MatrixClient) => [!!c.me.avatar, !noName(c.session.userId, c.me.name), !!c.me.status?.trim()];
const left = (c: MatrixClient) => tr('3개 중 {0}개 했어요 (사진, 이름, 상태 메시지)').replace('{0}', String(profileSteps(c).filter(Boolean).length));
const due = (c: MatrixClient) => { try { return Date.now() - Number(localStorage.getItem(key(c))) > 20 * 3600_000; } catch { return false; } };
const later = (c: MatrixClient) => { try { localStorage.setItem(key(c), String(Date.now())); } catch { /* 이번만 */ } };

export function openProfileAsk(c: MatrixClient) {
  later(c);
  const save = async (jpeg: Blob, virtual = false) => { await (await import('./profile-home.ts')).changePhoto(c, jpeg, virtual); m.close(); toast('프로필 사진을 넣었어요.'); dispatchEvent(new Event('kkb-talk')); };
  const file = (camera: boolean) => { const f = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, ...(camera && { capture: 'user' }) });
    f.onchange = () => { const x = f.files?.[0]; f.value = ''; if (x) void shrink(x).then((u) => save(jpegBlob(u))).catch((e: unknown) => toast(message(e), 'err')); }; return f; };
  const cam = file(true), album = file(false), btn = (label: string, cls: string, run: () => void) => h('button', { class: `btn btn--block ${cls}`, type: 'button', onclick: run }, label);
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '프로필 사진을 넣어 주세요'),
    h('p', {}, '사진이 있으면 친구가 나를 쉽게 알아보고 추가해요.'), h('p', { class: 'muted' }, left(c)),
    acts(btn('카메라로 찍기', '', () => cam.click()), btn('앨범에서 고르기', 'btn--ghost', () => album.click()),
    btn('아바타 만들기', 'btn--ghost', () => void import('./avatar-studio.ts').then((x) => x.openMyAvatar(c, save))),
    btn('나중에', 'btn--ghost', () => m.close())), cam, album), { label: '프로필 사진을 넣어 주세요' });
}
/** 앱을 열 때 부른다. 사진이 없고 하루가 지났으면 묻는다 */
export function nudgeProfile(c: MatrixClient) {
  if (!c.ready || c.me.avatar || !due(c) || document.querySelector('[role=dialog]')) return;
  openProfileAsk(c);
}
/** 친구 탭과 홈 위쪽의 작은 띠. 사진이 있으면 없다 */
export function profileBanner(c: MatrixClient): HTMLElement | null {
  if (!c.ready || c.me.avatar) return null;
  return h('button', { class: 'talk-care profile-ask', type: 'button', onclick: () => openProfileAsk(c) }, h('b', {}, '프로필 사진을 넣어 주세요'), h('small', {}, left(c)));
}
