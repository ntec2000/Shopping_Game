/** 즉시 구매, 가격 제안, 견적 받기(역경매) */
import '../deals.css';
import { fmtNum, fmtWon, h, raw, set, toast, locale } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { Page } from '../ui/shell.ts';
import { api } from '../api/index.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { auctionTabs } from './bid.ts';
import { claimBtn, loading, retryView } from './common.ts';
import { nameYourPrice } from '../talk/app/auction2.ts';
import { askWrong, sortQuotes, type Ask, type Deal, type Deals } from '../market/deal.ts';

export function dealsPage(): Page {
  const body = h('div', { class: 'dl' }, loading()), when = new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric', hour: 'numeric' }); let data: Deals;
  const post = async (path: string, b: object = {}) => { data = await api.raw<Deals>('POST', path, b); draw(); };
  const money = (label: string, value = '') => h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: 1000, step: 100, 'aria-label': label, placeholder: label, value });
  const form = (title: string, kids: (HTMLElement | null)[], ok: string, run: () => Promise<void>) => { const m = openModal(h('section', { class: 'sheet dl-form' }, h('h2', {}, title), ...kids, claimBtn(ok, false, async () => { await run(); m.close(); })), { label: title }); };
  const card = (d: Deal) => {
    const over = d.until <= Date.now() || d.left < 1;
    return h('article', { class: 'sheet dl-card' }, h('span', { class: 'dl-pic', 'aria-hidden': 'true' }, d.emoji), h('div', {}, h('h2', {}, raw(d.name)), h('small', {}, raw(d.store), ` · ${fmtNum(d.left)}개 남음 · ${when.format(d.until)}까지`)),
      h('p', { class: 'dl-price' }, h('s', {}, fmtWon(d.list)), h('b', {}, fmtWon(d.now))),
      d.offers.length ? h('p', { class: 'muted' }, d.offers.map((o) => `${fmtWon(o.amount)} ${o.ok ? '받았어요' : '거절했어요'}`).join(', ')) : null,
      d.got !== null ? h('p', { class: 'dl-got' }, `${fmtWon(d.got)} 할인권을 받았어요. 매장에서 이 가격으로 결제해요.`) : over ? h('p', { class: 'muted' }, '마감했어요.') : h('div', { class: 'dl-act' },
        h('button', { class: 'btn', type: 'button', onclick: () => form('즉시 구매', [h('p', {}, raw(d.name)), h('p', {}, `${fmtWon(d.now)}에 살 수 있는 할인권을 받아요. 돈은 매장에서 내요.`)], '할인권 받기', async () => { await post(`/v1/deals/item/${d.id}/buy`); toast('할인권을 받았어요.'); }) }, '즉시 구매'),
        h('button', { class: 'btn btn--ghost', type: 'button', disabled: d.tries < 1, onclick: () => { const n = money('부를 가격 (원)'); form('가격 제안', [h('p', {}, raw(d.name)), n, h('p', { class: 'muted' }, `매장이 받을 수 있는 가격이면 바로 받아요. 오늘 ${d.tries}번 남았어요.`)], '제안하기', async () => {
          nameYourPrice(d.now, Number(n.value), d.offers.length); await post(`/v1/deals/item/${d.id}/offer`, { amount: Number(n.value) }); toast(data.deals.find((x) => x.id === d.id)?.got != null ? '매장이 제안을 받았어요.' : '이 가격은 어렵대요.'); }); } }, d.tries < 1 ? '오늘 제안 끝' : '가격 제안')));
  };
  const ask = (a: Ask) => {
    const won = a.quotes.find((q) => q.id === a.picked), over = a.until <= Date.now();
    return h('article', { class: 'sheet dl-ask' }, h('h2', {}, raw(a.what)), h('small', {}, `예산 ${fmtWon(a.budget)} · ${when.format(a.until)}까지`),
      won ? h('p', { class: 'dl-got' }, raw(won.store), ` ${fmtWon(won.price)}으로 정했어요.`) : h('ul', {}, ...sortQuotes(a).map((q, i) => h('li', {}, h('div', {}, h('b', {}, fmtWon(q.price)), i === 0 && q.price <= a.budget ? h('em', {}, '가장 싸요') : null, h('small', {}, raw(`${q.store} · ${q.note}`))), over ? null : claimBtn('고르기', false, () => post(`/v1/deals/ask/${a.id}/pick`, { quote: q.id })))), a.quotes.length ? null : h('li', {}, '매장 답을 기다리고 있어요.')),
      (() => { const b = claimBtn('지우기', false, () => post(`/v1/deals/ask/${a.id}/close`)); b.className = 'link'; return b; })());
  };
  const draw = () => set(body, auctionTabs('deals'), h('p', { class: 'muted' }, '앱에서는 돈을 받지 않아요. 정해진 가격의 할인권을 받고 매장에서 결제해요.'), ...data.deals.map(card),
    h('section', { class: 'sheet' }, h('h2', {}, '견적 받기'), h('p', {}, '필요한 것과 예산을 적으면 매장들이 가격을 불러요. 마음에 드는 곳을 고르세요.'), h('button', { class: 'btn btn--block', type: 'button', onclick: () => {
      const what = h('input', { class: 'input', maxlength: 100, 'aria-label': '필요한 것', placeholder: '예: 토요일 단체 도시락 10개' }), n = money('예산 (원)');
      form('견적 받기', [what, n, h('p', { class: 'muted' }, '전화번호나 주소는 적지 마세요.')], '견적 요청하기', async () => {
        const bad = askWrong(what.value, Number(n.value), data.asks.filter((a) => !a.picked && a.until > Date.now()).length); if (bad) throw new Error(bad);
        await post('/v1/deals/ask', { what: what.value, budget: Number(n.value) }); toast('견적을 요청했어요.'); void load();
      });
    } }, '견적 요청하기')), ...data.asks.map(ask));
  const load = async () => { try { await loadFeatures(); if (!featureOn('deals')) { set(body, auctionTabs('deals'), h('p', { class: 'muted' }, '업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.')); return; } data = await api.raw<Deals>('GET', '/v1/deals'); draw(); } catch (e) { set(body, retryView(load, e)); } };
  void load(); return { el: body, title: '가격 제안과 견적' };
}
