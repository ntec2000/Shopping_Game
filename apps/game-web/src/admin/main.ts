/**
 * 까까바톡 게임쇼핑 관리자 화면 (/reward/admin/).
 * 서버 /v1/admin/* 만 쓴다. 로그인은 아이디·비밀번호·OTP, 세션은 HttpOnly 쿠키(2시간).
 * mock 없음: 서버가 꺼져 있거나 관리자 설정이 없으면 그 내용을 그대로 보여 준다.
 */
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import { answer, h } from '../ui/dom.ts';
import { shrink, shrinkKeep } from '../ui/image.ts';
import './admin.css';
import '../alive.css';
import '../nav.css';
import { crumbs } from '../ui/crumbs.ts';
import { COMMUNITY_FEATURES, orders, reports, sanctions, sing, talk, type Ctx, ctxCards } from './community.ts';
import { week } from './week.ts';

// 관리자 화면과 API는 같은 호스트(kkakkaba.com/reward/admin → /api)여서 상대 주소를 쓴다
const BASE = String(import.meta.env.VITE_ADMIN_API_BASE ?? '/api').replace(/\/$/, '');
type J = Record<string, any>;

class HttpErr extends Error { status: number; code: string; constructor(status: number, code: string, msg: string) { super(msg); this.status = status; this.code = code; } }

async function req<T = J>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (method === 'POST') { headers['X-KG-Admin'] = '1'; headers['Idempotency-Key'] = crypto.randomUUID(); headers['Content-Type'] = 'application/json'; }
  let res: Response;
  try {
    res = await fetch(`${BASE}/v1/admin/${path}`, { method, headers, credentials: 'include', cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new HttpErr(0, 'NETWORK', '서버에 연결하지 못했어요'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new HttpErr(res.status, j?.code ?? 'ERROR', j?.message ?? `요청이 실패했어요 (${res.status})`);
    if (res.status === 401 && path !== 'login') { showLogin(e.message); }
    throw e;
  }
  return j as T;
}

const root = document.getElementById('admin')!;
const toastEl = h('div', { class: 'ad-toast', role: 'status' });
let said = ''; // act가 읽는다: 알린 말이 있을 때만 단추에 체크나 흔들림
function toast(msg: string, bad = false) {
  said = bad ? 'fail' : 'done';
  toastEl.textContent = msg; toastEl.classList.toggle('is-bad', bad); toastEl.classList.add('is-on');
  clearTimeout((toast as any).t); (toast as any).t = setTimeout(() => toastEl.classList.remove('is-on'), 3200);
}
const won = (n: number) => `${Number(n).toLocaleString('ko-KR')}`;
const kst = (utc: string | null) => {
  if (!utc) return '';
  const d = new Date(utc.replace(' ', 'T') + (utc.endsWith('Z') ? '' : 'Z'));
  return isNaN(+d) ? utc : d.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false });
};
/** 버튼을 누른 동안 막고, 실패하면 알림 */
function act(btn: HTMLButtonElement, fn: () => Promise<unknown>) {
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true; btn.dataset.st = 'busy'; said = '';
    try { await fn(); } catch (e) { said = 'fail'; if (!(e instanceof HttpErr && e.status === 401)) toast((e as Error).message, true); }
    finally { btn.disabled = false; if (said) answer(btn, said); else delete btn.dataset.st; }
  });
}
function field(label: string, input: HTMLElement, hint?: string) {
  return h('label', { class: 'ad-field' }, h('span', {}, label), input, hint ? h('small', {}, hint) : null);
}
const inp = (attrs: J = {}) => h('input', { class: 'ad-input', ...attrs });
function table(head: string[], rows: (Node | string | number | null)[][], empty = '아직 없어요') {
  if (!rows.length) return h('p', { class: 'ad-empty' }, empty);
  return h('div', { class: 'ad-tablewrap' }, h('table', { class: 'ad-table' },
    h('thead', {}, h('tr', {}, ...head.map((t) => h('th', {}, t)))),
    h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c ?? '')))))));
}

// ───────── 로그인 ─────────
function showLogin(msg = '') {
  const user = inp({ autocomplete: 'username', required: true });
  const pass = inp({ type: 'password', autocomplete: 'current-password', required: true });
  const otp = inp({ inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, pattern: '[0-9]{6}', placeholder: '6자리' });
  const err = h('p', { class: 'ad-err', role: 'alert' }, msg);
  const go = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '로그인');
  const submit = async () => {
    err.textContent = '';
    try { await req('POST', 'login', { user: user.value.trim(), password: pass.value, otp: otp.value.trim() }); pass.value = ''; showApp(); }
    catch (e) { err.textContent = (e as Error).message; otp.value = ''; }
  };
  act(go, submit);
  for (const i of [user, pass, otp]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
  root.replaceChildren(h('main', { class: 'ad-login' },
    h('img', { src: '../kkakkaba-symbol.svg', alt: '', class: 'ad-login__logo' }),
    h('h1', {}, '까까바톡 관리자'),
    h('p', { class: 'ad-sub' }, 'OTP는 인증 앱(Google Authenticator 등)에 등록한 6자리 숫자예요.'),
    field('아이디', user), field('비밀번호', pass), field('OTP', otp), err, go,
    h('p', { class: 'ad-note' }, '5번 틀리면 15분 동안 잠겨요. 모든 로그인과 변경은 기록에 남아요.')), toastEl);
  user.focus();
}

// ───────── 화면 틀 ─────────
const GROUPS: [string, [string, string, (box: HTMLElement) => Promise<void>][]][] = [
  ['운영', [['dash', '대시보드', dash], ['week', '최근 7일', (b) => week(ctx())(b)], ['points', '회원·포인트', points], ['audit', '변경 기록', audit]]],
  ['게임·콘텐츠', [['features', '기능 켜기·끄기', features], ['news', '한 줄 공지', news], ['events', '공연·행사', events], ['lotto', '로또 당첨 번호', lotto], ['live', '실시간 경매', live], ['auctions', '경매 상품 상세', auctions], ['quiz', '퀴즈 문제', quiz]]],
  ['보상', [['policy', '보상·상한 정책', policy], ['today', '오늘의 포인트', todayPoints], ['coupons', '할인권·연결', coupons], ['appsends', '까까바로 보낸 포인트', appSends]]],
  ['적립 편의', [['v11', '코드·질문·문의·오류', v11]]],
  ['톡·커뮤니티', [['reports', '신고 처리', (b) => reports(ctx())(b)], ['sanctions', '회원 제재', (b) => sanctions(ctx())(b)], ['talk', '톡 관리', (b) => talk(ctx())(b)], ['sing', '노래방 곡', (b) => sing(ctx())(b)], ['orders', '쇼핑몰 주문', (b) => orders(ctx())(b)]]],
  ['매장·광고', [['v10', '매장 신청 처리', v10], ['stores', '매장·상품', stores], ['ads', '광고', ads], ['ctx', '맞춤 소식·광고', (b) => ctxCards(ctx())(b)], ['spots', '앱 안 설문', spots], ['videos', '광고 영상', videos], ['adpoints', '광고 포인트', adpoints]]],
];
const TABS = GROUPS.flatMap(([, t]) => t);
const ctx = (): Ctx => ({ req, toast, act, table, inp: inp as Ctx['inp'], field, kst, isStatus: (e, s) => e instanceof HttpErr && e.status === s });
let me = '';
async function showApp() {
  try { me = (await req<{ user: string }>('GET', 'me')).user; } catch (e) { if (!(e instanceof HttpErr && e.status === 401)) showLogin((e as Error).message); return; }
  const box = h('section', { class: 'ad-main', 'aria-live': 'polite' });
  const nav = h('nav', { class: 'ad-nav', 'aria-label': '관리 메뉴' });
  const out = h('button', { class: 'ad-btn ad-btn--ghost', type: 'button' }, '로그아웃');
  act(out, async () => { await req('POST', 'logout', {}); showLogin('로그아웃했어요'); });
  const open = async (id: string) => {
    const t = TABS.find((x) => x[0] === id) ?? TABS[0];
    for (const b of nav.querySelectorAll('button')) b.setAttribute('aria-current', String(b.dataset.id === t[0]));
    history.replaceState(null, '', `#${t[0]}`);
    const path = () => t[0] === 'dash' ? [] : [crumbs([['대시보드', () => open('dash')], [GROUPS.find(([, l]) => l.includes(t))![0]], [t[1]]])];
    box.replaceChildren(...path(), h('h2', { class: 'ad-h2' }, t[1]), h('p', { class: 'ad-empty' }, '불러오는 중…'));
    const body = h('div', {});
    try { await t[2](body); box.replaceChildren(...path(), h('h2', { class: 'ad-h2' }, t[1]), body); }
    catch (e) { if (!(e instanceof HttpErr && e.status === 401)) box.replaceChildren(...path(), h('h2', { class: 'ad-h2' }, t[1]), h('p', { class: 'ad-err' }, (e as Error).message)); }
  };
  for (const [g, tabs] of GROUPS) nav.append(h('p', { class: 'ad-nav__group' }, g), ...tabs.map(([id, label]) => h('button', { type: 'button', 'data-id': id, onclick: () => open(id) }, label)));
  root.replaceChildren(h('header', { class: 'ad-top' },
    h('img', { src: '../kkakkaba-symbol.svg', alt: '', class: 'ad-top__logo' }), h('strong', {}, '까까바톡 관리자'),
    h('span', { class: 'ad-top__me' }, me), out), h('div', { class: 'ad-body' }, nav, box), toastEl);
  open(location.hash.slice(1));
}

// ───────── 대시보드 ─────────
const CAT: Record<string, string> = { activity: '활동', attendance: '출석', timer: '타이머', video: '영상', mini: '미니게임', quiz: '퀴즈', auction: '경매', gift: '선물상자', roulette: '룰렛', fortune: '운세', jackpot: '상품 맞추기', perk: '단계 보상·질문·조각', code: '보너스 코드', cashback: '매장 사용 적립', etc: '기타' };
async function dash(box: HTMLElement) {
  const d = await req('GET', 'dashboard');
  const stat = (n: string | number, l: string) => h('div', { class: 'ad-stat' }, h('b', {}, String(n)), h('span', {}, l));
  const live = Object.fromEntries((d.liveToday as J[]).map((r) => [r.winner_kind, Number(r.n)]));
  box.append(
    h('p', { class: 'ad-sub' }, `${d.day} (한국 시간) 기준`),
    h('div', { class: 'ad-stats' },
      stat(won(d.earned) + 'P', '오늘 적립'), stat(won(d.activeUsers), '오늘 적립한 회원'), stat(won(d.wallets), '전체 지갑'),
      stat(won(d.balanceSum) + 'P', '남은 포인트 합계'), stat(won(d.exchangesToday), '오늘 할인권 교환'), stat(won(d.linked), '까까바 연결 회원'),
      stat(`${live.USER ?? 0} / ${live.AI ?? 0}`, '오늘 경매 낙찰 (회원 / AI)')),
    h('h3', { class: 'ad-h3' }, '분야별 오늘 적립'),
    table(['분야', '포인트', '회원 수'], Object.entries(d.byCategory as Record<string, J>).map(([k, v]) => [CAT[k] ?? k, won(v.points) + 'P', won(v.users)]), '오늘 적립이 아직 없어요'));
}

