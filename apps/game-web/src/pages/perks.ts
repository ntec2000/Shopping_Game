// v11 적립 편의 화면 (#/perks): 오늘의 질문·조각 모으기·게임 단계 보상·보너스 코드·내 포인트 한눈에·누락 문의
import { menuIcon } from '../ui/menu-icon.ts';
import { api } from '../api/index.ts';
import { fmtNum, h, locale, raw, set, toast, tr, withBusy } from '../ui/dom.ts';
import { icPlay, icQrCode } from '../ui/icons.ts';
import { TALK } from '../talk/flag.ts';
import { featureOn, routeOn } from '../ui/features.ts';
import { play } from '../ui/sfx.ts';
import { pointPill, refreshPoints, type Page } from '../ui/shell.ts';
import { CAT_LINK, GAMES, remaining, type Overview, type Poll, type PuzzleView, type StepsView } from '../perks/rules.ts';
import { exTag, loading, retryView, showError } from './common.ts';
import { adVideoCard } from './home-top.ts';

type Pts = { credited: number; balance: number };
const sheet = (id: string, title: string, side: Node | string | null, ...body: (Node | string | null)[]) =>
  h('section', { class: 'sheet', 'aria-labelledby': id }, h('div', { class: 'sheet__head' }, h('h2', { id }, title), side), ...body);
const act = (label: string, disabled: boolean, fn: () => Promise<void>, cls = 'btn btn--block') => {
  const b = h('button', { type: 'button', class: cls, disabled }, label);
  b.addEventListener('click', () => void withBusy(b, async () => { try { await fn(); } catch (e) { showError(e); } }));
  return b;
};
const got = (r: Pts, what: string) => { if (r.credited) { play('coin'); toast(`${what} ${fmtNum(r.credited)}P`); } else toast('오늘 받을 수 있는 한도를 다 채웠어요'); void refreshPoints(r.balance); };

function pollCard(p: Poll | null, reload: () => void) {
  if (!p) return null;
  const body = p.result
    ? h('ul', { class: 'poll' }, ...p.options.map((o, i) => h('li', { class: p.voted === i ? 'is-me' : undefined },
      h('span', {}, raw(o)), h('span', { class: 'poll__bar', role: 'img', 'aria-label': `${p.result![i]}%` }, h('i', { class: `w${Math.round(p.result![i]! / 5) * 5}` })), h('b', { class: 'num' }, `${p.result![i]}%`))))
    : h('div', { class: 'poll-opts' }, ...p.options.map((o, i) => act(o, false, async () => { got(await api.raw<Pts>('POST', `/v1/perks/poll/${p.id}`, { choice: i }), '질문 참여'); reload(); }, 'btn btn--line btn--block')));
  return sheet('pl-h', '오늘의 질문', h('span', { class: 'tag' }, `참여 +${p.points}P`), h('p', { class: 'poll__q' }, raw(p.question)), body,
    h('p', { class: 'muted' }, '이름·연락처는 묻지 않아요. 결과는 전체 비율만 보여 줘요.'));
}

function puzzleCard(z: PuzzleView, reload: () => void) {
  return sheet('pz-h', '조각 모으기', h('span', { class: 'muted num' }, `${z.pieces}/${z.size}`),
    h('div', { class: 'pzl', role: 'img', 'aria-label': `조각 ${z.pieces}개 모음` }, ...Array.from({ length: z.size }, (_, i) => h('span', { class: `pzl__p p${i}${i < z.pieces ? ' is-on' : ''}` }))),
    h('p', { class: 'muted' }, `출석한 날 조각 1개를 순서대로 받아요(뽑기 아님). 9개를 모으면 ${fmtNum(z.points)}P${z.completed ? ` · 완성 ${z.completed}번` : ''}`),
    act(z.today ? '오늘 조각을 받았어요' : z.attendedToday ? '오늘 조각 받기' : '출석 체크 후 받을 수 있어요', z.today || !z.attendedToday, async () => {
      const r = await api.raw<Pts & PuzzleView>('POST', '/v1/perks/puzzle'); r.credited ? got(r, '조각 완성!') : toast('조각을 받았어요'); reload();
    }));
}

