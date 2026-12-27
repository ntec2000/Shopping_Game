/**
 * 관리자: 톡·커뮤니티·쇼핑몰 관리 화면 (신고 처리·회원 제재·톡 관리·쇼핑몰 주문).
 * 서버 경로는 Codex 담당(docs/tasks-talk-codex.md 4장). 서버가 아직 없으면(404) "서버 준비 중"을 보여 준다.
 */
import { h } from '../ui/dom.ts';
import { HOBBIES } from '../talk/app/likes.ts';
import { loadCatalog } from '../talk/app/context-ads.ts';

type J = Record<string, any>;
export interface Ctx {
  req: <T = J>(method: 'GET' | 'POST', path: string, body?: unknown) => Promise<T>;
  toast: (m: string, bad?: boolean) => void;
  act: (btn: HTMLButtonElement, fn: () => Promise<unknown>) => void;
  table: (head: string[], rows: (Node | string | number | null)[][], empty?: string) => HTMLElement;
  inp: (attrs?: J) => HTMLInputElement;
  field: (label: string, input: HTMLElement, hint?: string) => HTMLElement;
  kst: (utc: string | null) => string;
  isStatus: (e: unknown, s: number) => boolean;
}

const REASON: Record<string, string> = { spam: '도배·광고', abuse: '욕설·괴롭힘', sexual: '음란', scam: '사기', illegal: '불법 거래', minor: '청소년 위험', privacy: '개인정보 노출', other: '기타', fake: '가짜 의심', brand: '상표·로고 무단', likeness: '초상 무단', unofficial: '비공식을 공식처럼' };
const KIND: Record<string, string> = { user: '회원', message: '톡 메시지', room: '톡 방', post: '동네 글', listing: '중고 거래', review: '리뷰', live: '라이브 경매', groupbuy: '공동구매', goods: '굿즈 상품' };
const SANCTION: Record<string, string> = { warn: '경고', mute: '말 막기', suspend: '이용 정지', ban: '영구 정지' };
const ORDER: Record<string, string> = { placed: '새 주문', accepted: '접수', ready: '준비 완료', picked: '수령', canceled: '취소', noshow: '안 옴' };
const NEXT: Record<string, [string, string][]> = { placed: [['accept', '접수'], ['cancel', '취소']], accepted: [['ready', '준비 완료'], ['cancel', '취소']], ready: [['picked', '수령 확인'], ['noshow', '안 옴']] };

/** 서버가 아직 없을 때 */
async function guard(c: Ctx, box: HTMLElement, fn: () => Promise<void>) {
  try { await fn(); }
  catch (e) {
    if (c.isStatus(e, 404)) box.replaceChildren(h('p', { class: 'ad-empty' }, '서버 기능이 아직 준비 중이에요 (Codex 작업: docs/tasks-talk-codex.md).'));
    else throw e;
  }
}
const sel = (opts: [string, string][], value = '') => {
  const s = h('select', { class: 'ad-input' }, ...opts.map(([v, t]) => h('option', { value: v }, t))) as HTMLSelectElement;
  s.value = value; return s;
};
const btn = (label: string, cls = 'ad-btn ad-btn--small') => h('button', { class: cls, type: 'button' }, label) as HTMLButtonElement;