// ───────── 회원·포인트 ─────────
async function points(box: HTMLElement) {
  const q = inp({ placeholder: '회원 ID 또는 까까바 회원번호 앞 4자 이상' });
  const find = h('button', { class: 'ad-btn', type: 'button' }, '찾기');
  const list = h('div', {});
  const uid = inp({ placeholder: '회원 ID (UUID)' });
  const amt = inp({ type: 'number', step: 1, placeholder: '예: 1000 또는 -500' });
  const why = inp({ maxlength: 100, placeholder: '예: 오류 보상, 부정 적립 회수' });
  const give = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '지급·회수');
  const search = async () => {
    const r = await req('GET', `users?q=${encodeURIComponent(q.value.trim())}`);
    list.replaceChildren(table(['회원 ID', '까까바 연결', '잔액', '오늘 적립', ''], (r.users as J[]).map((u) => {
      const pick = h('button', { class: 'ad-btn ad-btn--small', type: 'button', onclick: () => { uid.value = u.user_id; amt.focus(); } }, '선택');
      return [h('code', {}, u.user_id), u.linked_member_id ?? '-', won(u.balance) + 'P', won(u.today) + 'P', pick];
    }), '찾은 회원이 없어요. 앞 4자 이상, 영문 소문자·숫자로 적어 주세요.'));
  };
  act(find, search); q.addEventListener('keydown', (e) => { if (e.key === 'Enter') find.click(); });
  act(give, async () => {
    const n = Number(amt.value);
    if (!Number.isInteger(n) || n === 0) throw new Error('0이 아닌 정수를 적어 주세요');
    if (!confirm(`${uid.value}\n${n > 0 ? '지급' : '회수'} ${won(Math.abs(n))}P\n사유: ${why.value}\n\n진행할까요?`)) return;
    const r = await req('POST', 'points', { userId: uid.value.trim(), amount: n, reason: why.value.trim() });
    toast(`${won(r.credited)}P 반영, 잔액 ${won(r.balance)}P`); amt.value = ''; if (q.value) await search();
  });
  box.append(
    h('div', { class: 'ad-row' }, q, find), list,
    h('h3', { class: 'ad-h3' }, '포인트 지급·회수'),
    h('p', { class: 'ad-sub' }, '하루 상한과 관계없이 바로 반영돼요. 회수는 잔액까지만 돼요. 사유는 꼭 적어 주세요.'),
    h('div', { class: 'ad-form' }, field('회원 ID', uid), field('포인트', amt, '빼려면 앞에 - 를 붙여요'), field('사유', why), give));
}

// ───────── 정책 ─────────
const POLICY_LABEL: Record<string, string> = {
  'v10.popupPrice': '팝업 광고 1주 값(원)', 'v10.popupWeekMax': '팝업 광고 주당 최대 수',
  'daily.total': '하루 적립 상한 (전체)', attendanceWeekBonus: '출석 7일 보너스', 'timer.reward': '타이머 1회 보상',
  'video.points': '영상 1편 보상', 'video.adPoints': '광고 영상 1편 보상', 'video.dailyLimit': '영상 하루 보상 횟수',
  'live.joinPoints': '경매 사전 신청 보상', 'live.winPoints': '경매 낙찰 보상', 'live.aiMin': 'AI 참여자 최소', 'live.aiMax': 'AI 참여자 최대',
  'live.floorPermille': '경매 최저가 (천분율)', 'quizBank.pointsPerCorrect': '퀴즈 1문제 보상', 'quizBank.dailyRuns': '퀴즈 하루 판 수', 'quizBank.autoHideReports': '신고 몇 명이면 문제 자동 끄기',
  'fun.fortune': '운세 보상', 'game.winReward': '경매 게임 낙찰 보상', reserveReward: '예약 보상',
};
async function policy(box: HTMLElement) {
  const r = await req('GET', 'policy');
  const inputs = new Map<string, HTMLInputElement>();
  const grid = h('div', { class: 'ad-grid' });
  for (const [k, [lo, hi]] of Object.entries(r.ranges as Record<string, [number, number]>)) {
    if (k.startsWith('features.')) continue;
    const i = inp({ type: 'number', min: lo, max: hi, step: 1, value: r.values[k] ?? '' });
    inputs.set(k, i);
    const label = POLICY_LABEL[k] ?? (k.startsWith('daily.caps.') ? `하루 상한: ${CAT[k.slice(11)] ?? k.slice(11)}` : k);
    grid.append(field(label, i, `${won(lo)} ~ ${won(hi)}`));
  }
  const save = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '정책 저장');
  act(save, async () => {
    const values: Record<string, number> = {};
    for (const [k, i] of inputs) if (i.value !== '' && Number(i.value) !== Number(r.values[k])) values[k] = Number(i.value);
    if (!Object.keys(values).length) { toast('바뀐 값이 없어요'); return; }
    const x = await req('POST', 'policy', { values });
    Object.assign(r.values, values); toast(`저장했어요 (${Object.keys(values).length}개, 버전 ${x.version})`);
  });
  box.append(h('p', { class: 'ad-sub' }, '저장하면 바로 모든 회원에게 적용돼요. 이미 적립된 포인트는 바뀌지 않아요.'), grid, h('div', { class: 'ad-actions' }, save));
}

// ───────── 기능 켜기·끄기 ─────────
const FEATURE_LABEL: Record<string, [string, string]> = {
  activity: ['활동 포인트', '대화·글쓰기·업무·기록을 하면 활동마다 하루 한 번 (기본 꺼짐)'],
  goals: ['목표 모으기', '오늘의 목표 4개·함께 모으기·상품 담기 (기본 꺼짐)'],
  auction: ['경매 게임', '가격 깎기 경매 (#/game)'], live: ['실시간 경매', '15분마다 열리는 경매'], mini: ['미니게임', '카드 뒤집기·격파·쉬운 게임'],
  quiz: ['상식 퀴즈', '분야별 문제 풀기'], video: ['영상 보상', '영상 보고 포인트'], fun: ['운세·룰렛·상품 맞추기', '재미 메뉴'],
  attendance: ['출석', '매일 출석 보상'], timer: ['타임 혜택', '시간마다 받는 보상'], exchange: ['할인권 교환', '포인트 → 할인권'],
  pointmini: ['포인트 미니게임', '서버가 판을 확인하고 적립 (기본 꺼짐, 꺼져도 재미로 가능)'], surveyplus: ['앱 안 설문 카드', '고른 설문을 홈·쇼핑몰·게임에서 한 번 묻기 (기본 꺼짐)'], cardduel: ['카드 대전', '컴퓨터와 겨루는 카드 게임 (기본 꺼짐)'], boardplay: ['전략 보드 5종', '서버가 끝까지 둔 판만 적립 (기본 꺼짐)'],
  mallrich: ['쇼핑 글 꾸미기', '후기·문의·답변·가게 알림을 꾸며 씀. 쇼핑 서버가 꾸민 글을 저장할 수 있을 때만 켜기 (기본 꺼짐)'],
  photoblocks: ['전후 비교·사진 속 설명 블록', '상품 상세 편집기의 사진 블록 두 가지. 쇼핑 서버가 새 블록을 받을 때만 켜기 (기본 꺼짐)'], boardrank: ['커뮤니티 순위', '글·댓글 활동 순위와 배지 (기본 꺼짐)'], shopstamps: ['쇼핑 도장판', '끝난 주문을 세는 가게 도장 (기본 꺼짐)'],
  arcade: ['무료 게임', '포인트 없는 게임 15종'], badges: ['수집 배지', '배지 모으기'], news: ['한 줄 공지', '화면 위 흐르는 긴급 공지·소식 (기본 꺼짐)'],
  events: ['전국 공연·행사', 'KOPIS·관광공사 공공데이터 (기본 꺼짐)'],
  missions: ['오늘의 미션', '매일 바뀌는 3개, 다 하면 보너스 포인트'], ranking: ['주간 랭킹', 'TOP10 (이름은 가림, 상금 없음)'],
  invite: ['친구 초대', '까까바 회원 연결 후 서로 포인트 받기'], stamps: ['단골 스탬프', '하루 1개, 다 모으면 포인트'],
  health: ['건강 체크', '걷기·물·스트레칭·수면 (기록은 기기에만)'], inbox: ['알림함', '오늘 할 일 모아 보기'],
  popupAds: ['매장 팝업 광고', '1주 단위, 하루 1번 "광고" 표시'], prizes: ['매장 경품', '선착순·무료 응모 (게임 결과와 무관)'],
  favorites: ['찜', '단골 매장 찜과 소식'], reviews: ['칭찬 후기', '구매·경품 사용자만, 키워드'], timesale: ['타임세일', '홈 배너'], season: ['시즌 행사 배너', '관리자가 기간 지정'],
  levels: ['예전 단계 배지', '화면에서 빠졌어요. 내 정보는 활동 계급을 보여요'], map: ['지도 링크', '기본 꺼짐: 매장 지도 링크 보이기'],
  perks: ['포인트 더 받기', '조각 모으기·게임 단계 보상·누락 문의'], codes: ['보너스 코드', '관리자 발급, 1인 1회'], poll: ['오늘의 질문', '참여 10P, 결과는 비율만'],
  cashback: ['매장 사용 적립', '경품 쿠폰을 매장에서 쓰면 손님에게 50P'], rankBonus: ['랭킹 보너스 [확인 필요]', '기본 꺼짐: 지난주 1~3위 포인트. 켜기 전 게임산업법 경품 규정 확인'],
};
async function features(box: HTMLElement) {
  const r = await req('GET', 'policy');
  const list = h('div', { class: 'ad-toggles' });
  for (const k of Object.keys(r.ranges as Record<string, unknown>).filter((x) => x.startsWith('features.'))) {
    const id = k.slice(9), [name, sub] = FEATURE_LABEL[id] ?? COMMUNITY_FEATURES[id] ?? [id, ''];
    const c = h('input', { type: 'checkbox', role: 'switch', checked: Number(r.values[k]) === 1 });
    c.addEventListener('change', async () => {
      const all = [...list.querySelectorAll('input')]; // 저장 중엔 모든 스위치를 잠가 한 번에 하나씩 저장
      for (const x of all) x.disabled = true;
      try { await req('POST', 'policy', { values: { [k]: c.checked ? 1 : 0 } }); toast(`${name}: ${c.checked ? '켰어요' : '껐어요'}`); }
      catch (e) { c.checked = !c.checked; toast((e as Error).message, true); }
      finally { for (const x of all) x.disabled = false; }
    });
    list.append(h('label', { class: 'ad-toggle' }, h('span', {}, h('b', {}, name), h('small', {}, sub)), c));
  }
  box.append(h('p', { class: 'ad-sub' }, '끄면 바로 앱 화면에서 메뉴가 사라지고 그 기능 요청도 막혀요. 이미 쌓인 포인트는 그대로예요.'), list);
}

