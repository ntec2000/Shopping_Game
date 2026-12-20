/** 내 포인트를 까까바 앱으로 보내기. 보낸 포인트를 쓰거나 바꾸는 것은 까까바 앱에서 한다 */
import { api } from '../api/index.ts';
import { SEND, sendWrong, type PointApp, type SendStatus } from '../market/point-send.ts';
import { fmtNum, h, locale, raw, set, toast } from '../ui/dom.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { openModal } from '../ui/modal.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { claimBtn, loading, retryView } from './common.ts';
import { linkBox } from './exchange.ts';

const STATUS: Record<SendStatus, string> = { pending: '까까바 앱이 받는 중이에요', done: '까까바 앱에 들어갔어요', returned: '돌려받았어요' };
export function pointSendPage(): Page {
  const el = h('div', { class: 'xc' }, loading()), day = new Intl.DateTimeFormat(locale(), { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }); let stop = () => {};
  const draw = (x: PointApp) => {
    stop(); stop = () => {};
    const inp = h('input', { class: 'inp num', inputmode: 'numeric', maxlength: 9, value: String(Math.max(SEND.min, Math.floor(Math.min(x.points, x.dayLeft) / SEND.step) * SEND.step)) });
    const send = claimBtn('까까바 앱으로 보내기', false, async () => {
      const n = /^\d{1,9}$/.test(inp.value.trim()) ? Number(inp.value.trim()) : NaN, bad = sendWrong(n, x); if (bad) { toast(bad, 'err'); return; }
      const m = openModal(h('section', { class: 'sheet' }, h('h2', {}, '포인트 보내기'), h('p', {}, `${fmtNum(n)}P를 까까바 앱으로 보낼까요? 보낸 포인트는 되돌릴 수 없어요.`),
        claimBtn('보내기', false, async () => { const r = await api.raw<PointApp>('POST', '/v1/points/app', { points: n }); m.close(); void refreshPoints(); draw(r); toast('포인트를 보냈어요.'); })), { label: '포인트 보내기' });
    });
    let body: HTMLElement; if (x.linked) body = h('section', { class: 'sheet' }, h('label', { class: 'field' }, '보낼 포인트', inp), h('small', { class: 'muted' }, `오늘 ${fmtNum(x.dayLeft)}P까지 보낼 수 있어요.`), send);
    else { const k = linkBox(() => void load()); stop = k.stop; body = k.el; }
    set(el, h('section', { class: 'sheet xc__hero' }, h('p', { class: 'xc__pts num' }, h('span', {}, '내 포인트'), h('b', {}, `${fmtNum(x.points)}P`)), h('p', { class: 'muted' }, '여기서 모은 포인트를 까까바 앱으로 보내요. 쓰거나 바꾸는 것은 까까바 앱에서 해요.')), body,
      x.items.length ? h('section', { class: 'sheet' }, h('h2', {}, '보낸 기록'), h('ul', { class: 'cbox' }, ...x.items.map((i) => h('li', {}, h('b', { class: 'num' }, `${fmtNum(i.points)}P`), h('span', {}, raw(day.format(new Date(i.at)))), h('span', { class: `tag${i.status === 'pending' ? ' tag--pending' : ''}` }, STATUS[i.status]))))) : null);
  };
  const load = async () => { try { await loadFeatures(); if (!featureOn('apppoints')) { set(el, h('p', { class: 'muted' }, '까까바 앱으로 포인트 보내기를 준비하고 있어요. 모은 포인트는 그대로 있어요.')); return; } draw(await api.raw<PointApp>('GET', '/v1/points/app')); } catch { set(el, retryView(load)); } };
  void load(); return { el, title: '까까바 앱으로 보내기', dispose: () => stop() };
}
