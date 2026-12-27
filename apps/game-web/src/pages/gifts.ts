/** 선물함: 받은 선물과 보낸 선물 */
import { h, raw, set, locale } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { blank } from '../ui/blank.ts';
import { icGift } from '../ui/icons.ts';
import { api } from '../api/index.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { viewGift } from '../talk/gift.ts';
import { STATUS, type Gift } from '../talk/gift-data.ts';

export function giftsPage(): Page {
  const list = h('div', { role: 'status' }), tabs = h('div', { class: 'pc-pills', role: 'group', 'aria-label': '선물함' }), day = new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric' });
  let rows: Gift[] = [], tab: 'wait' | 'got' | 'sent' = 'wait';
  const draw = () => {
    const pick = { wait: rows.filter((g) => !g.sent && g.status === 'waiting'), got: rows.filter((g) => !g.sent && g.status !== 'waiting'), sent: rows.filter((g) => g.sent) };
    set(tabs, ...([['wait', '받을 선물'], ['got', '받은 선물'], ['sent', '보낸 선물']] as const).map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === tab), onclick: () => { tab = k; draw(); } }, `${l} ${pick[k].length}`)));
    set(list, pick[tab].length ? h('ul', {}, ...pick[tab].map((g) => h('li', {}, h('button', { type: 'button', onclick: () => void viewGift(g, () => void load()).catch(fail) }, h('span', { 'aria-hidden': 'true' }, g.kind === 'coupon' ? '🎟️' : '🎁'), h('div', {}, h('b', {}, raw(g.title)), h('small', {}, raw(`${g.who} · ${day.format(g.at)}`))), h('small', {}, STATUS[g.status])))))
      : blank(icGift, tab === 'sent' ? '아직 보낸 선물이 없어요. 대화방의 더하기에서 선물을 보낼 수 있어요.' : '아직 선물이 없어요.'));
  };
  const fail = (e: unknown) => set(list, blank(icGift, e instanceof Error ? e.message : '선물함을 열지 못했어요.', '', h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => void load().catch(fail) }, '다시 불러오기')));
  const load = async () => { await loadFeatures(); if (!featureOn('talkgift')) { set(list, blank(icGift, '업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.')); return; } rows = (await api.raw<{ rows: Gift[] }>('GET', '/v1/talk-gifts')).rows; draw(); };
  void load().catch(fail);
  return { el: h('div', { class: 'gift-page' }, tabs, list), title: '선물함' };
}