// ───────── 한 줄 공지 ─────────
async function news(box: HTMLElement) {
  const r = await req('GET', 'news');
  const speed = h('select', { class: 'ad-input' }, ...[['slow', '느리게'], ['normal', '보통'], ['fast', '빠르게']].map(([v, t]) => h('option', { value: v }, t)));
  speed.value = r.speed ?? 'normal';
  const rows = Array.from({ length: 5 }, (_, i) => {
    const m: J = (r.manual as J[])[i] ?? {};
    return { text: inp({ maxlength: 80, value: m.text ?? '', placeholder: i ? '' : '예: 오늘 21시 서버 점검' }), href: inp({ value: m.href ?? '', placeholder: '#/live 또는 https://' }),
      urgent: h('input', { type: 'checkbox', checked: Boolean(m.urgent) }), until: inp({ type: 'datetime-local', value: (m.until ?? '').slice(0, 16) }) };
  });
  const save = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '저장');
  act(save, async () => {
    await req('POST', 'news', { speed: speed.value,
      manual: rows.filter((m) => m.text.value.trim()).map((m) => ({ text: m.text.value, href: m.href.value, urgent: m.urgent.checked, until: m.until.value || undefined })) });
    toast('저장했어요. 앱에는 1분 안에 반영돼요'); await reload(box, news);
  });
  box.append(
    h('p', { class: 'ad-sub' }, '켜고 끄기는 "기능 켜기·끄기 > 한 줄 공지"에서 해요 (기본 꺼짐). 긴급 표시한 공지가 맨 앞에 빨간 "속보"로 나와요.'),
    h('div', { class: 'ad-grid' }, field('흐르는 속도', speed)),
    ...rows.map((m) => h('div', { class: 'ad-grid' }, field('문구', m.text), field('링크', m.href), field('끝나는 때(한국 시간)', m.until), h('label', { class: 'ad-check' }, m.urgent, ' 긴급'))),
    h('div', { class: 'ad-actions' }, save));
}

// ───────── 로또 역대 당첨 번호 (통계 조합용) ─────────
async function lotto(box: HTMLElement) {
  const r = await req('GET', 'lotto');
  const L = r.latest as J | null;
  const sync = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '공개 자료에서 새 회차 가져오기');
  act(sync, async () => { const x = await req('POST', 'lotto/sync', {}); toast(x.error ? `${x.added}회차 추가 · ${x.error}` : `${x.added}회차 추가 (마지막 ${x.latest}회)`); await reload(box, lotto); });
  const text = h('textarea', { class: 'ad-input', rows: 6, placeholder: '한 줄에 한 회차: 회차 번호6개 보너스 [날짜]\n예) 1201 7 9 24 27 35 36 37 2025-12-13' }) as HTMLTextAreaElement;
  const paste = h('button', { class: 'ad-btn', type: 'button' }, '붙여 넣은 번호 저장');
  act(paste, async () => { const x = await req('POST', 'lotto/paste', { text: text.value }); toast(`${x.added}회차 저장${x.badLines.length ? ` · 확인할 줄: ${x.badLines.join(', ')}` : ''}`); await reload(box, lotto); });
  box.append(
    h('p', { class: 'ad-sub' }, `저장된 회차 ${r.count}개${L ? ` · 마지막 ${L.round}회 (${L.draw_date ?? '날짜 없음'}) ${[L.n1, L.n2, L.n3, L.n4, L.n5, L.n6].join(' ')} + ${L.bonus}` : ''}`),
    h('p', { class: 'ad-sub' }, `서버가 6시간마다 동행복권 공개 자료에서 새 회차를 자동으로 가져와요. 처음엔 이 버튼을 여러 번 눌러 1회부터 모아 주세요(한 번에 300회차). 마지막 시도: ${r.lastTry ?? '없음'}`),
    h('div', { class: 'ad-actions' }, sync),
    h('p', { class: 'ad-sub' }, '자동으로 안 되면(공개 주소가 바뀐 경우) 동행복권 사이트의 당첨 번호를 아래에 붙여 넣으세요. 화면의 "통계 조합"은 재미용이고 돈·포인트와 무관해요.'),
    field('당첨 번호 붙여 넣기', text), h('div', { class: 'ad-actions' }, paste));
}

// ───────── 전국 공연·행사 ─────────
async function events(box: HTMLElement) {
  const r = await req('GET', 'events');
  const kopis = h('input', { type: 'checkbox', checked: Boolean(r.kopis) }), tour = h('input', { type: 'checkbox', checked: Boolean(r.tour) });
  const ttl = h('select', { class: 'ad-input' }, ...[[30, '30분'], [60, '1시간'], [180, '3시간'], [360, '6시간'], [1440, '하루']].map(([v, t]) => h('option', { value: v }, t)));
  ttl.value = String(r.ttlMin ?? 60);
  const save = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '저장');
  act(save, async () => { await req('POST', 'events', { kopis: kopis.checked, tour: tour.checked, ttlMin: Number(ttl.value) }); toast('저장했어요'); await reload(box, events); });
  const refresh = h('button', { class: 'ad-btn', type: 'button' }, '지금 새로고침');
  act(refresh, async () => { const x = await req('POST', 'events/refresh'); toast(x.sample ? '키가 없어 예시 데이터예요' : `${x.count}개 가져왔어요${x.errors.length ? ` (실패: ${x.errors.join(', ')})` : ''}`); await reload(box, events); });
  const key = (on: boolean) => (on ? '키 있음' : '키 없음 → 예시 데이터');
  const st = r.status as J | null;
  box.append(
    h('p', { class: 'ad-sub' }, '켜고 끄기는 "기능 켜기·끄기 > 전국 공연·행사"에서 해요 (기본 꺼짐). API 키는 서버의 /kg-api/config.php 에만 넣어요 (KG_KOPIS_KEY, KG_TOUR_KEY).'),
    h('div', { class: 'ad-grid' },
      h('label', { class: 'ad-check' }, kopis, ` 공연 (KOPIS) · ${key(r.keys?.kopis)}`),
      h('label', { class: 'ad-check' }, tour, ` 축제·행사 (관광공사) · ${key(r.keys?.tour)}`),
      field('새로 가져오는 주기', ttl, '앱 요청 때 주기가 지났으면 서버가 한 번만 새로 가져와요')),
    h('p', { class: 'ad-sub' }, st ? `마지막 갱신: ${new Date(st.updatedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} · ${st.count}개${st.errors?.length ? ` · 실패: ${st.errors.join(', ')} (옛 데이터 유지)` : ''}` : '아직 가져온 적 없어요'),
    h('div', { class: 'ad-actions' }, refresh, save));
}