export function reports(c: Ctx) {
  return async (box: HTMLElement) => guard(c, box, async () => {
    const status = sel([['open', '처리 전'], ['hidden', '숨김'], ['actioned', '조치함'], ['dismissed', '문제 없음']], 'open');
    const list = h('div', {});
    const load = async () => {
      const r = await c.req<{ rows: J[] }>('GET', `reports?status=${status.value}`);
      list.replaceChildren(c.table(['신고 시각', '대상', '사유', '신고 수', '내용', '처리'], r.rows.map((x) => {
        const memo = c.inp({ placeholder: '처리 메모', maxlength: 200 });
        const acts = h('div', { class: 'ad-row' }, memo);
        if (x.status === 'open') for (const [a, t, danger] of [['hide', '숨기기', true], ['action', '조치함', true], ['dismiss', '문제 없음', false]] as const) {
          const b = btn(t, `ad-btn ad-btn--small${danger ? ' ad-btn--danger' : ''}`);
          c.act(b, async () => { await c.req('POST', `reports/${x.id}/${a}`, { memo: memo.value.trim() }); c.toast(`${t} 처리했어요`); await load(); });
          acts.append(b);
        }
        return [c.kst(x.createdAt), `${KIND[x.kind] ?? x.kind} · ${x.targetId}`, REASON[x.reason] ?? x.reason, String(x.count ?? 1), String(x.detail ?? '').slice(0, 120), acts];
      }), '처리할 신고가 없어요'));
    };
    status.addEventListener('change', () => void load());
    box.append(h('p', { class: 'ad-sub' }, '같은 대상이 3명 이상에게 신고되면 앱에서 먼저 가려져요. 최종 판단은 여기서 해요. 모든 처리는 변경 기록에 남아요.'), h('div', { class: 'ad-row' }, status), list);
    await load();
  });
}

export function sanctions(c: Ctx) {
  return async (box: HTMLElement) => guard(c, box, async () => {
    const uid = c.inp({ placeholder: '회원 ID (kg) 또는 톡 아이디 @이름:서버' });
    const kind = sel(Object.entries(SANCTION) as [string, string][], 'warn');
    const days = sel([['1', '1일'], ['3', '3일'], ['7', '7일'], ['30', '30일'], ['0', '기한 없음']], '3');
    const reason = c.inp({ placeholder: '사유 (회원에게 보여요)', maxlength: 200 });
    const go = btn('제재하기', 'ad-btn ad-btn--main');
    const list = h('div', {});
    const load = async () => {
      const r = await c.req<{ rows: J[] }>('GET', 'sanctions?active=1');
      list.replaceChildren(c.table(['회원', '종류', '사유', '시작', '끝', ''], r.rows.map((x) => {
        const lift = btn('풀기');
        c.act(lift, async () => { await c.req('POST', `sanctions/${x.id}/lift`, {}); c.toast('제재를 풀었어요'); await load(); });
        return [x.userId, SANCTION[x.kind] ?? x.kind, x.reason, c.kst(x.createdAt), x.until ? c.kst(x.until) : '기한 없음', lift];
      }), '진행 중인 제재가 없어요'));
    };
    c.act(go, async () => {
      const id = uid.value.trim();
      if (!id || !reason.value.trim()) { c.toast('회원과 사유를 넣어 주세요', true); return; }
      if (kind.value === 'ban' && !confirm(`${id} 회원을 영구 정지할까요?`)) return;
      await c.req('POST', `users/${encodeURIComponent(id)}/sanction`, { kind: kind.value, days: Number(days.value), reason: reason.value.trim() });
      c.toast('제재했어요'); reason.value = ''; await load();
    });
    box.append(h('p', { class: 'ad-sub' }, '경고 → 말 막기(톡·글쓰기 불가) → 이용 정지 → 영구 정지 순서를 권해요. 여기 제재는 쇼핑·포인트에 적용돼요. 톡은 까까바톡 탭에서 따로 막고 풀어요.'),
      h('div', { class: 'ad-row ad-row--wrap' }, uid, kind, days, reason, go), h('h3', { class: 'ad-h3' }, '진행 중'), list);
    await load();
  });
}