function stepsCard(v: StepsView, reload: () => void) {
  return sheet('st-h', '게임 단계 보상', h('span', { class: 'muted' }, '게임마다 한 번씩'),
    h('ul', { class: 'pk-steps' }, ...v.games.map((g) => {
      const next = g.steps.find((s) => !s.claimed);
      const ready = next?.reached;
      return h('li', {},
        h('a', { href: GAMES[g.game]?.[1] ?? '#/play' }, h('b', {}, g.name), g.plays === 0 ? h('span', { class: 'tag tag--mint' }, `첫 판 +${fmtNum(g.steps[0].points)}P`) : null),
        h('span', { class: 'pk-steps__dots', 'aria-label': `${g.plays}판` }, ...g.steps.map((s) => h('i', { class: s.claimed ? 'is-done' : s.reached ? 'is-ready' : undefined, title: `${s.at}판 ${s.points}P` }))),
        next ? act(ready ? `+${next.points}P` : `${next.at}판`, !ready, async () => { got(await api.raw<Pts>('POST', `/v1/perks/steps/${g.game}/${next.at}`), `${g.name} 보너스`); reload(); }, 'btn btn--sm')
          : h('span', { class: 'muted' }, '완료'));
    })),
    h('p', { class: 'muted' }, `누적 1·5·20판을 마치면 ${(v.games[0]?.steps ?? []).map((s) => fmtNum(s.points)).join('·')}P. 하루 게임 보상 한도는 그대로예요.`));
}

function codeCard() {
  const input = h('input', { class: 'input', maxlength: '20', autocomplete: 'off', autocapitalize: 'characters', placeholder: '보너스 코드', 'aria-label': '보너스 코드' }) as HTMLInputElement;
  return sheet('cd-h', '보너스 코드', null, h('div', { class: 'lrow' }, input,
    act('입력', false, async () => { got(await api.raw<Pts>('POST', '/v1/perks/code', { code: input.value }), '보너스 코드'); input.value = ''; }, 'btn')),
    h('p', { class: 'muted' }, '행사·매장에서 받은 코드를 넣으면 포인트를 드려요. 코드마다 1번만 쓸 수 있어요.'));
}

/** I: 오늘 남은 적립 (홈에서도 사용) */
export function todayLeft(o: Overview): HTMLElement | null {
  const left = remaining(o.today).slice(0, 6), total = Math.max(0, o.today.cap - o.today.earned);
  if (!left.length) return null;
  return h('section', { class: 'sheet tl', 'aria-labelledby': 'tl-h' },
    h('div', { class: 'sheet__head' }, h('h2', { id: 'tl-h' }, '오늘 더 받을 수 있어요'), h('span', { class: 'tl__right' }, h('b', { class: 'num tl__sum' }, `최대 ${fmtNum(total)}P`), exTag())),
    h('div', { class: 'strip' }, ...left.map((x) => h('a', { class: 'chip', href: CAT_LINK[x.cat]![1] }, `${tr(CAT_LINK[x.cat]![0])} ${fmtNum(x.left)}P`))));
}

