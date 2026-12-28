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
  // 활동 포인트(친구 추가, 게임, 글쓰기 등): 한 번에 몇 P, 하루 한 사람 최대 몇 P. 0이면 제한 없음
  const act = h('div', {}); box.append(act);
  void c.req<{ points: number; dayCap: number; msgPoints?: number; adShow?: number; adView?: number; adSeconds?: number; events?: Record<string, number> }>('GET', 'activity-policy').then((ap) => {
    const ap1 = c.inp({ type: 'number', min: 0, max: 1000, value: ap.points }), cap = c.inp({ type: 'number', min: 10000, max: 100000, step: 10000, value: ap.dayCap }), keep = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '저장');
    const has = typeof ap.msgPoints === 'number', msg = c.inp({ type: 'number', min: 0, max: 100, value: ap.msgPoints ?? 1 }), show = c.inp({ type: 'number', min: 0, max: 1000, value: ap.adShow ?? 10 }), view = c.inp({ type: 'number', min: 0, max: 10000, value: ap.adView ?? 100 }), secs = c.inp({ type: 'number', min: 3, max: 60, value: ap.adSeconds ?? 10 });
    const EV: Record<string, string> = { like: '좋아요 누르기', chonAsk: '1촌 신청', visit: '방문 받기', comment: '댓글 쓰기', share: '공유', browse: '둘러보기', media: '사진·영상 스토리', post: '짧은 글(20자 아래는 1P)', chon: '1촌 맺기(둘 다)', friend: '친구 추가', blog: '긴 블로그 글', profile: '프로필 완성(한 번)', invite: '초대한 사람 가입(둘 다)', gotLike: '좋아요 받기', gotComment: '댓글 받기', gotShare: '공유 받기', likes10: '좋아요 10개 달성', likes50: '좋아요 50개 달성', likes100: '좋아요 100개 달성', play: '얼굴 놀이·윷놀이', sing: '노래방 노래', walk: '걷기 기록', sleep: '잠 기록', call: '1분 넘는 통화', photo: '사진첩에 사진 담기', greet: '축하 카드 보내기', plan: '일정·예약 적기', join: '모임 들어가기', test: '성격 유형 테스트', air: '방송 5분 넘게', hot: '날마다 두 배가 되는 활동 수' };
    const evIn = Object.fromEntries(Object.entries(ap.events ?? {}).map(([k, v]) => [k, c.inp({ type: 'number', min: 0, max: k === 'hot' ? 10 : 1000, value: v })]));
    c.act(keep, async () => {
      const events = Object.fromEntries(Object.entries(evIn).map(([k, el]) => [k, Number(el.value)]));
      if (Object.entries(events).some(([k, v]) => !Number.isInteger(v) || v < 0 || v > (k === 'hot' ? 10 : 1000))) throw new Error('활동별 포인트는 0~1,000, 두 배 활동 수는 0~10으로 적어 주세요.');
      const p = Number(ap1.value), d = Number(cap.value); if (!Number.isInteger(p) || p < 0 || p > 1000 || !Number.isInteger(d) || d < 0 || d > 1000000) throw new Error('한 번에 0~1,000P, 하루 0~1,000,000P로 적어 주세요.');
      if (!confirm(d ? `${p ? `모든 활동에 ${p}P` : '활동마다 정한 값'}, 한 사람 하루 ${n(d)}P까지 줄까요?` : `${p ? `모든 활동에 ${p}P` : '활동마다 정한 값'}, 하루 제한 없이 줄까요?`)) return; const more = has ? { msgPoints: Number(msg.value), adShow: Number(show.value), adView: Number(view.value), adSeconds: Number(secs.value) } : {};
      if (Object.values(more).some((v) => !Number.isInteger(v) || v < 0)) throw new Error('톡 글과 광고 값은 0 이상 정수로 적어 주세요.');
      await c.req('POST', 'activity-policy', { points: p, dayCap: d, ...more, ...(ap.events ? { events } : {}) }); c.toast('저장했어요');
    });
    act.replaceChildren(h('h3', { class: 'ad-h3' }, '활동 포인트와 하루 한도'), h('p', { class: 'ad-sub' }, '친구 추가, 게임 한 판, 글쓰기 같은 활동에 주는 포인트예요. 하루 한도를 0으로 두면 제한이 없어요. 같은 친구를 다시 더하는 것처럼 같은 일은 한 번만 줘요.'),
      h('div', { class: 'ad-grid' }, c.field('모든 활동 한 값 (P)', ap1, '0이면 활동마다 정한 값'), c.field('한 사람 하루 최대 (P)', cap, '0은 제한 없음')),
      has ? h('div', { class: 'ad-grid' }, c.field('톡 글 하나에 (P)', msg, '0~100, 1분에 20개까지'), c.field('대화 속 광고가 보이면 (P)', show, '같은 광고 하루 한 번'), c.field('광고 화면을 끝까지 보면 (P)', view, '같은 광고 하루 한 번'), c.field('광고 화면 타이머 (초)', secs, '3~60')) : '',
      ap.events ? h('details', {}, h('summary', {}, '활동 하나마다 주는 포인트'), h('div', { class: 'ad-grid' }, ...Object.entries(evIn).map(([k, el]) => c.field(EV[k] ?? k, el, k === 'hot' ? '0~10' : '0~1,000')))) : '',
      h('div', { class: 'ad-actions' }, keep));
  }).catch(() => act.replaceChildren(h('h3', { class: 'ad-h3' }, '활동 포인트와 하루 한도'), h('p', { class: 'ad-empty' }, '서버에 이 설정이 아직 없어요. 코덱스 설치가 끝나면 보여요.')));
  box.append(h('h3', { class: 'ad-h3' }, '지금 할 일'), c.table(['확인 기다리는 톡 주문', '반품 요청', '심사 기다리는 광고'], [[home.tasks.orders, home.tasks.returns, home.tasks.campaigns]]),
    h('h3', { class: 'ad-h3' }, '최근 7일 광고 적립'), c.table(['날짜', '확인한 광고', '준 포인트'], home.daily.map((d) => [d.day, n(d.views), `${n(d.points)}P`])),
    h('h3', { class: 'ad-h3' }, '최근 7일 톡 주문'), c.table(['주문 종류', '주문', '비율'], home.channels.map((x) => [WAY[x.channel] ?? x.channel, n(x.count), `${x.percent}%`]), '최근 7일 동안 주문이 없어요'),
    h('h3', { class: 'ad-h3' }, '광고 시청 포인트'), h('p', { class: 'ad-sub' }, '저장하면 바로 바뀌어요. 이미 준 포인트와 하루 전체 한도는 그대로예요.'), h('div', { class: 'ad-grid' }, c.field('한 번 보면 (P)', points, '0~100'), c.field('하루에 몇 번', limit, '0~10')), h('div', { class: 'ad-actions' }, save),
    h('h3', { class: 'ad-h3' }, '할인권 발급 내역'), h('p', { class: 'ad-sub' }, '최근 100건이고, 회원 이름은 앞 두 글자만 보여요.'), c.table(['회원', '할인권', '상태', '언제'], issues.map((i) => [i.member, i.itemId, i.status, new Date(i.at).toLocaleString('ko-KR')])));
};