// ───────── 매장·상품 ─────────
const STATUS: Record<string, string> = { APPROVED: '노출', HIDDEN: '숨김', PENDING: '대기' };
async function stores(box: HTMLElement) {
  const r = await req('GET', 'stores');
  const name = inp({ maxlength: 40, placeholder: '예: 동네 빵집' }), type = inp({ maxlength: 20, placeholder: '예: 베이커리' }), intro = inp({ maxlength: 200, placeholder: '한 줄 소개 (선택)' });
  const add = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '매장 만들기');
  act(add, async () => { await req('POST', 'stores', { name: name.value, type: type.value, intro: intro.value || null }); toast('매장을 만들었어요'); await reload(box, stores); });
  box.append(h('div', { class: 'ad-form' }, field('매장 이름', name), field('업종', type), field('소개', intro), add));
  for (const s of r.stores as J[]) {
    const sel = h('select', { class: 'ad-input' }, ...Object.entries(STATUS).map(([v, t]) => h('option', { value: v, selected: v === s.status }, t)));
    sel.addEventListener('change', async () => { try { await req('POST', `stores/${s.id}/status`, { status: sel.value }); toast(`${s.name}: ${STATUS[sel.value]}`); } catch (e) { toast((e as Error).message, true); sel.value = s.status; } });
    const items = h('div', { class: 'ad-items' }, ...(s.items as J[]).map((it) => {
      const del = h('button', { class: 'ad-btn ad-btn--small ad-btn--danger', type: 'button' }, '삭제');
      act(del, async () => { if (!confirm(`${it.name} 상품을 지울까요?`)) return; await req('POST', `stores/${s.id}/items/${it.id}/delete`, {}); await reload(box, stores); });
      // 상품 상세·사진 여러 장 (v14): 경품 돌림판·룰렛·매장 상세에 보인다
      const photos = (it.photos as string[] | undefined) ?? (it.img ? [it.img as string] : []);
      const more = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'ad-input', multiple: true });
      const desc = h('textarea', { class: 'ad-input', rows: 2, maxlength: 500, placeholder: '상품 설명 (재료·양·원산지 등)' }); desc.value = (it.detail as string) ?? '';
      const saveIt = h('button', { class: 'ad-btn ad-btn--small', type: 'button' }, '저장');
      act(saveIt, async () => { const fs = [...(more.files ?? [])].slice(0, 8);
        for (const f of fs) await req('POST', `stores/${s.id}/items/${it.id}/photos`, { image: await shrinkKeep(f, 1280) });
        await req('POST', `stores/${s.id}/items/${it.id}/meta`, { detail: desc.value }); toast(`${it.name}: 저장했어요${fs.length ? ` (사진 ${fs.length}장)` : ''}`); await reload(box, stores); });
      return h('div', { class: 'ad-item' }, it.img ? h('img', { src: `../${it.img}`, alt: '' }) : h('div', { class: 'ad-item__ph' }, '사진 없음'),
        h('b', {}, it.name), h('span', {}, `${won(it.price)}원 · 사진 ${photos.length}장`), del,
        h('details', { class: 'ad-details' }, h('summary', {}, '상세·사진 추가'), desc, more, saveIt));
    }));
    const iname = inp({ maxlength: 40, placeholder: '상품 이름' }), iprice = inp({ type: 'number', min: 100, step: 100, placeholder: '가격(원)' });
    const ifile = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'ad-input', multiple: true, 'aria-label': '상품 사진 (여러 장, 첫 장이 대표)' });
    const idesc = inp({ maxlength: 500, placeholder: '상품 설명 (선택)' });
    const iadd = h('button', { class: 'ad-btn', type: 'button' }, '상품 추가');
    act(iadd, async () => {
      const fs = [...(ifile.files ?? [])].slice(0, 8), f = fs[0];
      const made = await req('POST', `stores/${s.id}/items`, { name: iname.value, price: Number(iprice.value), image: f ? await shrink(f) : null, detail: idesc.value || null }) as J;
      const iid = made?.id ?? made?.item?.id; if (iid) for (const g of fs.slice(1)) await req('POST', `stores/${s.id}/items/${iid}/photos`, { image: await shrinkKeep(g, 1280) });
      toast('상품을 추가했어요'); await reload(box, stores);
    });
    // 홍보 정보 (매장 상세·룰렛·광고 팝업에 보임)
    const info: Record<string, HTMLInputElement> = {};
    const INFO: [string, string, number, string][] = [['slogan', '한 줄 소개', 60, '예: 새벽 5시에 굽는 빵'], ['intro', '자세한 소개', 200, ''], ['address', '주소', 120, '예: 서울 마포구 …'],
      ['hours', '영업시간', 60, '예: 09:00~21:00 (월 휴무)'], ['contact', '문의', 60, '예: 02-000-0000 또는 까까바 앱 채팅'], ['tags', '태그 (쉼표로)', 120, '예: 포장, 배달, 단체석'], ['promo', '이벤트·혜택', 120, '예: 저녁 7시 이후 30% 할인']];
    for (const [k, , max, ph] of INFO) info[k] = inp({ maxlength: max, placeholder: ph, value: s[k] ?? '' });
    const saveInfo = h('button', { class: 'ad-btn', type: 'button' }, '홍보 정보 저장');
    act(saveInfo, async () => { await req('POST', `stores/${s.id}/info`, Object.fromEntries(Object.entries(info).map(([k, i]) => [k, i.value]))); toast('홍보 정보를 저장했어요'); });
    const infoBox = h('details', { class: 'ad-details' }, h('summary', {}, '홍보 정보 (매장 상세·룰렛·광고에 보여요)'),
      h('div', { class: 'ad-grid' }, ...INFO.map(([k, label]) => field(label, info[k]!))), h('div', { class: 'ad-actions' }, saveInfo));
    const biz: Record<string, HTMLInputElement> = { bizNo: inp({ maxlength: 12, placeholder: '000-00-00000', value: s.biz_no ?? '' }), ceo: inp({ maxlength: 20, value: s.ceo_name ?? '' }),
      closedDays: inp({ maxlength: 40, value: s.closed_days ?? '' }), parking: inp({ maxlength: 40, value: s.parking ?? '' }), mapUrl: inp({ maxlength: 300, placeholder: 'https://', value: s.map_url ?? '' }) };
    const area = h('select', { class: 'ad-input' }, h('option', { value: '' }, '시·도'), ...AREAS.map((a) => h('option', { value: a, selected: a === s.area }, a)));
    const saveBiz = h('button', { class: 'ad-btn', type: 'button' }, '판매자 정보 저장');
    act(saveBiz, async () => { await req('POST', `stores/${s.id}/biz`, { ...Object.fromEntries(Object.entries(biz).map(([k, i]) => [k, i.value])), area: area.value }); toast('판매자 정보를 저장했어요'); });
    const keyBtn = h('button', { class: 'ad-btn', type: 'button' }, '사장님 매장 코드 새로 만들기');
    const keyOut = h('p', { class: 'ad-note' });
    act(keyBtn, async () => { if (!confirm('새 코드를 만들면 예전 코드는 바로 못 써요. 만들까요?')) return; const x = await req('POST', `stores/${s.id}/owner-key`, {}); keyOut.textContent = `${x.storeCode} · ${x.note}`; });
    const bizBox = h('details', { class: 'ad-details' }, h('summary', {}, '판매자 정보·사장님 코드 (전자상거래법 판매자 표시)'),
      h('div', { class: 'ad-grid' }, field('사업자등록번호', biz.bizNo!), field('대표자', biz.ceo!), field('휴무일', biz.closedDays!), field('주차', biz.parking!), field('지도 링크', biz.mapUrl!), field('지역', area)),
      h('div', { class: 'ad-actions' }, saveBiz, keyBtn), keyOut);
    box.append(h('article', { class: 'ad-card' },
      h('div', { class: 'ad-card__head' }, h('div', {}, h('h3', {}, s.name), h('p', { class: 'ad-sub' }, `${s.type}${s.intro ? ' · ' + s.intro : ''}${s.byAdmin ? '' : ' · 예전 회원 등록'}`)), sel),
      items, infoBox, bizBox,
      (s.items as J[]).length < r.maxItems
        ? h('div', { class: 'ad-row ad-row--wrap' }, iname, iprice, idesc, ifile, iadd)
        : h('p', { class: 'ad-note' }, `상품은 매장당 ${r.maxItems}개까지예요`)));
  }
  if (!(r.stores as J[]).length) box.append(h('p', { class: 'ad-empty' }, '등록한 매장이 없어요. 위에서 첫 매장을 만들어 보세요. (기본 매장 20곳은 파일로 들어 있어요)'));
}
// ───────── v10: 매장 신청 처리 (팝업 광고·경품·타임세일·후기 신고·시즌 배너) ─────────
const AREAS = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
async function v10(box: HTMLElement) {
  const r = await req('GET', 'v10');
  const btn = (kind: string, id: number, action: string, label: string, ask?: string) => {
    const b = h('button', { class: `ad-btn ad-btn--small${/reject|delete|cancel/.test(action) ? ' ad-btn--danger' : ''}`, type: 'button' }, label);
    act(b, async () => { if (ask && !confirm(ask)) return; await req('POST', `v10/${kind}/${id}/${action}`, {}); toast(`${label} 완료`); await reload(box, v10); });
    return b;
  };
  const sec = (t: string, sub: string, el: HTMLElement) => h('section', { class: 'ad-card' }, h('h3', {}, t), h('p', { class: 'ad-sub' }, sub), el);
  const se = { title: inp({ maxlength: 30, placeholder: '예: 연말 감사 행사' }), body: inp({ maxlength: 80 }), emoji: inp({ maxlength: 2, value: '🎉' }), from: inp({ type: 'date' }), to: inp({ type: 'date' }), href: inp({ placeholder: '#/favorites' }) };
  const tone = h('select', { class: 'ad-input' }, ...['purple', 'mint', 'red', 'gold'].map((t) => h('option', { value: t }, t)));
  const saveSe = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '시즌 배너 저장');
  act(saveSe, async () => { await req('POST', 'season', { ...Object.fromEntries(Object.entries(se).map(([k, i]) => [k, i.value])), tone: tone.value }); toast('저장했어요'); });
  const offSe = h('button', { class: 'ad-btn', type: 'button' }, '시즌 배너 끄기');
  act(offSe, async () => { await req('POST', 'season', { off: true }); toast('껐어요'); });
  box.append(
    h('p', { class: 'ad-sub' }, `팝업 광고 1주 ${won(r.popupPrice)}원 (값은 "보상·상한 정책"에서). 입금은 통장에서 직접 확인한 뒤에만 눌러 주세요.`),
    sec('팝업 광고', '입금 확인 → 광고 포인트 충전 후 광고비 차감 → 예약. 내용이 과장·허위면 반려.', table(['매장', '주', '문구', '입금자', '금액', '상태', ''],
      (r.popups as J[]).map((p) => [p.store_name, p.week_start, `${p.title}${p.body ? ' / ' + p.body : ''}`, p.depositor ?? '', p.amount_won ? won(p.amount_won) : '', p.status,
        h('span', {}, btn('popup', p.id, 'approve', '입금 확인·승인'), btn('popup', p.id, 'reject', '반려'))]))),
    sec('경품', '게임 결과와 무관한 선착순·무료 응모만. 경품 가격 3만원 이하.', table(['매장', '경품', '방식', '수량', '응모/받음', '기한', '상태', ''],
      (r.prizes as J[]).map((p) => [p.store_name, `${p.title}${p.terms ? ' / ' + p.terms : ''}`, p.mode === 'RAFFLE' ? '무료 응모' : '선착순', p.qty, p.claims ?? '', p.valid_until, p.status,
        h('span', {}, p.status === 'PENDING' ? btn('prize', p.id, 'approve', '승인') : null, p.status === 'PENDING' ? btn('prize', p.id, 'reject', '반려') : null,
          p.mode === 'RAFFLE' && p.status === 'OPEN' ? btn('prize', p.id, 'draw', '추첨', '지금 추첨할까요? 되돌릴 수 없어요') : null)]))),
    sec('타임세일', '최대 6시간.', table(['매장', '이름', '값', '시간', ''],
      (r.timesales as J[]).map((t) => [t.store_name, t.title, `${won(t.normal_price)}→${won(t.sale_price)}`, `${kst(t.starts_at)} ~ ${kst(t.ends_at)}`, h('span', {}, btn('timesale', t.id, 'approve', '승인'), btn('timesale', t.id, 'reject', '반려'))]))),
    sec('신고된 후기', '신고 3건이면 먼저 가려져요. 30일 안에 확인해 다시 보이기·지우기를 정해 주세요.', table(['종류', '번호', '신고', '사유', '내용', ''],
      (r.reported as J[]).map((x) => [x.kind, x.ref, x.n, x.reasons, (x.body ?? '').slice(0, 60),
        h('span', {}, btn(x.kind, x.ref, 'hide30', '30일 가림'), btn(x.kind, x.ref, 'restore', '다시 보이기'), btn(x.kind, x.ref, 'delete', '지우기', '지울까요?'))]))),
    sec('시즌 행사 배너', '홈 맨 위에 기간 동안만 보여요. 링크는 앱 안 주소(#/...)만.', h('div', {},
      h('div', { class: 'ad-grid' }, field('제목', se.title), field('설명', se.body), field('이모지', se.emoji), field('시작', se.from), field('끝', se.to), field('링크', se.href), field('색', tone)),
      h('div', { class: 'ad-actions' }, saveSe, offSe))));
}
// ───────── v11: 보너스 코드·오늘의 질문·누락 문의·랭킹 보너스·서버 오류·AI 초안 ─────────
async function v11(box: HTMLElement) {
  const r = await req('GET', 'v11');
  const sec = (t: string, sub: string, ...el: (HTMLElement | null)[]) => h('section', { class: 'ad-card' }, h('h3', {}, t), h('p', { class: 'ad-sub' }, sub), ...el);
  const btn = (label: string, fn: () => Promise<unknown>, danger = false) => { const b = h('button', { class: `ad-btn ad-btn--small${danger ? ' ad-btn--danger' : ''}`, type: 'button' }, label); act(b, async () => { await fn(); await reload(box, v11); }); return b; };
  const cd = { code: inp({ maxlength: 16, placeholder: '비우면 자동 (영문·숫자)' }), points: inp({ type: 'number', min: 1, max: 1000, value: 100 }), maxUses: inp({ type: 'number', min: 1, value: 100 }),
    expiresOn: inp({ type: 'date' }), memo: inp({ maxlength: 60, placeholder: '예: 연말 행사' }) };
  const mk = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '코드 만들기');
  act(mk, async () => { const x = await req('POST', 'v11/codes', { code: cd.code.value.trim(), points: Number(cd.points.value), maxUses: Number(cd.maxUses.value), expiresOn: cd.expiresOn.value, memo: cd.memo.value }); toast(`코드 ${x.code} 만들었어요`); await reload(box, v11); });
  const pq = inp({ maxlength: 80, placeholder: '예: 다음 경매 상품은 뭐가 좋아요?' }), po = inp({ maxlength: 160, placeholder: '쉼표로 2~5개: 과일, 빵, 커피' }), pd = inp({ type: 'number', min: 1, max: 30, value: 7 });
  const mkp = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '질문 올리기 (이전 질문은 닫힘)');
  act(mkp, async () => { await req('POST', 'v11/polls', { question: pq.value, options: po.value.split(',').map((x) => x.trim()).filter(Boolean), days: Number(pd.value) }); toast('올렸어요'); await reload(box, v11); });
  const ai = { kind: h('select', { class: 'ad-input' }, ...[['quiz', '퀴즈 3문제'], ['notice', '공지 문구'], ['prize', '경품 소개']].map(([v, t]) => h('option', { value: v! }, t!))), topic: inp({ maxlength: 200, placeholder: '주제' }) };
  const out = h('textarea', { class: 'ad-input', rows: 6, readonly: true, placeholder: 'AI 초안이 여기에 나와요. 사실 확인 후 고쳐서 쓰세요.' });
  const aiGo = h('button', { class: 'ad-btn', type: 'button', disabled: !r.aiOn }, r.aiOn ? '초안 만들기' : '꺼짐 (KG_AI_KEY 없음)');
  act(aiGo, async () => { const x = await req('POST', 'ai/draft', { kind: (ai.kind as HTMLSelectElement).value, topic: ai.topic.value }); (out as HTMLTextAreaElement).value = `${x.draft}\n\n※ ${x.note}`; });
  box.append(
    sec('보너스 코드', '한 사람당 1번, 코드당 최대 1,000P. 현금·상품으로 바꿀 수 없는 포인트예요.',
      h('div', { class: 'ad-grid' }, field('코드', cd.code), field('포인트', cd.points), field('수량', cd.maxUses), field('기한', cd.expiresOn), field('메모', cd.memo)), h('div', { class: 'ad-actions' }, mk),
      table(['코드', '포인트', '사용', '기한', '상태', '메모', ''], (r.codes as J[]).map((c) => [c.code, won(c.points), `${c.used}/${c.max_uses}`, c.expires_on, c.status, c.memo,
        c.status === 'ON' ? btn('멈추기', () => req('POST', `v11/codes/${c.code}/stop`, {}), true) : null]))),
    sec('오늘의 질문', '이름·연락처 같은 개인정보는 묻지 마세요. 참여하면 10P, 결과는 비율만 보여요.',
      h('div', { class: 'ad-grid' }, field('질문', pq), field('보기', po), field('기간(일)', pd)), h('div', { class: 'ad-actions' }, mkp),
      table(['질문', '보기', '기간', '참여', '상태', ''], (r.polls as J[]).map((p) => [p.question, (p.options ?? []).join(' / '), `${p.starts_on}~${p.ends_on}`, p.votes, p.status,
        p.status === 'ON' ? btn('닫기', () => req('POST', `v11/polls/${p.id}/close`, {}), true) : null]))),
    sec('적립 누락 문의', '확인 후 답변을 남겨 주세요. 포인트를 넣어 줄 때는 "회원·포인트"에서 조정해요.',
      table(['회원', '내용', '설명', '상태', '답변'], (r.inquiries as J[]).map((q) => {
        const a = inp({ maxlength: 300, value: q.answer ?? '' });
        return [q.user, q.about, q.memo, q.status === 'OPEN' ? '확인 중' : '답변 완료', h('span', { class: 'ad-actions' }, a, btn('답변', () => req('POST', `v11/inquiries/${q.id}/answer`, { answer: a.value })))];
      }))),
    sec('랭킹 보너스', r.rankBonusOn ? `지난주 1~3위에게 ${(r.rankBonus as number[]).map(won).join('·')}P. 주마다 한 번만 지급돼요.` : '꺼져 있어요. 게임 결과 보상이 게임산업법 경품 규정에 걸리는지 전문가 확인 후 "기능 켜기·끄기"에서 켜세요.',
      r.rankBonusOn ? btn('지난주 보너스 지급', async () => { const x = await req('POST', 'v11/rank-bonus', {}); toast(`${x.week} 주 ${x.paid.length}명 지급`); }) : null),
    sec('서버 오류', `최근 24시간 ${r.errors.today}건. 개인정보 없이 종류·경로만 남기고 30일 뒤 지워져요.`,
      table(['시각', '종류', '경로', '내용'], (r.errors.recent as J[]).map((e) => [kst(e.at), e.kind, e.path, e.message]), '오류가 없어요')),
    sec('AI 초안 도우미', '회원 정보는 보내지 않고 주제만 보내요. 결과는 초안일 뿐, 사실을 확인하고 고친 뒤 올려 주세요.',
      h('div', { class: 'ad-grid' }, field('종류', ai.kind), field('주제', ai.topic)), h('div', { class: 'ad-actions' }, aiGo), out));
}
async function reload(box: HTMLElement, fn: (b: HTMLElement) => Promise<void>) { const n = h('div', {}); await fn(n); box.replaceChildren(...n.childNodes); }