function overviewCard(o: Overview, reload: () => void) {
  const about = h('input', { class: 'input', maxlength: '40', placeholder: '예) 어제 본 영상 적립', 'aria-label': '어떤 적립인지' }) as HTMLInputElement;
  const memo = h('textarea', { class: 'input', maxlength: '300', rows: '2', placeholder: '날짜·시간 등 (선택)', 'aria-label': '설명' }) as HTMLTextAreaElement;
  return [
    sheet('ov-h', '내 포인트 한눈에', null,
      h('dl', { class: 'ov' }, h('div', {}, h('dt', {}, '포인트'), h('dd', { class: 'num' }, `${fmtNum(o.balance)}P`)),
        h('div', {}, h('dt', {}, '오늘 적립'), h('dd', { class: 'num' }, `${fmtNum(o.today.earned)} / ${fmtNum(o.today.cap)}P`)),
        h('div', {}, h('dt', {}, '할인권'), h('dd', { class: 'num' }, `${o.coupons}장`)), h('div', {}, h('dt', {}, '스탬프'), h('dd', { class: 'num' }, `${o.stamps}개`))),
      o.expiring.length ? h('div', { class: 'ov-exp' }, h('b', {}, '30일 안에 끝나는 경품 쿠폰'),
        h('ul', {}, ...o.expiring.map((e) => h('li', {}, `${e.title}${e.storeName ? ` · ${e.storeName}` : ''} · ${e.validUntil}까지`)))) : null,
      h('p', { class: 'muted' }, o.pointsExpire ? '포인트에는 사용 기한이 있어요.' : '지금 포인트에는 사라지는 기한이 없어요. 포인트는 현금으로 바꿀 수 없어요.'),
      h('a', { class: 'btn btn--line btn--block', href: '#/history' }, '적립 내역 보기')),
    sheet('iq-h', '적립이 안 됐나요?', h('span', { class: 'muted' }, '관리자가 확인해요'), about, memo,
      act('누락 문의 남기기', false, async () => { await api.raw('POST', '/v1/perks/inquiries', { about: about.value, memo: memo.value }); toast('문의를 남겼어요'); reload(); }),
      o.inquiries.length ? h('ul', { class: 'iq' }, ...o.inquiries.map((q) => h('li', {}, h('span', { class: q.status === 'DONE' ? 'tag' : 'tag tag--pending' }, q.status === 'DONE' ? '답변 완료' : '확인 중'),
        h('b', {}, q.about), q.answer ? h('p', { class: 'muted' }, q.answer) : null))) : null),
  ];
}

