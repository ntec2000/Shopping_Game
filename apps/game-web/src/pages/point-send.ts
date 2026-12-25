/** 내 포인트를 까까바 앱으로 보내 1,000원 할인권으로 바꾸기. 할인권은 까까바 앱에서 쓰고, 현금으로는 바뀌지 않는다 */
import { api } from '../api/index.ts';
import { maxVouchers, sendWrong, type PointApp, type PointSend } from '../market/point-send.ts';
import { acts, fmtNum, h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { openModal } from '../ui/modal.ts';
import { qrImg } from '../ui/qr.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { claimBtn, loading, retryView, showError } from './common.ts';
import { linkBox } from './exchange.ts';
import { slideBtn } from '../ui/alive.ts';

const status = (i: PointSend) => i.status === 'done' ? '할인권으로 받았어요' : i.status === 'returned' ? '돌려받았어요' : i.cancelling ? '취소를 부탁했어요' : '까까바 앱이 받는 중이에요';
export function pointSendPage(): Page {
  const el = h('div', { class: 'xc ps' }, loading()), day = new Intl.DateTimeFormat(locale(), { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }); let stop = () => {};
  const post = async (path: string, body: unknown = {}) => { const r = await api.raw<PointApp>('POST', path, body); void refreshPoints(); draw(r); return r; };
  const draw = (x: PointApp) => {
    stop(); stop = () => {};
    let body: HTMLElement;
    if (!x.linked) { const k = linkBox(() => void load()); stop = k.stop; body = k.el; }
    else if (!x.confirmed) body = h('section', { class: 'sheet ps__who' }, h('h2', {}, '내 까까바 계정이 맞나요?'),
      h('p', { class: 'ps__name' }, x.nameHint ?? '이름 없음'), h('p', { class: 'muted' }, '맞을 때만 포인트를 보낼 수 있어요. 모르는 이름이면 아니에요를 눌러 주세요.'),
      h('div', { class: 'ps__row' }, claimBtn('아니에요', false, async () => { await post('/v1/points/app/confirm', { yes: false }); toast('연결을 끊었어요.'); }),
        claimBtn('맞아요', false, async () => { await post('/v1/points/app/confirm', { yes: true }); toast('연결을 확인했어요.'); })));
    else {
      const max = maxVouchers(x); let n = Math.min(1, max);
      const count = h('b', { class: 'num', 'aria-live': 'polite' }), cost = h('small', { class: 'muted num' });
      const step = (d: number, label: string) => { const b = h('button', { class: 'btn btn--ghost ps__step', type: 'button', 'aria-label': label }, d < 0 ? '−' : '+'); b.addEventListener('click', () => { n = Math.max(1, Math.min(max, n + d)); show(); }); return b; };
      const minus = step(-1, '한 장 빼기'), plus = step(1, '한 장 더하기');
      const show = () => { count.textContent = tr(`${n}장`); cost.textContent = tr(`${fmtNum(n * x.rate)}P → ${fmtNum(n * x.faceValueWon)}원 할인권`); (minus as HTMLButtonElement).disabled = n <= 1; (plus as HTMLButtonElement).disabled = n >= max; };
      const send = claimBtn('할인권으로 보내기', max < 1, async () => {
        const bad = sendWrong(n, x); if (bad) { toast(bad, 'err'); return; }
        const m = openModal(h('section', { class: 'sheet' }, h('h2', {}, '까까바 앱으로 보내기'),
          h('p', {}, `${fmtNum(n * x.rate)}P를 ${fmtNum(x.faceValueWon)}원 할인권 ${n}장으로 보낼까요?`),
          h('p', { class: 'muted' }, '까까바 앱이 받기 전에는 취소할 수 있어요. 할인권은 까까바 앱에서 쓰고, 현금으로는 바꿀 수 없어요.'),
          slideBtn('밀어서 보내기', async () => { try { await post('/v1/points/app', { vouchers: n }); m.close(); toast('보냈어요. 까까바 앱에서 할인권을 확인해 주세요.'); } catch (e) { showError(e); } }, { what: '보내기' })), { label: '할인권으로 보내기' });
      });
      if (max >= 1) show();
      body = h('section', { class: 'sheet' }, h('h2', {}, '할인권으로 바꾸기'),
        h('p', { class: 'muted' }, `${fmtNum(x.rate)}P가 ${fmtNum(x.faceValueWon)}원 할인권 1장이에요. 오늘 ${fmtNum(x.dayLeft)}P까지 바꿀 수 있어요.`),
        max >= 1 ? h('div', { class: 'ps__pick' }, minus, count, plus) : h('p', { class: 'muted' }, `바꿀 수 있는 포인트가 ${fmtNum(x.rate)}P보다 적거나 오늘 한도를 다 썼어요.`),
        max >= 1 ? cost : null, acts(send,
        h('button', { class: 'btn btn--ghost ps__unlink', type: 'button', onclick: () => { void post('/v1/link/unlink').then(() => toast('연결을 끊었어요. 다시 이으려면 7일 뒤에 할 수 있어요.'), (e: Error) => toast(e.message, 'err')); } }, '까까바 연결 끊기')));
    }
    const item = (i: PointSend) => h('li', {}, h('b', { class: 'num' }, `${i.vouchers}장`), h('span', { class: 'num' }, `${fmtNum(i.points)}P`), h('span', {}, raw(day.format(new Date(i.at)))),
      h('span', { class: `tag${i.status === 'pending' ? ' tag--pending' : ''}` }, status(i)),
      i.status === 'pending' && !i.cancelling ? claimBtn('취소', false, async () => { await post(`/v1/points/app/${i.id}/cancel`); toast('취소했어요. 까까바 앱이 이미 받았으면 그쪽 답을 기다려요.'); }) : null,
      i.code ? h('div', { class: 'ps__code' }, qrImg(i.code, '할인권 교환 코드 QR', 192), h('div', {}, h('small', { class: 'muted' }, '까까바 앱에 넣는 교환 코드'), h('b', {}, i.code),
        h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => void navigator.clipboard.writeText(i.code!).then(() => toast('교환 코드를 복사했어요'), () => toast('복사하지 못했어요. 코드를 직접 적어 주세요.', 'err')) }, '코드 복사'))) : null);
    set(el, h('section', { class: 'sheet xc__hero' },
      h('p', { class: 'xc__pts num' }, h('span', {}, '내 포인트'), h('b', {}, `${fmtNum(x.points)}P`)),
      h('p', { class: 'xc__pts num ps__ex' }, h('span', {}, '바꿀 수 있는 포인트'), h('b', {}, `${fmtNum(x.exchangeable)}P`)),
      h('p', { class: 'muted' }, '출석, 가입·친구 초대, 가게 스탬프, 광고 확인, 영상 끝까지 보기로 받은 포인트만 바꿀 수 있어요. 게임·미션·활동·봉투로 받은 포인트는 바꿀 수 없어요.')), body,
      x.items.length ? h('section', { class: 'sheet' }, h('h2', {}, '보낸 기록'), h('ul', { class: 'cbox ps__list' }, ...x.items.map(item))) : null);
  };
  const load = async () => { try { await loadFeatures(); if (!featureOn('apppoints')) { set(el, h('p', { class: 'muted' }, '업데이트 중이에요. 모은 포인트는 그대로 있어요.')); return; } draw(await api.raw<PointApp>('GET', '/v1/points/app')); } catch { set(el, retryView(load)); } };
  void load(); return { el, title: '까까바 할인권으로 보내기', dispose: () => stop() };
}
