import { h, raw, locale } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn, dataUrl, jpegBlob, paint } from './session.ts';
import { shrinkKeep } from '../ui/image.ts';
import { MOMENT, momentToday, momentTime } from './kit/world2.ts';
import { momentRooms, storyOwner, moments, postMoment } from './moment-data.ts';
import { object } from './world-wire.ts';
import type { MatrixClient } from './matrix.ts';
import './world-ui.css';

export function momentPanel(c: MatrixClient) {
  const now = Date.now(), today = momentToday(now), feed = moments(c, now), mine = momentRooms(c).find((r) => storyOwner(r) === c.session.userId);
  const time = (at: number) => new Date(at).toLocaleTimeString(locale(), { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' });
  const box = h('section', { class: 'club-panel talk-world' }, h('h2', {}, '오늘의 순간'), h('p', {}, `오늘 ${time(today)}부터 사진 두 장을 올려요. 2분 뒤에는 늦게 표시돼요. 푸시 알림은 없어요.`), h('small', {}, '내가 올리면 친구 사진이 보여요. 이 앱의 화면 규칙이며 서버의 열람 제한은 아니에요.'));
  if (!mine) box.append(h('p', {}, '먼저 내 스토리를 만들어 주세요.'));
  else if (feed.posted || c.account.get(MOMENT)?.day === Math.floor((now + 9 * 3600000) / 86400000)) box.append(h('p', {}, '오늘은 올렸어요.'));
  else if (now < today) box.append(h('p', {}, '오늘 시작 시각이 되면 올릴 수 있어요.'));
  else box.append(actBtn('오늘 사진 두 장 올리기', 'btn--ghost', async () => {
    const front = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', capture: 'user', 'aria-label': '앞쪽 사진' });
    const back = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', capture: 'environment', 'aria-label': '뒤쪽 사진' });
    const m = openModal(h('div', { class: 'sheet talk-world' }, h('h2', {}, '오늘 사진 두 장'), h('p', {}, '앞·뒤 사진을 차례로 찍거나 골라 주세요. 웹에서는 두 카메라를 동시에 찍거나 촬영 시각을 보장할 수 없어요. 스토리에 초대한 사람들이 볼 수 있어요.'), h('label', {}, '앞쪽 사진', front), h('label', {}, '뒤쪽 사진', back), actBtn('사진 올리기', 'btn--ghost', async () => {
      if (!front.files?.[0] || !back.files?.[0]) throw new Error('사진 두 장을 골라 주세요.');
      if (moments(c).posted) throw new Error('오늘은 이미 올렸어요.');
      const a = jpegBlob(await shrinkKeep(front.files[0], 1200)), b = jpegBlob(await shrinkKeep(back.files[0], 1200));
      const one = await c.upload(a, 'moment-front.jpg'), two = await c.upload(b, 'moment-back.jpg');
      await postMoment(c, mine, one, two); m.close(); paint();
    })), { label: '오늘의 순간 올리기' });
  }));
  if (!feed.posted) box.append(h('p', {}, `${feed.waiting}명의 사진이 기다려요.`));
  for (const e of feed.items) {
    const value = object(e.content[MOMENT]), name = [...c.rooms.values()].map((r) => r.members[e.sender]?.name).find(Boolean) ?? e.sender;
    const card = h('section', {}, h('h3', {}, raw(name.slice(0, 80))), h('p', {}, e.origin_server_ts > momentToday(e.origin_server_ts) + 120000 ? '늦게 올렸어요' : '오늘의 순간'));
    for (const [url, label] of [[value.front, '앞쪽 사진'], [value.back, '뒤쪽 사진']] as const) {
      const image = h('img', { alt: label, loading: 'lazy' }); card.append(image);
      void c.image(url as string).then(dataUrl).then((src) => { image.src = src; }).catch(() => { image.alt = '사진을 불러오지 못했어요.'; });
    }
    box.append(card);
  }
  box.append(h('small', {}, `내일 시작: ${time(momentTime(Math.floor((now + 9 * 3600000) / 86400000) + 1))}`));
  return box;
}