// ───────── 경매 상품 상세 (사진 여러 장 + 상태·정가·검수·구성품) ─────────
async function auctions(box: HTMLElement) {
  const r = await req('GET', 'auctions');
  box.append(h('p', { class: 'ad-note' }, '사진은 매장(판매처)이 직접 준 사진이나 직접 찍은 사진만 올려 주세요. 다른 쇼핑몰·브랜드 사이트의 사진을 내려받아 올리면 저작권 침해가 될 수 있어요. 사진 제공자와 원문 링크를 꼭 적어 주세요.'));
  for (const a of r.items as J[]) {
    const sp = (a.spec ?? {}) as J;
    const cond = h('select', { class: 'ad-input' }, ...(r.conditions as string[]).map((c) => h('option', { value: c, selected: c === (sp.condition ?? '새상품') }, c)));
    const list = inp({ type: 'number', min: 0, step: 1000, value: sp.listPrice ?? '' });
    const checks = inp({ maxlength: 400, value: (sp.checks ?? []).join(', '), placeholder: '쉼표로: 작동 확인, 외관 흠집, …' });
    const boxes = inp({ maxlength: 400, value: (sp.box ?? []).join(', '), placeholder: '쉼표로: 본품, 보증서, …' });
    const warranty = inp({ maxlength: 60, value: sp.warranty ?? '', placeholder: '예: 판매처 보증 1년' });
    const detail = h('textarea', { class: 'ad-input', rows: 3, maxlength: 1000 }); detail.value = a.detail ?? '';
    const credit = inp({ maxlength: 120, value: a.credit ?? '', placeholder: '예: ○○매장 제공, 직접 촬영' });
    const src = inp({ maxlength: 300, value: a.sourceUrl ?? '', placeholder: 'https://… (선택)' });
    const off = () => { const l = Number(list.value), s = Number(a.startPrice); return l > s ? `정가 대비 ${Math.round((1 - s / l) * 100)}% 낮은 시작가` : ''; };
    const offEl = h('small', { class: 'ad-sub' }, off()); list.addEventListener('input', () => { offEl.textContent = off(); });
    const save = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '상세 저장');
    const split = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);
    act(save, async () => {
      await req('POST', `auctions/${a.id}/meta`, { detail: detail.value, credit: credit.value, sourceUrl: src.value,
        spec: { condition: cond.value, listPrice: Math.round(Number(list.value) || 0), checks: split(checks.value), box: split(boxes.value), warranty: warranty.value } });
      toast(`${a.name}: 상세를 저장했어요`);
    });
    const photos = (a.photos ?? []) as string[];
    const gallery = h('div', { class: 'ad-items' }, ...photos.map((p, i) => {
      const del = h('button', { class: 'ad-btn ad-btn--small ad-btn--danger', type: 'button' }, '삭제');
      act(del, async () => { if (!confirm('이 사진을 지울까요?')) return; await req('POST', `auctions/${a.id}/photos/delete`, { index: i }); await reload(box, auctions); });
      const url = p.startsWith('uploads/') ? `../${p}` : `../${p}`;
      return h('div', { class: 'ad-item' }, h('img', { src: url, alt: '' }), h('span', {}, i === 0 ? '대표 사진' : `${i + 1}번`), p.startsWith('uploads/') ? del : h('small', {}, '기본 사진'));
    }));
    const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'ad-input', multiple: true });
    const up = h('button', { class: 'ad-btn', type: 'button' }, '사진 올리기');
    act(up, async () => {
      const fs = [...(file.files ?? [])];
      if (!fs.length) { toast('사진을 골라 주세요', true); return; }
      for (const f of fs) await req('POST', `auctions/${a.id}/photos`, { image: await shrinkKeep(f, 1280) });
      toast(`사진 ${fs.length}장을 올렸어요`); await reload(box, auctions);
    });
    box.append(h('details', { class: 'ad-card ad-details' },
      h('summary', {}, h('b', {}, a.name), ` · ${a.category} · 시작가 ${won(a.startPrice)}원 · 사진 ${photos.length}장${a.status !== 'OPEN' ? ' · ' + a.status : ''}`),
      h('h4', {}, `사진 (최대 ${r.maxPhotos}장, 첫 장이 대표)`), gallery, h('div', { class: 'ad-row ad-row--wrap' }, file, up),
      h('div', { class: 'ad-grid' }, field('상태', cond), field('정가(원)', list, '시작가보다 높으면 할인율이 보여요'), offEl,
        field('검수 항목', checks), field('구성품', boxes), field('보증', warranty), field('사진 제공', credit), field('원문 링크', src)),
      field('설명', detail), h('div', { class: 'ad-actions' }, save)));
  }
}