const SING_CO: Record<string, string> = { ky: '금영', assa: '아싸', es: '은성', tj: '태진 (앱 안 재생 막힘)', '': '그 밖의 채널' }, SING_KIND = ['인기', '최신', '애창곡', '일본곡'];
/** 노래방 곡: 회원이 유튜브 주소로 신청한 곡 확인, 회사별 목록이 언제 갱신됐는지 */
export function sing(c: Ctx) {
  return async (box: HTMLElement) => guard(c, box, async () => {
    const list = h('div', {});
    const load = async () => {
      const r = await c.req<{ wait: J[]; done: J[]; lists: J[] }>('GET', 'karaoke');
      const link = (x: J) => h('a', { href: `https://www.youtube.com/watch?v=${encodeURIComponent(x.id)}`, target: '_blank', rel: 'noopener noreferrer' }, '영상 보기');
      const send = (b: HTMLButtonElement, x: () => J, done: string) => { c.act(b, async () => { await c.req('POST', 'karaoke', x()); c.toast(done); await load(); }); return b; };
      list.replaceChildren(h('h3', {}, `확인을 기다리는 곡 ${r.wait.length}개`), c.table(['신청 시각', '노래', '가수', '채널', '영상', '처리'], r.wait.map((x) => {
        const t = c.inp({ value: x.title, maxlength: 80, 'aria-label': '노래' }), s = c.inp({ value: x.singer, maxlength: 60, 'aria-label': '가수' });
        return [c.kst(x.createdAt), t, s, SING_CO[x.co] ?? '', link(x), h('span', { class: 'ad-row' }, send(btn('목록에 넣기'), () => ({ id: x.id, ok: true, title: t.value.trim(), singer: s.value.trim() }), '목록에 넣었어요'), send(btn('넣지 않기', 'ad-btn ad-btn--small ad-btn--danger'), () => ({ id: x.id, ok: false }), '넣지 않았어요'))];
      }), '기다리는 곡이 없어요'), h('h3', {}, '처리한 곡'), c.table(['노래', '가수', '영상', '상태', '처리'], r.done.map((x) => [x.title, x.singer, link(x), ({ ok: '목록에 있음', no: '넣지 않음', gone: '영상이 지워짐' } as Record<string, string>)[x.state] ?? '', x.state === 'ok' ? send(btn('빼기', 'ad-btn ad-btn--small ad-btn--danger'), () => ({ id: x.id, ok: false }), '목록에서 뺐어요') : x.state === 'no' ? send(btn('다시 넣기'), () => ({ id: x.id, ok: true }), '목록에 넣었어요') : null]), '처리한 곡이 없어요'),
      h('h3', {}, '회사별 곡 목록'), c.table(['회사', '갈래', '곡 수', '마지막 갱신'], r.lists.map((x) => [SING_CO[x.co] ?? '', SING_KIND[x.kind] ?? '', String(x.n), x.at ? c.kst(new Date(x.at * 1000).toISOString().slice(0, 19).replace('T', ' ')) : '아직 없음'])));
    };
    box.append(h('p', { class: 'ad-sub' }, '회원이 신청한 곡은 여기에서 넣어야 모두의 목록에 보여요. 영상을 열어 노래방 반주가 맞는지 확인해 주세요. 회사별 목록은 매일 새 곡을 더하고 7일마다 전체를 다시 확인해요.'), list);
    await load();
  });
}

