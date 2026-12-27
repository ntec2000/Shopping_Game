import { h } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn, dataUrl, jpegBlob, txnId } from './session.ts';
import { shrinkKeep } from '../ui/image.ts';
import { MINI, MINI_APPS, miniShare, recentMini } from './kit/world2.ts';
import { viewOnce } from './kit/world.ts';
import { canView, openOnce, miniPath, onceValid, roles, saveRole, power, pinFor } from './world-wire.ts';
import type { MatrixClient, Room, Msg } from './matrix.ts';
import { tile, tiles } from './tile.ts';
import './world-ui.css';

const button = (name: string, run: () => Promise<unknown>) => actBtn(name, 'btn--ghost', run);
const sheet = (title: string, ...children: HTMLElement[]) => openModal(h('div', { class: 'sheet talk-world' }, h('h2', {}, title), ...children), { label: title });
export function composeOnce(c: MatrixClient, r: Room) {
  if (r.encrypted) return;
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': '한 번만 보기 사진' });
  const m = sheet('한 번만 보기 사진', h('p', {}, '캡처는 막을 수 없어요. 이 앱의 열람 제한이며 다른 앱에서 원본을 볼 수 있어요. 보낸 사람이 이 방을 열고 삭제할 수 있을 때 원본 메시지를 지워요. 서버의 사진 파일까지 지워지는 것은 아니에요.'), file,
    button('사진 보내기', async () => {
      if (r.encrypted || !file.files?.[0]) throw new Error('사진을 골라 주세요.');
      const blob = jpegBlob(await shrinkKeep(file.files[0], 1600));
      const url = await c.upload(blob, 'once.jpg');
      await c.event(r.id, 'm.room.message', viewOnce({ msgtype: 'm.image', body: '사진', url, info: { mimetype: 'image/jpeg', size: blob.size } }), txnId()); m.close();
    }));
}
export function onceCard(c: MatrixClient, r: Room, msg: Msg) {
  const box = h('div', { class: 'talk-world' }, h('b', {}, '한 번만 보기 사진'), h('small', {}, '캡처는 막을 수 없어요'));
  if (r.encrypted || !onceValid(msg)) { box.append(h('p', {}, '열 수 없는 사진이에요.')); return box; }
  if (!canView(r, msg, c.session.userId)) { box.append(h('p', {}, msg.sender === c.session.userId ? '내가 보낸 사진이에요.' : '이미 본 사진이에요.')); return box; }
  box.append(button('한 번 열기', async () => {
    const confirm = sheet('사진을 열까요?', h('p', {}, '닫으면 이 앱에서는 다시 열 수 없어요. 캡처는 막을 수 없어요.'), button('확인하고 열기', async () => {
      const { blob, notified } = await openOnce(c, r, msg, txnId()); confirm.close();
      const img = h('img', { src: await dataUrl(blob), alt: '한 번만 보기 사진' });
      openModal(h('div', { class: 'talk-world' }, img, h('p', {}, notified ? '닫으면 다시 열 수 없어요. 원본 메시지는 보낸 사람이 삭제할 수 있을 때 지워져요.' : '열람은 기록됐지만 원본 삭제 요청은 전달하지 못했어요.')), { label: '한 번만 보기 사진', onClose: () => { img.removeAttribute('src'); } });
    }));
  })); return box;
}
const RECENT = 'kkb-mini-recent';
export function shareMini(c: MatrixClient, r: Room) {
  if (r.encrypted) return;
  let used: string[] = []; try { const v: unknown = JSON.parse(localStorage.getItem(RECENT) ?? '[]'); if (Array.isArray(v)) used = v.filter((x): x is string => typeof x === 'string'); } catch { /* 처음이면 정해진 순서 */ }
  const order = (id: string) => { const i = used.indexOf(id); return i < 0 ? 99 : i; }; // 최근에 보낸 앱이 먼저
  const m = sheet('작은 앱 공유', tiles(...[...MINI_APPS].sort((a, b) => order(a.id) - order(b.id)).map((app) => tile(app.line, app.name, async () => { if (r.encrypted) return; try { localStorage.setItem(RECENT, JSON.stringify(recentMini(used, app.id))); } catch { /* 저장소를 쓸 수 없는 환경 */ } await c.event(r.id, 'm.room.message', miniShare(app.id), txnId()); m.close(); }))));
}
export function miniCard(r: Room, msg: Msg) {
  const path = r.encrypted ? null : miniPath(msg.content), id = (msg.content?.[MINI] as { id?: unknown } | undefined)?.id;
  const app = MINI_APPS.find((a) => a.id === id);
  return h('div', { class: 'talk-world' }, path && app ? h('a', { class: 'btn btn--ghost', href: path }, `${app.icon} ${app.name} 열기`) : h('p', {}, '열 수 없는 앱 카드예요.'));
}
export function editRoles(c: MatrixClient, r: Room) {
  if (r.encrypted || power(r, c.session.userId) < 100) return;
  sheet('역할 이름표', h('p', {}, '이름표만 바뀌며 관리 권한은 바뀌지 않아요.'), ...Object.entries(r.members).filter(([, p]) => p.membership === 'join').map(([user, person]) => {
    const name = person.name.slice(0, 50), input = h('input', { class: 'inp', maxlength: 10, 'aria-label': `${name} 역할 이름표`, value: roles(r).users[user] ?? '' });
    return h('section', {}, h('label', {}, name, input), button('이름표 저장', async () => { await saveRole(c, r, user, input.value.trim() || null); }));
  }));
}
export function pinDialog(c: MatrixClient, r: Room, msg: Msg) {
  if (r.encrypted) return;
  const m = sheet('공지 고정 기간', ...([['day', '1일'], ['week', '7일'], ['month', '30일']] as const).map(([key, name]) => button(name, async () => { await pinFor(c, r, msg.id, key); m.close(); })));
}
