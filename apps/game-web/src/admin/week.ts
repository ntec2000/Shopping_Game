/** 관리자: 최근 7일 현황, 광고 시청 포인트, 할인권 발급 내역 (docs/API-DESIGN.md의 designadmin) */
import { h } from '../ui/dom.ts';
import type { Ctx } from './community.ts';

interface Home { daily: { day: string; views: number; points: number }[]; channels: { channel: string; count: number; percent: number }[]; tasks: { orders: number; returns: number; campaigns: number } }
interface Policy { points: number; dailyLimit: number }
interface Issue { member: string; itemId: string; status: string; at: number }
const WAY: Record<string, string> = { delivery: '배달', parcel: '택배', pickup: '픽업', visit: '방문 예약', gift: '선물', trip: '여행', quote: '견적' }, n = (v: number) => v.toLocaleString('ko-KR');

export const week = (c: Ctx) => async (box: HTMLElement) => {
  let all: [Home, Policy, { issues: Issue[] }];
  try { all = await Promise.all([c.req<Home>('GET', 'home'), c.req<Policy>('GET', 'reward-policy'), c.req<{ issues: Issue[] }>('GET', 'coupon-issues')]); }
  catch (e) { if (!c.isStatus(e, 404)) throw e; box.append(h('p', { class: 'ad-empty' }, '아직 꺼져 있어요. 기능 켜기·끄기에서 "관리자 7일 현황"을 켜 주세요.')); return; }
  const [home, policy, { issues }] = all, points = c.inp({ type: 'number', min: 0, max: 100, value: policy.points }), limit = c.inp({ type: 'number', min: 0, max: 10, value: policy.dailyLimit }), save = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '저장');
  c.act(save, async () => {
    const p = Number(points.value), l = Number(limit.value); if (!points.value || !limit.value || !Number.isInteger(p) || p < 0 || p > 100 || !Number.isInteger(l) || l < 0 || l > 10) throw new Error('한 번에 0~100P, 하루 0~10회로 적어 주세요.');
    if (!confirm(`광고를 한 번 보면 ${p}P, 하루 ${l}회까지 줄까요?`)) return; await c.req('POST', 'reward-policy', { points: p, dailyLimit: l }); c.toast('저장했어요');
  });
  box.append(h('h3', { class: 'ad-h3' }, '지금 할 일'), c.table(['확인 기다리는 톡 주문', '반품 요청', '심사 기다리는 광고'], [[home.tasks.orders, home.tasks.returns, home.tasks.campaigns]]),
    h('h3', { class: 'ad-h3' }, '최근 7일 광고 적립'), c.table(['날짜', '확인한 광고', '준 포인트'], home.daily.map((d) => [d.day, n(d.views), `${n(d.points)}P`])),
    h('h3', { class: 'ad-h3' }, '최근 7일 톡 주문'), c.table(['주문 종류', '주문', '비율'], home.channels.map((x) => [WAY[x.channel] ?? x.channel, n(x.count), `${x.percent}%`]), '최근 7일 동안 주문이 없어요'),
    h('h3', { class: 'ad-h3' }, '광고 시청 포인트'), h('p', { class: 'ad-sub' }, '저장하면 바로 바뀌어요. 이미 준 포인트와 하루 전체 한도는 그대로예요.'), h('div', { class: 'ad-grid' }, c.field('한 번 보면 (P)', points, '0~100'), c.field('하루에 몇 번', limit, '0~10')), h('div', { class: 'ad-actions' }, save),
    h('h3', { class: 'ad-h3' }, '할인권 발급 내역'), h('p', { class: 'ad-sub' }, '최근 100건이고, 회원 이름은 앞 두 글자만 보여요.'), c.table(['회원', '할인권', '상태', '언제'], issues.map((i) => [i.member, i.itemId, i.status, new Date(i.at).toLocaleString('ko-KR')])));
};