export function talk(c: Ctx) {
  return async (box: HTMLElement) => guard(c, box, async () => {
    const r = await c.req<{ server: J; reports: J[] }>('GET', 'talk');
    const s = r.server ?? {};
    const stat = (n: string | number, l: string) => h('div', { class: 'ad-stat' }, h('b', {}, String(n)), h('span', {}, l));
    const room = c.inp({ placeholder: '방 ID (!로 시작)' }), ev = c.inp({ placeholder: '메시지 ID ($로 시작)' });
    const redact = btn('메시지 지우기', 'ad-btn ad-btn--danger'), block = btn('방 막기', 'ad-btn ad-btn--danger');
    const who = c.inp({ placeholder: '톡 아이디 @이름:서버' }), how = sel([['mute', '잠그기 (로그인 막음)'], ['suspend', '말 막기 (읽기만)'], ['lift', '모두 풀기']], 'suspend'), stop = btn('적용', 'ad-btn ad-btn--danger');
    c.act(stop, async () => { const id = who.value.trim(); if (!id || !confirm(`${id}: ${how.selectedOptions[0]!.text} 할까요?`)) return; await c.req('POST', 'talk/sanction', { userId: id, kind: how.value }); c.toast('톡에 적용했어요'); });
    c.act(redact, async () => { await c.req('POST', 'talk/redact', { roomId: room.value.trim(), eventId: ev.value.trim() }); c.toast('지웠어요'); });
    c.act(block, async () => { if (!confirm('이 방을 막을까요? 모든 사람이 나가게 돼요.')) return; await c.req('POST', 'talk/block-room', { roomId: room.value.trim() }); c.toast('방을 막았어요'); });
    box.append(
      h('div', { class: 'ad-stats' }, stat(s.users ?? '-', '톡 가입자'), stat(s.activeToday ?? '-', '오늘 접속'), stat(s.rooms ?? '-', '방'), stat(s.mediaMb != null ? `${s.mediaMb}MB` : '-', '첨부 용량'), stat(s.version ?? '-', 'Synapse')),
      h('h3', { class: 'ad-h3' }, '톡에서 들어온 신고'),
      c.table(['시각', '방', '메시지', '신고자', '사유'], (r.reports ?? []).map((x) => [c.kst(x.at), x.roomId, x.eventId, x.reporter, String(x.reason ?? '').slice(0, 100)]), '톡 신고가 없어요'),
      h('h3', { class: 'ad-h3' }, '직접 처리'), h('div', { class: 'ad-row ad-row--wrap' }, room, ev, redact, block),
      h('h3', { class: 'ad-h3' }, '톡 회원 막기·풀기'), h('p', { class: 'ad-note' }, '기한이 없어요. 풀 때까지 이어져요.'), h('div', { class: 'ad-row ad-row--wrap' }, who, how, stop),
      h('p', { class: 'ad-note' }, '비밀 대화방(종단간 암호화)의 내용은 서버도 볼 수 없어요. 신고자가 보낸 내용으로만 판단해요.'));
  });
}

export function orders(c: Ctx) {
  return async (box: HTMLElement) => guard(c, box, async () => {
    const status = sel(Object.entries(ORDER) as [string, string][], 'placed');
    const list = h('div', {});
    const load = async () => {
      const r = await c.req<{ rows: J[] }>('GET', `orders?status=${status.value}`);
      list.replaceChildren(c.table(['주문', '매장', '상품', '금액', '픽업', '처리'], r.rows.map((x) => {
        const acts = h('div', { class: 'ad-row' });
        for (const [a, t] of NEXT[x.status] ?? []) {
          const b = btn(t, `ad-btn ad-btn--small${a === 'cancel' || a === 'noshow' ? ' ad-btn--danger' : ''}`);
          c.act(b, async () => { await c.req('POST', `orders/${x.id}/${a}`, {}); c.toast(`${t} 처리했어요`); await load(); });
          acts.append(b);
        }
        return [String(x.id), x.storeName ?? x.storeId, String(x.summary ?? ''), `${Number(x.total).toLocaleString('ko-KR')}원`, c.kst(x.pickupAt), acts];
      }), '주문이 없어요'));
    };
    status.addEventListener('change', () => void load());
    box.append(h('p', { class: 'ad-sub' }, '지금은 매장 결제(픽업 예약)만 받아요. 카드·간편결제는 PG 계약 뒤 서버 설정으로 켜요.'), h('div', { class: 'ad-row' }, status), list);
    await load();
  });
}