// ───────── 광고 ─────────
const SLOT: Record<string, string> = { top: '위 배너', bottom: '아래 배너', popup: '공지 팝업' };
async function ads(box: HTMLElement) {
  const r = await req('GET', 'ads'), caps = r.caps === true; // 새 서버부터: 하루 횟수·전체 노출 제한과 배너마다 센 수(docs/API-AD-BANNERS.md)
  const f = {
    id: inp({ type: 'hidden' }), slot: h('select', { class: 'ad-input' }, ...Object.entries(SLOT).map(([v, t]) => h('option', { value: v }, t))),
    label: inp({ maxlength: 12, placeholder: '예: 광고, 이벤트' }), title: inp({ maxlength: 60 }), body: inp({ maxlength: 160 }),
    href: inp({ placeholder: '#/live 또는 https://...' }), cta: inp({ maxlength: 16, placeholder: '예: 보러 가기' }),
    tone: h('select', { class: 'ad-input' }, ...[['purple', '보라'], ['mint', '민트'], ['ink', '진한 남색']].map(([v, t]) => h('option', { value: v }, t))),
    startsAt: inp({ type: 'datetime-local' }), endsAt: inp({ type: 'datetime-local' }), sort: inp({ type: 'number', value: 0 }),
    perDay: inp({ type: 'number', min: 1, max: 100, placeholder: '비우면 제한 없음' }), maxShow: inp({ type: 'number', min: 1, max: 100000000, placeholder: '비우면 제한 없음' }),
    active: h('input', { type: 'checkbox', checked: true }),
  };
  const toLocal = (utc: string | null) => { if (!utc) return ''; const d = new Date(utc.replace(' ', 'T') + 'Z'); return new Date(+d + 9 * 3600e3).toISOString().slice(0, 16); };
  const fill = (a: J | null) => {
    f.id.value = a?.id ?? ''; f.slot.value = a?.slot ?? 'top'; f.label.value = a?.label ?? ''; f.title.value = a?.title ?? ''; f.body.value = a?.body ?? '';
    f.href.value = a?.href ?? ''; f.cta.value = a?.cta ?? ''; f.tone.value = a?.tone ?? 'purple'; f.startsAt.value = toLocal(a?.starts_at ?? null);
    f.endsAt.value = toLocal(a?.ends_at ?? null); f.sort.value = String(a?.sort_order ?? 0); f.active.checked = a ? Number(a.active) === 1 : true;
    f.perDay.value = String(a?.per_day ?? ''); f.maxShow.value = String(a?.max_show ?? '');
    save.textContent = a ? '광고 고치기' : '광고 추가';
  };
  const save = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '광고 추가');
  const reset = h('button', { class: 'ad-btn ad-btn--ghost', type: 'button', onclick: () => fill(null) }, '새로 쓰기');
  act(save, async () => {
    await req('POST', 'ads', { id: f.id.value || undefined, slot: f.slot.value, label: f.label.value, title: f.title.value, body: f.body.value, href: f.href.value, cta: f.cta.value, tone: f.tone.value,
      startsAt: f.startsAt.value || null, endsAt: f.endsAt.value || null, sort: Number(f.sort.value) || 0, active: f.active.checked,
      ...(caps && { perDay: Number(f.perDay.value) || null, maxShow: Number(f.maxShow.value) || null }) });
    toast('저장했어요'); await reload(box, ads);
  });
  const at = (utc: string | null) => utc ? Date.parse(`${utc.replace(' ', 'T')}Z`) : NaN, now = Date.now();
  const phase = (a: J) => !Number(a.active) ? '꺼짐' : at(a.ends_at) <= now ? '끝남' : at(a.starts_at) > now ? '예정' : caps && Number(a.max_show) && Number(a.show_n) >= Number(a.max_show) ? '횟수 다 참' : '나가는 중';
  box.append(
    h('p', { class: 'ad-sub' }, '여기에 광고를 하나라도 넣으면 기본 광고(파일) 대신 이 목록이 나가요. 기간은 한국 시간이에요.'),
    table(['자리', '제목', '링크', '기간', '상태', ...(caps ? ['본 수', '누른 수', '누른 비율'] : []), ''], (r.ads as J[]).map((a) => {
      const edit = h('button', { class: 'ad-btn ad-btn--small', type: 'button', onclick: () => { fill(a); f.title.focus(); } }, '고치기');
      const del = h('button', { class: 'ad-btn ad-btn--small ad-btn--danger', type: 'button' }, '삭제');
      act(del, async () => { if (!confirm(`"${a.title}" 광고를 지울까요?`)) return; await req('POST', `ads/${a.id}/delete`, {}); await reload(box, ads); });
      return [SLOT[a.slot] ?? a.slot, a.title, a.href ?? '', `${kst(a.starts_at) || '처음부터'} ~ ${kst(a.ends_at) || '계속'}`, phase(a), ...(caps ? [`${Number(a.show_n ?? 0).toLocaleString()}${a.max_show ? ` / ${Number(a.max_show).toLocaleString()}` : ''}`, Number(a.click_n ?? 0).toLocaleString(), Number(a.show_n) >= 30 ? `${Math.round(Number(a.click_n ?? 0) / Number(a.show_n) * 1000) / 10}%` : '-'] : []), h('span', { class: 'ad-row' }, edit, del)];
    }), '등록한 광고가 없어요. 지금은 기본 광고가 나가고 있어요.'),
    h('h3', { class: 'ad-h3' }, '광고 쓰기'),
    h('div', { class: 'ad-grid' }, field('자리', f.slot), field('작은 표시', f.label), field('제목', f.title), field('내용', f.body), field('링크', f.href, '#/로 시작하는 앱 안 주소나 https:// 주소만'),
      field('버튼 글', f.cta), field('색', f.tone), field('시작', f.startsAt), field('끝', f.endsAt), field('순서', f.sort),
      ...(caps ? [field('한 사람 하루 횟수', f.perDay, '같은 사람에게 하루에 보일 횟수'), field('전체 노출 수', f.maxShow, '이만큼 보이면 저절로 멈춰요. 하루에 한 사람을 한 번으로 세요')] : []),
      h('label', { class: 'ad-check' }, f.active, ' 노출')),
    h('div', { class: 'ad-actions' }, reset, save), f.id);
}

// ───────── 앱 안 설문 카드 ─────────
const SPOT: Record<string, string> = { home: '홈', mall: '쇼핑몰', game: '게임' };
async function spots(box: HTMLElement) {
  const r = await req('GET', 'survey-spots'), id = inp({ placeholder: '설문 주소나 12자리 번호' }), days = inp({ type: 'number', min: 1, max: 30, value: 7 });
  const spot = h('select', { class: 'ad-input' }, ...Object.entries(SPOT).map(([v, t]) => h('option', { value: v }, t))), save = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '이 자리에 보이기');
  act(save, async () => {
    const surveyId = /[0-9a-f]{12}/.exec(id.value)?.[0]; if (!surveyId) return toast('설문 주소를 확인해 주세요');
    const startsAt = Date.now(); await req('POST', 'survey-spots', { spot: spot.value, surveyId, startsAt, endsAt: startsAt + Math.min(30, Math.max(1, Number(days.value) || 7)) * 864e5 });
    toast('저장했어요'); await reload(box, spots);
  });
  const day = (ms: number) => new Date(ms).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' });
  box.append(
    h('p', { class: 'ad-sub' }, '톡에서 만든 앱 전체 설문을 골라 두면 아직 답하지 않은 회원에게 하루 한 번만 물어요. 기능 관리에서 설문 카드를 켜야 보여요.'),
    table(['자리', '설문', '끝', '상태', '답한 수', ''], (r.items as J[]).map((s) => {
      const off = h('button', { class: 'ad-btn ad-btn--small', type: 'button' }, '내리기');
      act(off, async () => { await req('POST', 'survey-spots/remove', { spot: s.spot, surveyId: s.surveyId }); await reload(box, spots); });
      return [SPOT[s.spot] ?? s.spot, s.title, day(s.endsAt), s.live ? '보이는 중' : '끝남', Number(s.total).toLocaleString(), off];
    }), '고른 설문이 없어요.'),
    h('div', { class: 'ad-grid' }, field('설문', id), field('자리', spot), field('며칠 동안', days)), h('div', { class: 'ad-actions' }, save));
}