/** 시안의 리워드 첫 화면: 내 자산, 바로 체험하기(광고 영상), 할인권 교환소, 최근 내역 */
function rewardTop(got: Promise<Overview>): HTMLElement[] {
  const ads = h('div', { class: 'd-rows' }, h('p', { class: 'muted' }, '불러오는 중')), left = h('small', {}), logs = h('div', { class: 'd-rows' }, h('p', { class: 'muted' }, '불러오는 중')), many = h('small', {}), box = h('div', {}, h('a', { class: 'd-row', href: '#/exchange' }, h('span', {}, h('b', {}, '까까바 할인권으로 보내기'), h('small', {}, '출석·초대·광고로 받은 포인트만 바꿀 수 있어요')), h('i', { class: 'go', 'aria-hidden': 'true' }))), have = h('small', { class: 'num' }), pts = h('b', {}, '-'), cps = h('dd', { class: 'num' }, '-'), day = h('dd', { class: 'num' }, '-'), who = h('p', { class: 'pcard__who' }), note = h('p', { class: 'pcard-note' }, '1,000P가 1,000원 할인권 1장이에요.');
  const qr = h('button', { class: 'pcard__qr', type: 'button', 'aria-label': '내 QR 크게 보기', onclick: () => void import('./talk.ts').then((x) => x.openMyCode()).catch(() => toast('QR을 열지 못했어요. 다시 눌러 주세요.', 'err')) }, icQrCode());
  if (TALK) void Promise.all([import('../talk/session.ts'), import('../talk/new-chat.ts'), import('../ui/qr.ts')]).then(async ([s, n, q]) => {
    const c = s.client; if (!c) return; who.prepend(h('span', {}, raw(c.me?.name || '')));
    const mine = await n.myAddLink(c); if (mine) { who.append(h('span', {}, raw(`@${mine.id}`))); qr.replaceChildren(q.qrImg(mine.link, '', 112)); }
  }).catch(() => {});
  void got.then((o) => {
    pts.textContent = `${fmtNum(o.balance)}P`; set(cps, `${fmtNum(o.vouchers)}장`); if (o.appName) who.append(h('span', {}, `까까바 ${o.appName}`)); if (o.vouchersNow < o.vouchers) set(note, `1,000P가 1,000원 할인권 1장이에요. 지금 바꿀 수 있는 것은 ${fmtNum(o.vouchersNow)}장이고, 게임이나 선물로 받은 포인트는 빼고 세요.`); day.textContent = `${fmtNum(o.today.earned)}P`; set(have, `보유 ${fmtNum(o.balance)}P`);
  }).catch(() => {});
  void Promise.all([api.videoFeed(), api.summary()]).then(([list, s]) => {
    left.textContent = tr(`오늘 본 영상 ${s.video.todayVideos}/${s.video.dailyLimit}`); const rows = [...list].sort((a, b) => Number(!!b.ad) - Number(!!a.ad)).slice(0, 4);
    set(ads, ...(rows.length ? rows.map((v) => h('a', { class: 'd-row d-ad', href: `#/videos?v=${encodeURIComponent(v.id)}` }, icPlay(), h('span', {}, h('small', {}, v.ad ? h('b', {}, '광고') : null, raw(v.store)), h('b', {}, raw(v.title))), v.rewarded ? h('small', {}, '받았어요') : h('i', { class: 'd-plus num' }, `+${fmtNum(v.ad ? s.video.adPoints : s.video.points)}P`))) : [h('p', { class: 'muted' }, '지금 볼 수 있는 광고가 없어요.')]));
  }).catch(() => set(ads, h('p', { class: 'muted' }, '광고를 불러오지 못했어요.')));
  void api.ledger().then((l) => { many.textContent = tr(`${l.length}건`); set(logs, ...(l.length ? l.slice(0, 5).map((x) => h('div', { class: 'd-row' }, h('span', {}, h('b', {}, x.reason), h('small', { class: 'num' }, raw(new Date(x.at).toLocaleString(locale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })))), h('strong', { class: `num${x.amount > 0 ? ' is-plus' : ''}` }, `${x.amount > 0 ? '+' : ''}${fmtNum(x.amount)}P`))) : [h('p', { class: 'muted' }, '아직 적립 내역이 없어요.')])); }).catch(() => set(logs, h('p', { class: 'muted' }, '내역을 불러오지 못했어요.')));
  const head = (t: string, side: Node) => h('div', { class: 'd-h' }, h('h2', {}, t), side), stat = (k: string, dd: Node) => h('div', {}, h('dt', {}, k), dd);
  return [h('div', {}, h('section', { class: 'pcard', 'aria-label': '내 포인트 지갑' }, h('div', { class: 'pcard__top' }, h('div', {}, h('h2', {}, '까까바톡 포인트'), h('i', { class: 'pcard__chip', 'aria-hidden': 'true' })), qr),
      h('p', { class: 'pcard__pts num' }, pts), who, h('dl', {}, stat('할인권', cps), stat('오늘 적립', day))),
    h('div', { class: 'pcard-acts' }, h('a', { class: 'btn', href: '#/video-ads' }, '광고 보기'), h('a', { class: 'btn btn--ghost', href: '#/history' }, '내 리워드 보기')), note),
    head('바로 체험하기', left), h('div', { class: 'd-sheet' }, ads),
    h('section', { class: 'd-sheet d-rows', 'data-feature': 'exchange' }, head('포인트 › 할인권 교환소', have), box, h('a', { class: 'd-row', href: '#/wallet' }, h('span', {}, h('b', {}, '보유 할인권'), h('small', {}, '바꾼 할인권 모두 보기')), h('i', { class: 'go', 'aria-hidden': 'true' }))),
    h('div', { class: 'd-sheet' }, head('최근 적립·교환 내역', many), logs, h('a', { class: 'btn btn--ghost btn--block', href: '#/history' }, '적립 내역 보기')),
    h('nav', { class: 'd-kinds', 'aria-label': '리워드 메뉴' }, ...([['#/video-ads', '영상 광고'], ['#/missions', '미션'], ['#/play', '게임'], ['#/wallet', '지갑'], ['#/invite', '친구 초대'], ['#/lotto', '행운 번호'], ['#/fortune', '운세']] as const).map(([href, n]) => h('a', { href }, n)))];
}