/** 기능 스위치 이름 (서버가 목록을 주면 보인다) */
export const COMMUNITY_FEATURES: Record<string, [string, string]> = {
  surveyplus: ['설문 조건 질문·앱 안 설문', '앱 전체 설문에서 앞의 답에 따라 묻기, 관리자가 고른 설문을 화면 아래 카드로 하루 한 번 보이기 (기본 꺼짐)'],
  stats: ['통계', '광고·가게·게시판·스토리를 본 수를 합계로만 셈. 누가 봤는지는 남기지 않음 (기본 꺼짐)'],
  regulars: ['단골·생일 할인권', '가게가 조건을 정하면 맞는 회원에게 서버가 할인권을 넣어 줌. 가게에는 받은 사람을 알리지 않음 (기본 꺼짐)'],
  shoporders: ['톡 가게 주문 남기기', '톡 가게의 주문을 서버에도 남김. 아래 다섯 가지를 쓰려면 먼저 켜야 함 (기본 꺼짐)'], shopdeals: ['특가·공동구매 수량', '남은 수량과 참여자를 서버가 셈 (기본 꺼짐)'], shopqr: ['2분짜리 예약 QR', '화면을 찍어 둔 QR은 쓸 수 없음 (기본 꺼짐)'], slots: ['예약 자리', '날짜와 시간마다 받을 자리 수 (기본 꺼짐)'], shopreviews: ['주문 별점', '이용을 마친 주문마다 한 번 (기본 꺼짐)'], mehome: ['마이 요약', '이번 달 절약과 기다리는 선물 (기본 꺼짐)'],
  shopdashboard: ['판매자 실적 셈', '서버가 센 7일 매출과 할 일 (기본 꺼짐)'], designadmin: ['관리자 7일 현황', '광고 적립·주문 비율·할인권 발급 내역과 시청 포인트 정하기 (기본 꺼짐)'],
  shopmall: ['입점 쇼핑몰', '가게를 열고 상품을 파는 화면 (기본 꺼짐)'], talkgift: ['톡으로 선물하기', '포인트와 할인권 보내기 (기본 꺼짐)'], envelope: ['나눠 받는 봉투', '여러 명이 나눠 받는 포인트 (기본 꺼짐)'],
  mallrich: ['쇼핑 글 꾸미기', '후기·문의·답변·가게 알림을 꾸며 씀. 쇼핑 서버가 꾸민 글을 저장할 수 있을 때만 켜기 (기본 꺼짐)'],
  photoblocks: ['전후 비교·사진 속 설명 블록', '상품 상세 편집기에 두 사진 블록을 보임. 쇼핑 서버가 새 블록을 저장할 수 있을 때만 켜기 (기본 꺼짐)'],
  shopstamps: ['쇼핑몰 주문 도장', '받아 간 주문을 가게마다 하루 1개씩 도장으로 셈. 10개면 1,000P, 까까바 할인권으로는 못 바꿈. 단골 스탬프도 켜야 함 (기본 꺼짐)'],
  giftshop: ['선물 가게', '회원이 가게 상품을 다른 회원에게 택배로 선물. 입점 쇼핑몰도 켜야 함. 돈은 보낸 사람이 가게와 직접 셈함 (기본 꺼짐)'],
  goodsshop: ['굿즈 샵', '회원이 연예인 굿즈를 파는 곳. 입점 쇼핑몰도 켜야 함. 법률 확인 뒤 켜기 (기본 꺼짐)'],
  emoticon: ['이모티콘 샵', '포인트로 받는 이모티콘 (기본 꺼짐)'], donate: ['기부와 응원', '회사가 대신 기부 (기본 꺼짐)'], deals: ['가격 제안·견적', '즉시 구매와 역경매 (기본 꺼짐)'],
  aichat: ['AI 비서', '묻기·다듬기·번역·요약'], work: ['업무 공간', '할 일·결재·출퇴근'], community: ['커뮤니티', '모임과 게시판'], story: ['스토리', '사진과 짧은 글'], cards: ['카드 뉴스', '넘겨 보는 생활 정보'],
  profile: ['프로필·등급', '대표 그림·꾸미기·새싹 등급'], gift: ['포인트 선물 [확인 필요]', '한도 있음. 법률 확인 전 끄는 것도 고려'],
  talk: ['까까바톡', '메신저 전체'], calendar: ['캘린더', '일정·알림'], local: ['동네', '동네 인증·매장 지도·소식판'],
  market: ['중고 거래·나눔', '돈은 당사자끼리, 청소년 글쓰기 불가'], groupbuy: ['공동구매', '매장에서 결제·수령'],
  liveAuction: ['라이브 방송 경매', '무료 입찰, 낙찰자는 매장에서 구매'], meetup: ['모임', '일정·출석·회비 기록(돈 안 받음)'],
  challenge: ['친구 챌린지', '내기 없음'], assistant: ['AI 쇼핑 도우미', '톡 서버 Ollama'], mall: ['쇼핑몰', '매장 결제(픽업)만'], auction2: ['이색 경매', '무료 연습 · 하루 한 번 낙찰 포인트'],
  adagency: ['광고 대행 신청', '가게가 광고 대행을 신청하면 관리자가 확인·진행·끝으로 상태를 바꿈. 돈 받지 않음 (기본 꺼짐)'],
  actevents: ['활동 포인트(좋아요·댓글 등)', '활동마다 포인트. 초대·받은 좋아요 묶음은 서버가 확인 못 해 0P, 하루 횟수는 설정값 (기본 꺼짐)'],
  boardrank: ['커뮤니티 순위와 배지', '글과 댓글로 매기는 순위와 배지. 상금이나 포인트는 없음. 활동 포인트가 켜져 있어야 숫자가 쌓임 (기본 꺼짐)'],
  talkpoints: ['톡 글 포인트', '보낸 글 수로 포인트, 1분에 20개까지 (기본 꺼짐)'],
  adpoints: ['광고 보기 포인트', '대화 속 광고가 보이거나 끝까지 보면 포인트 (기본 꺼짐)'],
  cardduel: ['카드 대전 포인트', '서버가 판을 다시 돌려 확인한 뒤에만 포인트를 줌. 끄면 다른 게임처럼 줌 (기본 꺼짐)'],
  todaygames: ['오늘의 게임', '게임 3~30P, 날마다 고른 게임은 최대값, 홀덤 0P (기본 꺼짐)'],
  malljobs: ['일 줄(큰 표 나눠 처리)', '상품·송장 표를 2,000줄까지 받아 50줄씩 처리하고 진행과 실패한 줄을 보여 줌 (기본 꺼짐)'],
  placestock: ['장소별 재고·묶어 두기', '옵션 없는 상품의 재고를 장소(매장·창고 등)별로 적고, 진열·예약분을 묶어 둠 (기본 꺼짐)'],
  shoplayout: ['가게 업종·첫 화면 모양', '판매자가 업종과 가게 첫 화면 모양(바둑판·메뉴판·큰 사진·목록)을 고름 (기본 꺼짐)'],
  adslots: ['광고 자리 예약판', '가게가 날을 골라 맨 위 띠 광고를 신청하고 관리자가 승인. 하루 3자리, 돈·포인트 받지 않음 (기본 꺼짐)'],
  bulkprice: ['많이 살 때 할인', '판매자가 상품마다 "몇 개부터 한 개에 얼마 덜"을 정함. 서버에 claude/server-extras가 있어야 켬 (기본 꺼짐)'],
  mallstaff: ['가게 직원', '가게 주인이 톡 아이디로 직원을 정하면 직원이 주문 받기·준비·건넴을 하고, 한 일은 기록에 남음 (기본 꺼짐)'],
  mallqueue: ['가게 줄서기', '손님이 앱으로 줄을 서고 가게가 부름. 서로 이름·전화는 보이지 않음 (기본 꺼짐)'],
  partnercoupon: ['제휴 할인권', '서로 제휴한 가게끼리, 한 가게에서 받아 간 손님에게 다른 가게가 할인권을 줌 (기본 꺼짐)'],
  tableorder: ['테이블 QR 주문', '가게가 테이블 수를 정하고 QR을 붙이면 손님이 테이블에서 주문, 결제는 매장에서 (기본 꺼짐)'],
  chatads: ['키워드 광고 (시험)', '판매자 키워드 신청·관리자 승인·대화 속 광고. 광고비는 오가지 않고 회원 포인트만 줌 (기본 꺼짐)'], adcpc: ['검색 광고 과금 [결제]', '광고비 충전·클릭 차감과 수수료율이 바뀜. 결제 준비 전에는 끔'],
  stampQr: ['도장 QR 확인', '켜면 매장 화면의 QR을 찍어야 단골 도장을 받음'],
  translate: ['번역 말풍선', '톡 서버 Ollama'], aiSummary: ['톡 AI 요약', '비밀 대화방 제외'],
};