// ───────── 광고 영상 ─────────
/** 휴대폰의 영상을 나눠 올린다(docs/API-VIDEO-UPLOAD.md). 끊기면 서버가 받은 곳부터 이어 보낸다 */
const CHUNK = 700 * 1024; // base64로 늘어도 1MiB 아래
const b64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => no(r.error); r.readAsDataURL(b); });
async function uploadVideo(file: File, step: (done: number) => void): Promise<string> {
  if (!/^video\/(mp4|webm)$/.test(file.type)) throw new Error('MP4나 WEBM 영상만 올릴 수 있어요');
  if (file.size > 100 * 1024 * 1024) throw new Error('영상은 100MB까지예요');
  let st = await req<{ id: string; offset: number; size: number }>('POST', 'video-uploads', { size: file.size });
  for (let tries = 0; st.offset < file.size;) {
    try { st = { ...st, ...await req<{ offset: number }>('POST', `video-uploads/${encodeURIComponent(st.id)}`, { offset: st.offset, data: await b64(file.slice(st.offset, st.offset + CHUNK)) }) }; tries = 0; step(st.offset / file.size); }
    catch (e) { if (++tries > 3) throw e; st = await req('GET', `video-uploads/${encodeURIComponent(st.id)}`); } // 어긋나거나 끊기면 서버가 받은 곳을 다시 묻는다
  }
  return (await req<{ file: string }>('POST', `video-uploads/${encodeURIComponent(st.id)}/finish`, {})).file;
}
/** 오늘의 포인트(docs/API-TODAY-POINTS.md): 값은 서버가 날마다 뽑고, 여기서는 범위와 개수, 특정 날 값만 정한다 */
async function todayPoints(box: HTMLElement) {
  let r: J; try { r = await req('GET', 'today-points'); } catch (e) { if (e instanceof HttpErr && e.status === 404) { box.append(h('p', { class: 'ad-sub' }, '이 서버에는 아직 오늘의 포인트가 없어요. 서버를 올린 뒤에 다시 열어 주세요.')); return; } throw e; }
  const items = r.items as { id: string; name: string; min: number; max: number }[]; // 목록과 이름은 서버 설정이 기준(관리자 화면이 앱 게임 코드를 싣지 않게)
  const num = (v: unknown, min: number, max: number) => inp({ type: 'number', min, max, step: 1, value: Number(v) || min });
  const f = { on: h('input', { type: 'checkbox', checked: r.on === true }), hotCount: num(r.hotCount, 0, 20), hotMin: num(r.hotMin, 1, 10), hotMax: num(r.hotMax, 1, 10) };
  const rows = items.map((it) => ({ it, min: num(it.min, 0, 100000), max: num(it.max, 0, 100000) }));
  const save = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '저장');
  act(save, async () => {
    await req('POST', 'today-points', { on: f.on.checked, hotCount: +f.hotCount.value, hotMin: +f.hotMin.value, hotMax: +f.hotMax.value, items: rows.map((x) => ({ id: x.it.id, min: +x.min.value, max: +x.max.value })) });
    toast('저장했어요. 내일 0시 값부터 바뀌어요'); await reload(box, todayPoints);
  });
  const fix = { day: inp({ type: 'date' }), id: h('select', { class: 'ad-input' }, ...items.map((it) => h('option', { value: it.id }, it.name))), points: num(100, 0, 100000), hot: h('input', { type: 'checkbox' }) };
  const put = h('button', { class: 'ad-btn', type: 'button' }, '그날 값 정하기');
  act(put, async () => { await req('POST', 'today-points/fix', { day: fix.day.value, rows: [{ id: fix.id.value, points: +fix.points.value, hot: fix.hot.checked }] }); toast('정했어요'); await reload(box, todayPoints); });
  box.append(
    h('p', { class: 'ad-sub' }, '한국 시각 0시마다 서버가 범위 안에서 값을 뽑아 모든 회원에게 같은 값을 줘요. 높은 포인트는 전날 높았던 것을 빼고 고르고, 이기고 지는 것과 상관없이 끝까지 한 판에만 줘요. 내일 값은 미리 보이지 않아요.'),
    h('div', { class: 'ad-grid' }, h('label', { class: 'ad-check' }, f.on, ' 오늘의 포인트 켜기'), field('높은 포인트 개수', f.hotCount), field('높은 포인트 배수 (최소)', f.hotMin), field('높은 포인트 배수 (최대)', f.hotMax)),
    table(['게임·활동', '최소 P', '최대 P'], rows.map((x) => [x.it.name, x.min, x.max])), h('div', { class: 'ad-actions' }, save),
    h('h3', { class: 'ad-h3' }, '특정 날 직접 정하기'),
    h('div', { class: 'ad-grid' }, field('날짜', fix.day), field('게임·활동', fix.id), field('포인트', fix.points), h('label', { class: 'ad-check' }, fix.hot, ' 높은 포인트로 표시')), h('div', { class: 'ad-actions' }, put),
    table(['날짜', '게임·활동', '포인트', '높음'], (r.fixed as J[] ?? []).map((x) => [x.day, items.find((it) => it.id === x.id)?.name ?? x.id, `${x.points}P`, x.hot ? '예' : ''])));
}
async function videos(box: HTMLElement) {
  const r = await req('GET', 'videos');
  const files = r.files as string[];
  const f = {
    file: h('select', { class: 'ad-input' }, h('option', { value: '' }, files.length ? '파일 고르기' : '올린 파일이 없어요'), ...files.map((x) => h('option', { value: x }, x))),
    title: inp({ maxlength: 100 }), store: inp({ maxlength: 60 }), endsAt: inp({ type: 'datetime-local' }),
    ad: h('input', { type: 'checkbox', checked: true }), rights: h('input', { type: 'checkbox' }),
  };
  const view = h('video', { controls: true, muted: true, playsinline: true, preload: 'metadata', class: 'ad-video' });
  view.hidden = true;
  const known = (x: string) => (r.videos as J[]).find((v) => v.hls_url === `/video_clips/${x}`);
  f.file.addEventListener('change', () => {
    const x = f.file.value, v = known(x);
    view.hidden = !x;
    if (x) view.src = `/video_clips/${x}`; else view.removeAttribute('src');
    f.title.value = v?.title ?? ''; f.store.value = v?.store_name ?? ''; f.ad.checked = v ? Number(v.ad) === 1 : true; f.rights.checked = false;
    f.endsAt.value = v?.rights_expire_at ? new Date(+new Date(v.rights_expire_at.replace(' ', 'T') + 'Z') + 9 * 3600e3).toISOString().slice(0, 16) : '';
  });
  const save = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '저장하고 공개');
  function upBox() {
    const pick = h('input', { type: 'file', accept: 'video/mp4,video/webm', class: 'ad-input', 'aria-label': '올릴 영상' }), bar = h('progress', { max: 1, value: 0, hidden: true }), go = h('button', { class: 'ad-btn', type: 'button' }, '영상 올리기');
    act(go, async () => {
      const file = pick.files?.[0]; if (!file) throw new Error('올릴 영상을 골라 주세요');
      bar.hidden = false; let name: string;
      try { name = await uploadVideo(file, (x) => { bar.value = x; }); }
      catch (e) { if (e instanceof HttpErr && [404, 405, 503].includes(e.status)) throw new Error('업데이트 중이에요. 지금은 영상을 FTP로 올려 주세요'); throw e; } // 503: 서버에 영상 저장소·변환 프로그램이 아직 없음(VIDEO_IO)
      toast('올렸어요. 아래에서 제목을 적고 저장해 주세요'); await reload(box, videos);
      const sel = box.querySelector<HTMLSelectElement>('select.ad-input'); if (sel && [...sel.options].some((o) => o.value === name)) { sel.value = name; sel.dispatchEvent(new Event('change')); }
    });
    return h('div', { class: 'ad-grid' }, field('휴대폰 영상 바로 올리기 (MP4·WEBM, 100MB까지)', pick), bar, h('div', { class: 'ad-actions' }, go));
  }
  act(save, async () => {
    if (f.file.value && !Number.isFinite(view.duration)) throw new Error('영상 길이를 아직 읽지 못했어요. 미리 보기가 나오는지 확인해 주세요');
    await req('POST', 'videos', { file: f.file.value, title: f.title.value, store: f.store.value, durationMs: Math.round(view.duration * 1000), ad: f.ad.checked, rights: f.rights.checked, endsAt: f.endsAt.value || null });
    toast('저장했어요'); await reload(box, videos);
  });
  box.append(
    h('p', { class: 'ad-sub' }, '영상을 90% 넘게 본 사람에게 한 번만 포인트를 줘요. 포인트와 하루 편수는 "보상·상한 정책"에서 바꿔요.'),
    table(['영상', '매장·광고주', '종류', '길이', '끝', '적립한 사람', '나간 포인트', '상태', ''], (r.videos as J[]).map((v) => {
      const on = v.status === 'PUBLISHED';
      const b = h('button', { class: 'ad-btn ad-btn--small', type: 'button' }, on ? '숨기기' : '공개');
      act(b, async () => { await req('POST', `videos/${v.id}/toggle`, { on: !on }); await reload(box, videos); });
      return [v.title, v.store_name, Number(v.ad) ? '광고' : '일반', `${Math.round(v.duration_ms / 1000)}초`, kst(v.rights_expire_at) || '계속', won(v.viewers), `${won(v.paid)}P`,
        !v.hls_url ? '파일 없음 (손님에게 안 보임)' : on ? '공개' : '숨김', b];
    }), '등록한 영상이 없어요.'),
    h('h3', { class: 'ad-h3' }, '영상 등록·고치기'),
    upBox(),
    h('p', { class: 'ad-sub' }, '휴대폰에서 바로 올리거나, FTP로 서버의 video_clips 폴더에 mp4 파일을 올려 주세요. 파일 이름은 영문, 숫자, -, _만 돼요.'),
    h('div', { class: 'ad-grid' }, field('파일', f.file), field('제목', f.title), field('매장·광고주', f.store), field('끝나는 때', f.endsAt, '비워 두면 계속 보여요'),
      h('label', { class: 'ad-check' }, f.ad, ' 광고 영상 (화면에 "광고" 표시)'), h('label', { class: 'ad-check' }, f.rights, ' 이 영상을 써도 되는 권리를 확인했어요')),
    view, h('div', { class: 'ad-actions' }, save));
}

// ───────── 매장 광고 포인트 (1P = 1원, 입금 확인형) ─────────
async function adpoints(box: HTMLElement) {
  const r = await req('GET', 'adpoints');
  const info = r.info as J, won = (n: number) => `${Number(n).toLocaleString('ko-KR')}`;
  const storeSel = () => h('select', { class: 'ad-input' }, ...(r.stores as J[]).map((s) => h('option', { value: s.id }, `${s.name} (${won(s.balance)}P)`)));
  const o = { store: storeSel(), amount: inp({ type: 'number', min: info.minOrder, max: info.maxOrder, step: 1000, value: 100000 }), depositor: inp({ maxlength: 40 }), memo: inp({ maxlength: 200 }) };
  const sp = { store: storeSel(), days: inp({ type: 'number', min: 1, max: info.maxDays, value: 7 }) };
  const order = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '주문 등록 (입금 대기)');
  act(order, async () => { await req('POST', 'adpoints/orders', { storeId: o.store.value, amount: Number(o.amount.value), depositor: o.depositor.value, memo: o.memo.value }); toast('주문을 등록했어요. 입금을 확인하면 "입금 확인"을 눌러 주세요'); await reload(box, adpoints); });
  const spend = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '홍보 기간 늘리기');
  act(spend, async () => { const d = Number(sp.days.value); if (!confirm(`${d}일 홍보에 ${won(d * info.dailyPrice)}P를 쓸까요?`)) return; await req('POST', 'adpoints/spend', { storeId: sp.store.value, days: d }); toast('홍보 기간을 늘렸어요'); await reload(box, adpoints); });
  const ST: J = { REQUESTED: '입금 대기', PAID: '입금 확인', CANCELLED: '취소' };
  box.append(
    h('p', { class: 'ad-sub' }, `광고 포인트는 회원 포인트와 따로 쌓이고 현금으로 바꿀 수 없어요. 1P = ${info.pointWon}원, 홍보 하루 ${won(info.dailyPrice)}P. 온라인 결제는 없고, 통장에 입금된 것을 확인한 뒤에만 "입금 확인"을 눌러 주세요.`),
    h('p', { class: info.bank ? 'ad-note' : 'ad-err' }, info.bank ? `입금 계좌 안내: ${info.bank}` : '입금 계좌가 아직 없어요. config.php에 KG_AD_BANK를 적으면 매장 광고 안내 화면에 나와요.'),
    h('h3', { class: 'ad-h3' }, '매장별 광고 포인트'),
    table(['매장', '광고 포인트', '홍보 끝'], (r.stores as J[]).map((s) => [s.name, `${won(s.balance)}P`, s.promo_until ? kst(s.promo_until) : '-']), '등록한 매장이 없어요. 매장·상품에서 먼저 매장을 만들어 주세요.'),
    h('h3', { class: 'ad-h3' }, '주문 등록'),
    h('div', { class: 'ad-grid' }, field('매장', o.store), field('입금 금액(원)', o.amount, `${won(info.minOrder)}~${won(info.maxOrder)}원, 1,000원 단위`), field('입금자 이름', o.depositor), field('메모', o.memo)),
    h('div', { class: 'ad-actions' }, order),
    h('h3', { class: 'ad-h3' }, '주문 목록'),
    table(['번호', '매장', '금액', '입금자', '상태', '등록', ''], (r.orders as J[]).map((x) => {
      const ok = h('button', { class: 'ad-btn ad-btn--small', type: 'button' }, '입금 확인');
      act(ok, async () => { if (!confirm(`${x.depositor} 님 ${won(x.amount_won)}원 입금을 통장에서 확인했나요? 확인하면 ${won(x.points)}P가 적립돼요.`)) return; await req('POST', `adpoints/orders/${x.id}/confirm`, {}); toast('적립했어요'); await reload(box, adpoints); });
      const no = h('button', { class: 'ad-btn ad-btn--small ad-btn--danger', type: 'button' }, '취소');
      act(no, async () => { if (!confirm('이 주문을 취소할까요?')) return; await req('POST', `adpoints/orders/${x.id}/cancel`, {}); await reload(box, adpoints); });
      return [x.id, x.store_name ?? x.store_id, `${won(x.amount_won)}원`, x.depositor, ST[x.status] ?? x.status, kst(x.created_at), x.status === 'REQUESTED' ? h('span', { class: 'ad-row' }, ok, no) : ''];
    }), '주문이 없어요'),
    h('h3', { class: 'ad-h3' }, '광고 포인트로 홍보하기'),
    h('p', { class: 'ad-sub' }, '홍보 중인 매장은 게임 화면 매장 광고에 먼저 나와요.'),
    h('div', { class: 'ad-grid' }, field('매장', sp.store), field('홍보 일수', sp.days, `하루 ${won(info.dailyPrice)}P, 최대 ${info.maxDays}일`)),
    h('div', { class: 'ad-actions' }, spend));
}