/** 웰컴 게임을 나중에 하기로 한 회원에게만 보인다 */
function welcomeCard(): HTMLElement {
  const box = h('div', { hidden: true });
  void import('../ui/referral.ts').then((x) => x.welcomeGame()).then((p) => { if (!p) return; box.hidden = false; box.append(h('section', { class: 'sheet' }, h('h2', {}, '웰컴 게임'), h('p', {}, tr('게임 하나를 끝내면 {0}P를 드려요.').replace('{0}', fmtNum(p))),
    h('button', { class: 'btn btn--block', type: 'button', onclick: () => void import('../ui/welcome-game.ts').then((g) => g.openWelcomeGame(p, () => { box.hidden = true; })) }, '게임 시작하기'))); }).catch(() => {});
  return box;
}
export function perksPage(): Page {
  const el = h('div', { class: 'pc-2col' });
  /** 데일리 미션: 한 줄에 제목, 설명, 단추. 몇 포인트인지는 서버(관리자 설정)가 정해 받을 때 알려 준다 */
  const M: [string, string, string, string, string][] = [
    ['📅', '출석 체크', '7일 이어서 오면 더 받아요', '#/', '출석'], ['🎡', '원판 돌리기', '하루 한 번 무료로 돌려요', '#/roulette', '돌리기'], ['🎮', '미니 게임 한 판', '이기고 지는 것과 상관없이 끝까지 하면', '#/arcade', '하기'],
    ['🛍️', '쇼핑 게임', '흥정하고 경매에 참여해요', '#/game', '하기'], ['🐷', '목표 모으기', '돼지 저금통처럼 모아 두기', '#/goals', '열기'], ['🤝', '친구 추가', '새 친구를 더하거나 QR로 추가하면', '#/friends', '추가'],
    ['💌', '친구 초대', '초대한 친구가 가입하면', '#/invite', '초대'], ['📺', '영상 광고 보기', '까까바 공식 영상 보기', '#/video-ads', '보기'], ['📰', '카드 뉴스 끝까지 보기', '오늘의 소식', '#/cards', '보기'],
    ['🤖', 'AI 비서에게 묻기', '궁금한 것을 물어보세요', '#/ai', '묻기'], ['✅', '오늘의 미션 모두 보기', '활동별 진행 상황', '#/missions', '보기']];
  const ways = () => h('section', { class: 'sheet dm', 'aria-label': '데일리 미션' }, h('div', { class: 'd-h' }, h('h2', {}, '데일리 미션'), h('small', {}, '할수록 포인트가 쌓여요')),
    h('ul', { class: 'dm-list' }, ...M.filter(([, , , href]) => routeOn(href.split('?')[0]!)).map(([ic, t, d, href, go]) => h('li', {}, h('span', { class: 'dm-ic', 'aria-hidden': 'true' }, menuIcon(ic, 24)), h('span', { class: 'dm-t' }, h('b', {}, t), h('small', {}, d)), h('a', { class: 'btn btn--sm', href }, go)))));
  const load = () => {
    const opt = <T,>(on: boolean, path: string) => (on ? api.raw<T>('GET', path).catch(() => null) : Promise.resolve(null));
    const over = api.raw<Overview>('GET', '/v1/perks/overview'), dm = ways(), wel = welcomeCard(), t = TALK ? rewardTop(over) : [], top = TALK ? [t[0]!, wel, adVideoCard(), dm, ...t.slice(1)] : []; el.replaceChildren(...top, loading(3));
    Promise.all([opt<{ poll: Poll | null }>(featureOn('poll'), '/v1/perks/poll'), api.raw<PuzzleView>('GET', '/v1/perks/puzzle'), api.raw<StepsView>('GET', '/v1/perks/steps'), over])
      .then(([pl, z, st, ov]) => {
        const [balance, inquiry] = overviewCard(ov, load);
        el.replaceChildren(...[...(TALK ? top : [balance, dm]), todayLeft(ov), pollCard(pl?.poll ?? null, load), puzzleCard(z, load), stepsCard(st, load), featureOn('codes') ? codeCard() : null, inquiry,
          h('p', { class: 'notice' }, '모든 보상은 무료 참여 포인트예요. 포인트는 현금으로 바꿀 수 없어요.')].filter((x): x is HTMLElement => !!x));
      })
      .catch(() => el.replaceChildren(...top, retryView(load)));
  };
  load();
  return { el, title: '포인트 더 받기', ...(TALK && { tools: [pointPill] }) };
}