/** 맞춤 소식과 광고 카드. 앱은 이 목록을 통째로 받아 기기에서 고르므로, 누가 무엇에 관심 있는지는 여기서도 볼 수 없다 */
export function ctxCards(c: Ctx) {
  return async (box: HTMLElement) => guard(c, box, async () => {
    const id = c.inp({ placeholder: 'cafe-winter', maxlength: 40, pattern: '[a-z0-9-]+' }), title = c.inp({ maxlength: 40 }), sub = c.inp({ maxlength: 60 }), words = c.inp({ placeholder: '커피, 카페, 라떼' }), route = c.inp({ placeholder: '#/stores?q=카페' }), until = c.inp({ type: 'date' });
    const kind = sel([['info', '관련 정보'], ['ad', '광고']]), topic = sel(HOBBIES.map((x) => [x[0], x[2]])), adult = h('input', { type: 'checkbox' }), go = btn('올리기', 'ad-btn ad-btn--main'), list = h('div', {});
    const load = async () => {
      const r = await c.req<{ items: J[] }>('GET', 'ctx');
      list.replaceChildren(c.table(['번호', '종류', '관심사', '제목', '찾는 말', '여는 화면', '끝나는 날', ''], r.items.map((x) => {
        const del = btn('내리기', 'ad-btn ad-btn--small ad-btn--danger');
        c.act(del, async () => { if (!confirm(`${x.title} 카드를 내릴까요?`)) return; await c.req('POST', `ctx/${x.id}/delete`, {}); c.toast('내렸어요'); await load(); });
        return [x.id, x.kind === 'ad' ? '광고' : '정보', HOBBIES.find((y) => y[0] === x.topic)?.[2] ?? x.topic, x.title, (x.words as string[]).join(', '), x.route, x.until ? new Date(x.until).toLocaleDateString('ko-KR') : '없음', del];
      }), '올린 카드가 없어요'));
    };
    c.act(go, async () => {
      const entry = { id: id.value.trim(), kind: kind.value, topic: topic.value, title: title.value.trim(), sub: sub.value.trim(), words: words.value.split(',').map((x) => x.trim()).filter(Boolean), route: route.value.trim(), adultOnly: adult.checked, ...(until.value ? { until: Date.parse(`${until.value}T23:59:59+09:00`) } : {}) };
      if (!loadCatalog([entry], Date.now()).length) { c.toast('번호, 제목, 찾는 말(두 글자 이상), 여는 화면을 확인해 주세요', true); return; } // 앱이 받아 줄 모양인지 같은 규칙으로 먼저 본다
      await c.req('POST', 'ctx', { entry }); c.toast('올렸어요'); await load();
    });
    box.append(h('p', { class: 'ad-sub' }, '맞춤 소식을 켠 사람의 화면에만, 관심사가 맞을 때 보여요. 광고는 "광고" 표시가 붙고, 광고도 받겠다고 고른 사람에게만 보여요.'),
      c.field('번호 (영문 소문자, 숫자, -)', id), c.field('종류', kind), c.field('관심사', topic), c.field('제목', title), c.field('한 줄 설명', sub), c.field('찾는 말 (쉼표로 구분)', words), c.field('여는 화면', route, '우리 앱 화면만 돼요. 예: #/live, #/stores?q=카페'), c.field('끝나는 날 (선택)', until), h('label', { class: 'ad-row' }, adult, '성인용'), go, h('h3', { class: 'ad-h3' }, '올린 카드'), list);
    await load();
  });
}