// ───────── 퀴즈 ─────────
const REPORT_REASON: Record<string, string> = { wrong_answer: '정답이 틀림', two_answers: '정답이 둘 이상', typo: '글자 오류', photo: '사진 문제', other: '기타' };
async function quiz(box: HTMLElement, cat = '', q = '') {
  const r = await req('GET', `quiz?category=${encodeURIComponent(cat)}&q=${encodeURIComponent(q)}`);
  const cats = r.categories as Record<string, string>;
  const catSel = (v: string, all: boolean) => h('select', { class: 'ad-input' }, ...(all ? [h('option', { value: '' }, '전체 분야')] : []), ...Object.entries(cats).map(([k, t]) => h('option', { value: k, selected: k === v }, t)));
  const fCat = catSel(cat, true), fQ = inp({ value: q, placeholder: '문제 글 검색' });
  const go = h('button', { class: 'ad-btn', type: 'button' }, '찾기');
  act(go, async () => { const n = h('div', {}); await quiz(n, fCat.value, fQ.value.trim()); box.replaceChildren(...n.childNodes); });
  fQ.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
  const nCat = catSel(cat || Object.keys(cats)[0], false), nQ = inp({ maxlength: 200 }), nA = inp({ maxlength: 80 }), nW = [inp({ maxlength: 80 }), inp({ maxlength: 80 }), inp({ maxlength: 80 })];
  const add = h('button', { class: 'ad-btn ad-btn--main', type: 'button' }, '문제 추가');
  act(add, async () => { const x = await req('POST', 'quiz', { category: nCat.value, question: nQ.value, answer: nA.value, wrong1: nW[0].value, wrong2: nW[1].value, wrong3: nW[2].value }); toast(`${x.id}번 문제를 추가했어요`); nQ.value = nA.value = ''; for (const w of nW) w.value = ''; go.click(); });
  const csv = h('textarea', { class: 'ad-input ad-textarea', rows: 5, placeholder: 'capital,프랑스의 수도는?,파리,리옹,마르세유,니스' });
  const imp = h('button', { class: 'ad-btn', type: 'button' }, 'CSV 넣기');
  act(imp, async () => { const x = await req('POST', 'quiz/import', { csv: csv.value }); toast(`${x.added}문제를 넣었어요`); csv.value = ''; go.click(); });
  const rep = await req('GET', 'quiz/reports');
  const repRows = (rep.rows as J[]).map((x) => {
    const t = h('button', { class: 'ad-btn ad-btn--small', type: 'button' }, Number(x.active) ? '끄기' : '켜기');
    act(t, async () => { await req('POST', `quiz/${x.id}/toggle`, {}); go.click(); });
    const c = h('button', { class: 'ad-btn ad-btn--small', type: 'button' }, '문제없음');
    act(c, async () => { await req('POST', `quiz/${x.id}/reports/clear`, {}); toast('신고를 비웠어요'); go.click(); });
    const why = String(x.reasons ?? '').split(',').map((k) => REPORT_REASON[k] ?? k).join(', ');
    return [x.id, cats[x.category] ?? x.category, x.question + (x.media ? ` [${x.media}]` : ''), x.answer, `${x.wrong1} / ${x.wrong2} / ${x.wrong3}`, `${x.reports}명 · ${why}`, Number(x.active) ? '사용' : '꺼짐', h('span', { class: 'ad-row' }, t, c)];
  });
  box.append(
    h('h3', { class: 'ad-h3' }, `신고된 문제 (${repRows.length})`),
    h('p', { class: 'ad-sub' }, `회원 ${rep.autoHide}명이 신고하면 자동으로 꺼져요. 고친 뒤 켜거나, 문제없으면 "문제없음"으로 신고를 비워요.`),
    table(['번호', '분야', '문제', '정답', '오답', '신고', '사용', ''], repRows, '최근 90일 신고가 없어요'),
    h('h3', { class: 'ad-h3' }, '문제 찾기'),
    h('div', { class: 'ad-row' }, fCat, fQ, go),
    table(['번호', '분야', '문제', '정답', '오답', '사용', ''], (r.rows as J[]).map((x) => {
      const t = h('button', { class: 'ad-btn ad-btn--small', type: 'button' }, Number(x.active) ? '끄기' : '켜기');
      act(t, async () => { await req('POST', `quiz/${x.id}/toggle`, {}); go.click(); });
      return [x.id, cats[x.category] ?? x.category, x.question, x.answer, `${x.wrong1} / ${x.wrong2} / ${x.wrong3}`, Number(x.active) ? '사용' : '꺼짐', t];
    }), '조건에 맞는 문제가 없어요'),
    h('p', { class: 'ad-note' }, '최근 100문제까지 보여요. 끈 문제는 새 판에 나오지 않아요.'),
    h('h3', { class: 'ad-h3' }, '문제 추가'),
    h('div', { class: 'ad-grid' }, field('분야', nCat), field('문제', nQ), field('정답', nA), field('오답 1', nW[0]), field('오답 2', nW[1]), field('오답 3', nW[2])),
    h('div', { class: 'ad-actions' }, add),
    h('h3', { class: 'ad-h3' }, 'CSV로 여러 문제 넣기'),
    h('p', { class: 'ad-sub' }, `한 줄에 한 문제: 분야ID,문제,정답,오답1,오답2,오답3 (최대 500줄). 쉼표가 들어간 칸은 "따옴표"로 감싸요. 분야ID: ${Object.keys(cats).join(', ')}`),
    csv, h('div', { class: 'ad-actions' }, imp));
}

// ───────── 실시간 경매 ─────────
async function live(box: HTMLElement) {
  const r = await req('GET', 'live');
  box.append(h('p', { class: 'ad-sub' }, '최근 48회. 회차 번호는 한국 시간 시작 시각이에요 (예: 202612111430 = 12월 11일 14:30).'),
    table(['회차', '상품', '사전 신청', '낙찰', '낙찰가', '낙찰 시각'], (r.rounds as J[]).map((x) => [
      x.id, x.item_id, won(x.entries), x.winner_kind === 'AI' ? 'AI 참여자' : x.winner_kind === 'USER' ? '회원' : '-', x.win_price ? won(x.win_price) + '원' : '-', kst(x.won_at)]),
    '아직 열린 경매가 없어요'));
}

// ───────── 할인권·연결 ─────────
async function coupons(box: HTMLElement) {
  const r = await req('GET', 'coupons');
  box.append(
    table(['교환 시각', '회원', '할인권', '상태', '코드', '까까바 회원'], (r.orders as J[]).map((o) => [kst(o.created_at), h('code', {}, String(o.user_id).slice(0, 8)), won(o.face_value_won) + '원', o.status, o.coupon_code ?? '-', o.member_id ?? '-']), '교환 내역이 없어요'),
    h('h3', { class: 'ad-h3' }, '최근 까까바 연결'),
    table(['연결 시각', '회원', '까까바 회원'], (r.links as J[]).map((l) => [kst(l.used_at), h('code', {}, String(l.user_id).slice(0, 8)), l.member_id ?? '-']), '연결한 회원이 없어요'));
}

// ───────── 까까바로 보낸 포인트 ─────────
const SEND_ST: Record<string, string> = { pending: '받는 중', done: '할인권 발급', returned: '돌려줌' };
async function appSends(box: HTMLElement) {
  const r = await req('GET', 'app-sends'), at = (ms: number) => new Date(ms).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false });
  const back = (x: J) => {
    if (x.status !== 'pending' || x.expiresAt + 86_400_000 > Date.now()) return null;
    const why = inp({ placeholder: '까까바 담당과 확인한 내용', maxlength: 200, 'aria-label': '돌려주는 이유' }), b = h('button', { class: 'ad-btn', type: 'button' }, '돌려주기');
    act(b, async () => { if (!why.value.trim()) { toast('까까바와 확인한 내용을 적어 주세요', true); return; } await req('POST', `app-sends/${x.id}/return`, { reason: why.value.trim() }); toast('돌려줬어요'); box.replaceChildren(); await appSends(box); });
    return h('span', {}, why, b);
  };
  box.append(h('p', { class: 'ad-sub' }, `오늘 ${won(r.today)}P를 보냈어요. 하루 넘게 받는 중: ${r.stale}건. 둘 다 나감(돌려준 뒤 발급됨): ${r.both}건 — 까까바와 할인권 무효를 정리해 주세요. 돌려주기는 기한(7일)에서 하루 더 지난 것만, 까까바와 확인한 뒤에 해요.`),
    table(['보낸 시각', '장수', '포인트', '상태', '까까바가 가져감', '기한', '회원(해시)', ''], (r.items as J[]).map((x) => [at(x.at), `${x.vouchers}장`, won(x.points) + 'P',
      SEND_ST[x.status] + (x.cancelling ? ' (취소 부탁)' : '') + (x.both ? ' · 둘 다 나감' : ''), x.pulled ? '예' : '아니요', at(x.expiresAt), h('code', {}, x.member), back(x)]), '보낸 기록이 없어요'));
}

// ───────── 변경 기록 ─────────
const ACTION: Record<string, string> = { login: '로그인', logout: '로그아웃', points: '포인트', policy: '정책', 'store.create': '매장 만들기', 'store.item': '상품 추가', 'appsend.return': '까까바 보내기 돌려줌', 'store.item.delete': '상품 삭제', 'store.status': '매장 상태', 'ad.save': '광고 저장', 'ad.delete': '광고 삭제', 'quiz.save': '퀴즈 추가', 'quiz.toggle': '퀴즈 켜기·끄기', 'quiz.import': '퀴즈 CSV', 'quiz.reports.clear': '퀴즈 신고 비우기' };
async function audit(box: HTMLElement) {
  const r = await req('GET', 'audit');
  box.append(h('p', { class: 'ad-sub' }, '최근 200건. IP는 그대로 남기지 않고 줄인 값(해시)만 남겨요.'),
    table(['시각', '항목', '결과', '내용', 'IP'], (r.rows as J[]).map((x) => [kst(x.at), ACTION[x.action] ?? x.action, Number(x.ok) ? '성공' : '실패', h('code', { class: 'ad-detail' }, x.detail ? String(x.detail).slice(0, 160) : ''), h('code', {}, x.ip_hash)])));
}

showApp();
