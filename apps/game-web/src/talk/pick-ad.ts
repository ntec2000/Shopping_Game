/**
 * 고른 관심사에 맞는 광고 한 장: 대화 목록 사이와 쇼핑몰 홈. 말풍선 안에는 넣지 않는다.
 * 고르기는 이 기기에서만 하고(app/likes.ts), 대화 글은 보지 않는다. 동의하기 전에는 광고 대신 한 번만 묻는다.
 */
import './pick-ad.css';
import { h, tr } from '../ui/dom.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { featureOn } from '../ui/features.ts';
import { watchAd } from '../stats/seen.ts';
import { cardBadge, CTX_ORIGIN, ctxActive, type CtxEntry } from './app/context-ads.ts';
import { todayPick, whyOf } from './app/likes.ts';
import { ctxPrefs, likes, mine, muteCard, openCtxSetting } from './room-tools.ts';
import { client } from './session.ts';
import { icClose } from '../ui/icons.ts';
import { t } from './i18n/index.ts';

const askKey = () => `kkb-ctx-ask:${client?.session.userId ?? ''}`;
const later = () => { try { return localStorage.getItem(askKey()) === '1'; } catch { return true; } };
/* 오늘 포인트를 받은 광고: 단추 글을 숨긴다. 하루 한 번은 서버가 지킨다 */
const paidKey = () => `kkb-adpaid:${client?.session.userId ?? ''}`, day = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const paidIds = (): string[] => { try { const v = JSON.parse(localStorage.getItem(paidKey()) ?? '{}') as { day?: string; ids?: string[] }; return v.day === day() && Array.isArray(v.ids) ? v.ids : []; } catch { return []; } };
const markPaid = (id: string) => { try { localStorage.setItem(paidKey(), JSON.stringify({ day: day(), ids: [...paidIds(), id] })); } catch { /* 글만 남는다 */ } };
const close = (label: string, fn: () => void) => h('button', { class: 'pick-x', type: 'button', 'aria-label': label, onclick: fn }, icClose());

function ad(e: CtxEntry, after: () => void): HTMLElement {
  const paid = e.kind === 'ad' && featureOn('activity') && featureOn('adpoints') && !paidIds().includes(e.id);
  const link = h('a', { class: 'pick-go', href: e.route }, h('span', { class: 'pick-pic' }, emoji3d(e.emoji ?? '✨', 36)),
    h('span', { class: 'pick-t' }, h('span', { class: 'pick-tag' }, cardBadge({ label: e.kind }, t)), h('b', {}, e.title), e.sub ? h('small', {}, e.sub) : null, paid ? h('span', { class: 'pick-p' }, '보고 포인트 받기') : null));
  if (e.kind === 'ad') { // 누르면 메시지 아래 카드와 같은 광고 화면: 10초를 채우고 '완료'를 눌러야 포인트
    watchAd(link, e.id);
    link.addEventListener('click', (ev) => { ev.preventDefault(); void import('./talk-points.ts').then((x) => x.openAdView({ ...e, url: CTX_ORIGIN + e.route }, () => { markPaid(e.id); after(); })); });
  }
  return h('div', { class: 'pick' }, link, close('이 광고 그만 보기', () => { muteCard(e); after(); }),
    h('button', { class: 'pick-why', type: 'button', onclick: () => openCtxSetting(after) }, tr('고른 관심사: {0}').replace('{0}', tr(whyOf(e, likes()))), ' · ', tr('광고 끄기')));
}
function ask(after: () => void): HTMLElement {
  return h('div', { class: 'pick pick--ask' }, h('span', { class: 'pick-t' }, h('b', {}, '고른 관심사에 맞는 광고를 볼까요?'), h('small', {}, '대화 내용은 읽지 않고, 언제든 끌 수 있어요.')),
    close('다음에 정하기', () => { try { localStorage.setItem(askKey(), '1'); } catch { /* 이번 화면에서만 닫힌다 */ } after(); }),
    h('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: () => openCtxSetting(after) }, '보고 정하기'));
}

/** 자리 하나를 맡는다. 부를 때마다 지금 보일 것을 주고, 바뀐 것이 없으면 같은 요소를 돌려준다(다시 그려도 깜빡이지 않게) */
export function pickSlot(after: () => void = () => {}): () => HTMLElement | null {
  let was = '', el: HTMLElement | null = null;
  return () => {
    const l = likes(), on = ctxActive(ctxPrefs()), e = client && on ? todayPick(mine(50), Date.now()) : undefined;
    const key = !client || !l.picked.length ? '' : on ? e ? `${e.id} ${l.picked.join()} ${featureOn('adpoints')} ${paidIds().includes(e.id)}` : '' : later() ? '' : 'ask';
    if (key !== was) { was = key; el = !key ? null : e ? ad(e, after) : ask(after); }
    return el;
  };
}
