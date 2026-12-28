import { emoji3d } from '../ui/emoji3d.ts';
import { missionTop, walletTop } from './tops-talk.ts';
import { memCard, openQr, pointFlow, skinPicker } from '../ui/mem-card.ts';
import { shownNum } from '../ui/shown.ts';
import { blank } from '../ui/blank.ts';
import { avatar, myNick, nickCard } from '../ui/nick.ts';
import { today } from '../ui/today.ts';
import { effort, type Period } from '../perks/rules.ts';
import { myPrizesSheet } from './market.ts';
import type { Favorites } from '../market/types.ts';
import { api, type Coupon, type InviteView, type MissionsView, type RewardSummary, type ShopStampCard, type StampsView } from '../api/index.ts';
import { raw, fmtNum, h, toast, locale, tr } from '../ui/dom.ts';
import { copyBtn } from '../ui/alive.ts';
import { featureOn, routeOn } from '../ui/features.ts';
import type { Act } from '../talk/earn-data.ts';
import { play } from '../ui/sfx.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { kstDay } from '../config.ts';
import { doneCount, loadHealth } from '../health/health.ts';
import { claimBtn, loading, retryView } from './common.ts';
import { loadStores } from './play.ts';
import { TALK } from '../talk/flag.ts';
import { icChat, icFlag, icFriends, icGame, icGift, icList, icPlay, icSlip } from '../ui/icons.ts';

/** 공통: 불러오기 → 그리기, 실패하면 다시 시도 */
function page(title: string, draw: (el: HTMLElement, reload: () => void) => Promise<void>): Page {
  const el = h('div', {});
  const load = () => { el.replaceChildren(loading(2)); draw(el, load).catch(() => el.replaceChildren(retryView(load))); };
  load();
  return { el, title };
}
const sheet = (id: string, title: string, side: Node | string | null, ...body: (Node | null)[]) =>
  h('section', { class: 'sheet', 'aria-labelledby': id }, h('div', { class: 'sheet__head' }, h('h2', { id }, title), side), ...body);

/** 오늘의 미션 3개 → 모두 하면 보너스 */
export function missionCard(m: MissionsView, reload: () => void, sum: RewardSummary | null) {
  // 꺼진 기능의 미션이 뽑히면 링크가 숨겨져 빈칸으로 보인다: 이름은 남기고 쉬는 중이라고 알린다
  const all = m.missions.length, n = m.missions.filter((x) => x.done).length, off = m.missions.some((x) => !x.done && !routeOn(x.href));
  return sheet('ms-h', '오늘의 미션', h('span', { class: 'muted num' }, `${n}/${all}`),
    h('ol', { class: 'ms-list' }, ...m.missions.map((x) => h('li', { class: x.done ? 'is-done' : undefined },
      h('span', { class: 'ms-check', 'aria-hidden': 'true' }, x.done ? '✓' : ''), routeOn(x.href) ? h('a', { href: x.href }, x.name) : h('span', {}, x.name),
      !x.done && routeOn(x.href) && effort(x.id, sum) ? h('span', { class: 'effort num' }, effort(x.id, sum)) : null, h('small', {}, x.done ? '완료' : routeOn(x.href) ? '하러 가기' : '업데이트 중')))),
    claimBtn(m.claimed ? '오늘 보너스 받음' : off ? '오늘은 준비 중인 미션이 있어 보너스를 쉬어요' : n < all ? `${all}개 모두 하면 +${m.bonus}P` : `보너스 ${m.bonus}P 받기`, m.claimed || !all || n < all, async () => {
      const r = await api.missionsClaim(); play('coin'); toast(`미션 보너스 ${fmtNum(r.credited)}P`); void refreshPoints(r.balance); reload();
    }));
}
/** 오늘의 높은 포인트: 서버가 정한 것만. 다음 날 0시에 바뀐다 */
async function todayHot() {
  const t = await today(); if (!t) return '';
  const hot = t.rows.filter((r) => r.hot), items = hot.length ? await (await import('../ui/today-list.ts')).todayItems() : [], rows = hot.flatMap((r) => { const it = items.find((x) => x.id === r.id); return it && routeOn(it.href) ? [[it, r] as const] : []; });
  if (!rows.length) return '';
  const left = h('span', { class: 'muted num' }), tick = () => { const m = Math.max(0, Math.ceil((t.resetAt - Date.now()) / 60_000)); left.textContent = `바뀔 때까지 ${Math.floor(m / 60)}시간 ${m % 60}분`; };
  tick(); const timer = setInterval(() => { if (!left.isConnected) clearInterval(timer); else tick(); }, 30_000);
  return sheet('today-h', '오늘의 높은 포인트', left, h('div', { class: 'k-hot' }, h('ol', {}, ...rows.map(([it, r]) => h('li', {}, h('a', { href: it.href }, h('span', {}, it.name), h('span', { class: 'num' }, `${fmtNum(r.points)}P`))))),
    h('p', { class: 'muted' }, '끝까지 한 번 하면 받아요. 이기고 지는 것과는 상관없어요.')));
}
export const missionsPage = () => page('오늘의 미션', async (el, reload) => {
  const acts = featureOn('activity') ? await api.raw<{ rows: { id: string; points: number; done: boolean }[] }>('GET', '/v1/activity').catch(() => null) : null, names = acts && (await import('../talk/earn-data.ts')).ACTS, more = acts && featureOn('actevents') ? await api.raw<{ rows: { id: string; points: number; hot: boolean }[] }>('GET', '/v1/activity/events').catch(() => null) : null, each = (await import('../talk/earn-data.ts')).EVENTS;
  const sum = await api.summary().catch(() => null);
  el.replaceChildren(TALK ? await missionTop(!!sum?.attendance.todayClaimed) : '', await todayHot(), missionCard(await api.missions(), reload, sum), acts && names ? sheet('act-h', '활동 포인트', h('span', { class: 'muted num' }, `${acts.rows.filter((x) => x.done).length}/${acts.rows.length}`),
    h('ol', { class: 'ms-list' }, ...acts.rows.filter((x) => Object.hasOwn(names, x.id) && routeOn(names[x.id as Act][1])).map((x) => h('li', { class: x.done ? 'is-done' : undefined }, h('span', { class: 'ms-check', 'aria-hidden': 'true' }, x.done ? '✓' : ''), h('a', { href: names[x.id as Act][1] }, names[x.id as Act][0]), h('small', {}, x.done ? '완료' : `${fmtNum(x.points)}P`)))), h('p', { class: 'notice' }, '활동마다 하루에 한 번 받아요. 무엇을 썼는지는 쇼핑 서버로 보내지 않아요.')) : '', more ? sheet('evt-h', '할 때마다 받는 포인트', '', h('ul', { class: 'ms-each' }, ...more.rows.filter((x) => Object.hasOwn(each, x.id) && x.points > 0).sort((a, b) => b.points - a.points).map((x) => h('li', {}, h('span', {}, each[x.id as keyof typeof each]), x.hot ? h('em', {}, '오늘 두 배') : null, h('b', { class: 'num' }, `${fmtNum(x.points)}P`)))), h('p', { class: 'notice' }, '활동마다 하루에 받을 수 있는 횟수가 있어요. 보내거나 쓴 내용은 쇼핑 서버로 가지 않아요.')) : '', h('p', { class: 'notice' }, '미션은 매일 자정(한국 시간)에 바뀌어요. 각 활동의 포인트는 따로 받고, 3개를 모두 하면 보너스를 더 받아요.'));
});

/** 랭킹 TOP10: 일간·주간·월간 (모은 포인트, 이름은 가림) */
const PERIOD: Record<Period, string> = { day: '오늘', week: '이번 주', month: '이번 달' };
let rankPeriod: Period = 'week';
export const rankingPage = () => page('랭킹', async (el, reload) => {
  const r = await api.ranking(rankPeriod);
  const medal = ['🥇', '🥈', '🥉'];
  const tabs = h('div', { class: 'seg', role: 'tablist', 'aria-label': '랭킹 기간' }, ...(Object.keys(PERIOD) as Period[]).map((p) => {
    const b = h('button', { type: 'button', role: 'tab', class: 'seg__b', 'aria-selected': String(p === rankPeriod) }, PERIOD[p]);
    b.addEventListener('click', () => { rankPeriod = p; reload(); });
    return b;
  }));
  const who = (x: { name: string; me: boolean }) => x.me ? `${myNick() ?? '나'} (나)` : x.name;
  const podium = r.top.length >= 3 ? h('div', { class: 'rk-pod', role: 'img', 'aria-label': `1위 ${who(r.top[0]!)}, 2위 ${who(r.top[1]!)}, 3위 ${who(r.top[2]!)}` },
    ...[1, 0, 2].map((i) => { const x = r.top[i]!; return h('div', { class: `rk-pod__c rk-pod__c--${i + 1}${x.me ? ' is-me' : ''}` }, avatar(x.me ? myNick() ?? '나' : x.name, i ? 44 : 58), h('b', {}, who(x)), h('small', { class: 'num' }, `${fmtNum(x.points)}P`), h('span', { class: 'rk-pod__bar' }, String(i + 1))); })) : null;
  el.replaceChildren(tabs, ...[podium, myNick() ? null : nickCard(() => reload())].filter((x): x is HTMLElement => !!x),
    sheet('rk-h', `${PERIOD[rankPeriod]} TOP 10`, h('span', { class: 'muted num' }, `${r.since ?? r.week}부터`),
      r.top.length ? h('ol', { class: 'rk-list' }, ...r.top.map((x) => h('li', { class: x.me ? 'is-me' : undefined },
        h('span', { class: 'rk-n num' }, medal[x.rank - 1] ?? String(x.rank)), h('span', { class: 'rk-who' }, avatar(x.me ? myNick() ?? '나' : x.name, 28), who(x)), h('b', { class: 'num' }, `${fmtNum(x.points)}P`))))
        : h('p', { class: 'muted' }, `아직 ${PERIOD[rankPeriod]} 기록이 없어요. 첫 번째 주인공이 되어 보세요!`),
      h('p', { class: 'rk-me' }, r.me.rank ? `내 순위 ${fmtNum(r.me.rank)}위 · ${fmtNum(r.me.points)}P` : `${PERIOD[rankPeriod]} 포인트를 모으면 순위가 나와요`),
      r.me.rank && r.me.rank <= 10 ? h('p', { class: 'tag' }, '🏅 TOP10 배지 후보') : null),
    h('p', { class: 'notice' }, featureOn('rankBonus') ? `닉네임이 없으면 아이디를 가려서 보여 줘요. 지난주 1~3위에게 포인트 보너스(${shownNum('rules.rank1', 1000)}·${shownNum('rules.rank2', 500)}·${shownNum('rules.rank3', 300)}P)를 드려요. 현금·상품은 없어요.` : '랭킹은 재미로 보는 기록이에요. 닉네임으로 보이고(없으면 아이디를 가림), 순위에 따른 상금은 없어요.'));
});

/** 친구 초대: 내 코드 공유, 친구 코드 넣기 (까까바 회원 연결 후) */
export const invitePage = () => page('친구 초대', async (el, reload) => {
  const v: InviteView = await api.invite();
  const copy = copyBtn(TALK ? '초대 코드 복사하기' : '코드 복사', () => v.code, 'btn--ghost', '초대 코드를 복사했어요', '길게 눌러 복사해 주세요');
  const share = h('button', { type: 'button', class: 'btn' }, TALK ? '초대 코드 알려 주기' : '공유하기');
  share.hidden = !('share' in navigator);
  share.addEventListener('click', async () => { const s = await import('../talk/session.ts').catch(() => null), c = s?.client; const url = c ? await (await import('../talk/invite.ts')).onceLink(c) : `${location.origin}${location.pathname}?kkb_ref=${v.code}`; void navigator.share?.({ text: v.open === false ? '까까바톡에서 같이 놀아요!' : `까까바톡에서 같이 놀아요! 이 링크로 가입하면 둘 다 ${fmtNum(v.points)}P를 받아요.`, url }).catch(() => {}); });
  const input = h('input', { class: 'input', inputmode: 'text', maxlength: '8', autocomplete: 'off', placeholder: '친구 코드 8자리', 'aria-label': '친구 초대 코드' }) as HTMLInputElement;
  const go = claimBtn(v.redeemed ? '이미 코드를 넣었어요' : '코드 넣고 받기', v.redeemed, async () => {
    const r = await api.inviteRedeem(input.value); play('coin'); toast(`초대 보상 ${fmtNum(r.credited)}P`); void refreshPoints(r.balance); reload();
  });
  el.replaceChildren(
    sheet('iv-h', '내 초대 코드', h('span', { class: 'muted num' }, `${v.invited}/${v.max}명`),
      h('p', { class: 'iv-code num', 'aria-label': `초대 코드 ${v.code.split('').join(' ')}` }, v.code),
      ...((say, act) => TALK ? [say, act] : [act, say])(v.open === false ? null : h('p', { class: 'muted' }, `친구가 내 코드를 넣으면 나와 친구 모두 ${fmtNum(v.points)}P를 받아요.`), h('div', { class: 'cta-row' }, ...(TALK ? [share, copy] : [copy, share])))),
    v.open === false ? h('p', { class: 'muted' }, '초대 포인트는 업데이트 중이에요. 링크를 보내 친구를 초대할 수는 있어요.') : sheet('iv-r', '친구 코드 넣기', null, input, go,
      h('p', { class: 'muted' }, '가입하고 30일 안에 한 번만 넣을 수 있어요. 나보다 먼저 가입한 친구의 코드만 쓸 수 있어요.')),
    featureOn('referral2') ? referralBox(reload) : '',
    featureOn('referral2') && featureOn('referralcash') ? cashBox() : '');
});

/** 친구 쇼핑 보상(스위치 referralcash): 기록만 보인다. 돈을 주는 길은 없다 */
function cashBox(): HTMLElement {
  const box = h('div', {});
  void api.raw<{ hold: number; due: number; pcts: Record<string, number>; months: { month: string; amount: number }[]; thisMonth?: string }>('GET', '/v1/referral/cash').then((r) => {
    box.replaceChildren(sheet('rc-h', '친구 쇼핑 보상 (기록만)', null,
      h('p', { class: 'muted' }, tr('내가 추천한 친구가 쇼핑몰에서 사면 결제액(배송비 뺌)의 {0}%(첫째 자리)·{1}%(둘째 자리)를 적어 둬요. 환불되면 그만큼 빠져요. 아직 돈으로 받는 기능은 없어요.').replace('{0}', String(r.pcts[1] ?? 0)).replace('{1}', String(r.pcts[2] ?? 0))),
      h('p', { class: 'muted' }, tr('이번 달 기록은 다음 달에 보여요.')),
      h('p', {}, tr('확정 {0}원 · 확인 중 {1}원').replace('{0}', fmtNum(r.due)).replace('{1}', fmtNum(r.hold))),
      r.months.length ? h('ul', { class: 'ml-lines' }, ...r.months.map((m) => h('li', {}, h('span', {}, m.month), h('b', { class: 'num' }, `${fmtNum(m.amount)}원`)))) : h('p', { class: 'muted' }, '아직 기록이 없어요.')));
  }, () => box.remove());
  return box;
}

/** 추천인 1:2 (스위치 referral2): 내 추천인 두 자리. 코드를 넣으면 별명을 먼저 보여 주고 확인을 받은 뒤 붙인다 */
function referralBox(reload: () => void): HTMLElement {
  const box = h('div', {});
  void api.raw<{ slots: number; points: number; mine: { slot: number; name: string; since: number; released: boolean }[] }>('GET', '/v1/referral').then((r) => {
    const live = r.mine.filter((x) => !x.released), full = r.mine.length >= r.slots;
    const input = h('input', { class: 'input', inputmode: 'text', maxlength: '8', autocomplete: 'off', placeholder: '추천 코드 8자리', 'aria-label': '추천인 코드' }) as HTMLInputElement;
    const go = claimBtn(full ? '추천인 자리가 다 찼어요' : '추천인 넣기', full, async () => {
      const { name } = await api.raw<{ name: string }>('POST', '/v1/referral/link', { code: input.value });
      const { confirmAction } = await import('./club.ts');
      await confirmAction(tr('{0}님을 추천인으로 할까요? 한 번 넣으면 바꿀 수 없어요.').replace('{0}', name) + (featureOn('referralcash') ? ' ' + tr('내가 산 금액에 따른 보상 합계가 추천인에게 보여요.') : ''), async () => {
        const x = await api.raw<{ credited: number }>('POST', '/v1/referral/link', { code: input.value, confirm: true });
        play('coin'); toast(tr('추천인 보상 {0}P').replace('{0}', fmtNum(x.credited))); void refreshPoints(); reload();
      });
    });
    box.replaceChildren(sheet('iv-ref', '내 추천인', h('span', { class: 'muted num' }, `${live.length}/${r.slots}명`),
      live.length ? h('ul', { class: 'ms-each' }, ...live.map((x) => h('li', {}, h('span', {}, raw(x.name)), h('small', { class: 'muted' }, x.slot === 1 ? '가입할 때' : '가입한 뒤')))) : null,
      h('div', { class: 'iv-put' }, full ? null : input, go),
      h('p', { class: 'muted' }, tr('추천인은 두 명까지예요. 나보다 먼저 가입한 친구만 넣을 수 있고, 넣을 때마다 나와 친구 모두 {0}P를 받아요.').replace('{0}', fmtNum(r.points)))));
  }, () => {});
  return box;
}

/** 매장 단골 스탬프: 하루 1개, 10개 모으면 포인트 */
const stampRow = (n: number, goal: number) => h('div', { class: 'stp__row', role: 'img', 'aria-label': `스탬프 ${n}/${goal}개` }, ...Array.from({ length: goal }, (_, i) => h('span', { class: `stp__dot${i < n ? ' is-on' : ''}`, 'aria-hidden': 'true' }, i < n ? '★' : '')));
/** 쇼핑몰 가게 도장판 하나. 다 찬 판은 포인트 받기 단추가 나온다 */
export function shopCard(s: ShopStampCard, v: StampsView, reload: () => void) {
  return h('li', { class: 'stp-card' }, h('div', { class: 'stp-card__h' }, h('a', { href: `#/mall?shop=${encodeURIComponent(s.shopId)}` }, raw(s.name)), h('span', { class: 'num' }, `${s.ready ? v.goal : s.stamps}/${v.goal}`)),
    stampRow(s.ready ? v.goal : s.stamps, v.goal), s.rewards ? h('p', { class: 'muted num' }, `완성 ${s.rewards}번`) : null,
    s.ready ? claimBtn(`도장판 완성! ${fmtNum(v.points)}P 받기`, false, async () => {
      const r = await api.raw<{ credited: number; balance: number }>('POST', `/v1/stamps/shop/${encodeURIComponent(s.shopId)}`); play('coin'); toast(`가게 도장 +${fmtNum(r.credited)}P`); void refreshPoints(r.balance); reload();
    }) : null);
}
export function stampBox(storeId: string, v: StampsView, reload: () => void) {
  const mine = v.stores.find((x) => x.storeId === storeId) ?? { stamps: 0, rewards: 0 };
  return h('div', { class: 'stp', 'data-feature': 'stamps' },
    stampRow(mine.stamps, v.goal),
    h('p', { class: 'muted num' }, `${mine.stamps}/${v.goal}개 · 다 모으면 ${fmtNum(v.points)}P${mine.rewards ? ` · 완성 ${mine.rewards}번` : ''}`),
    v.qr && !v.stampedToday ? h('p', {}, '매장 계산대의 도장 QR을 휴대폰 카메라로 찍으면 하루 1개 받아요.')
      : claimBtn(v.stampedToday ? '오늘 스탬프는 찍었어요' : '오늘 스탬프 찍기', v.stampedToday, () => stampNow(storeId, undefined, reload)));
}
async function stampNow(storeId: string, code: string | undefined, then: () => void) {
  const r = await api.stamp(storeId, code); play('coin'); toast(r.credited ? `스탬프 완성! ${fmtNum(r.credited)}P` : '스탬프를 찍었어요'); void refreshPoints(r.balance); then();
}
/** 매장 계산대 QR로 열린 화면. 서명은 서버가 확인한다 */
export const stampQrPage = (code: string) => page('매장 도장', async (el) => {
  const id = /^([\w-]{1,16}):\d{1,12}:[A-Za-z0-9_-]{43}$/.exec(code)?.[1], store = (await loadStores()).stores.find((s) => s.id === id);
  if (!store) { el.replaceChildren(h('p', { class: 'notice' }, 'QR이 맞지 않아요. 매장 계산대의 QR을 다시 찍어 주세요.')); return; }
  el.replaceChildren(sheet('sq-h', store.name, null, h('p', {}, '방문 도장을 하루 1개 받을 수 있어요.'),
    claimBtn('도장 받기', false, () => stampNow(store.id, code, () => { location.hash = '#/stamps'; }))));
});
/** 멤버십 카드: 카드 한 장, 바로 쓰는 단추 둘, 단골 도장, 적립과 사용, 카드 모양 고르기 */
export const stampsPage = () => page('멤버십 카드', async (el, reload) => {
  const [v, cat] = await Promise.all([api.stamps(), loadStores()]);
  const name = (id: string) => cat.stores.find((s) => s.id === id)?.name ?? id;
  el.replaceChildren(
    memCard([], false), h('div', { class: 'mc-acts' }, h('a', { class: 'btn', href: '#/perks' }, '포인트 더 받기'), h('a', { class: 'btn btn--ghost', href: '#/exchange' }, '할인권 바꾸기')),
    v.shops ? sheet('sp-m', '쇼핑몰 가게 도장', v.shops.length ? h('span', { class: 'muted num' }, `가게 ${v.shops.length}곳`) : null,
      v.shops.length ? h('ul', { class: 'stp-cards' }, ...v.shops.map((s) => shopCard(s, v, reload))) : h('p', { class: 'muted' }, '아직 도장이 없어요. 쇼핑몰에서 주문하고 상품을 받으면 저절로 찍혀요.'),
      h('p', { class: 'muted' }, `가게마다 하루 1개, 1,000원부터 세요. ${v.goal}개를 모으면 누구나 ${fmtNum(v.points)}P를 받아요. 취소하거나 반품하면 도장도 빠져요.`),
      v.shops.length ? null : h('a', { class: 'btn btn--ghost btn--block', href: '#/mall' }, '쇼핑몰 둘러보기')) : '',
    sheet('sp-h', '내 단골 매장', h('span', { class: 'muted' }, v.stampedToday ? '오늘 찍음' : '오늘 1개 가능'),
      v.stores.length ? h('ul', { class: 'stp-list' }, ...v.stores.map((s) => h('li', {}, h('a', { href: `#/store/${s.storeId}` }, name(s.storeId)), h('span', { class: 'num' }, `${s.stamps}/${v.goal}`), stampRow(s.stamps, v.goal))))
        : h('p', { class: 'muted' }, v.qr ? '매장 계산대의 도장 QR을 찍으면 하루 1개 받아요.' : '매장 화면에서 하루 1번 스탬프를 찍을 수 있어요.')),
    sheet('sp-a', '스탬프 찍을 매장 고르기', null, h('div', { class: 'strip' }, ...cat.stores.slice(0, 20).map((s) => h('a', { class: 'chip', href: `#/store/${s.id}` }, s.name)))),
    pointFlow(), sheet('mc-h', '카드 모양', h('span', { class: 'muted' }, '이 기기에 저장돼요'), skinPicker()),
    h('p', { class: 'notice' }, `동네 매장 스탬프예요. 하루에 한 매장 1개, ${v.goal}개를 모으면 ${fmtNum(v.points)}P를 받아요.`));
});

/** 톡 앱의 내 지갑: 큰 잔액 카드 한 장, 그 아래 바로 가기. 충전과 송금은 없다 */
async function myWallet(coupons: number) {
  await import('../donate.css'); const none = () => null;
  const [gifts, emo, give] = await Promise.all([featureOn('talkgift') ? api.raw<{ rows: { sent: boolean; status: string }[] }>('GET', '/v1/talk-gifts').catch(none) : null,
    import('../talk/emoticon.ts').then((x) => x.loadShop()).catch(none), featureOn('donate') ? api.raw<{ total: number }>('GET', '/v1/donations').catch(none) : null]);
  const tile = (href: string, name: string, ic: () => SVGElement, value = '') => routeOn(href) ? h('a', { href }, h('i', { 'aria-hidden': 'true' }, ic()), h('span', {}, name), value ? h('b', { class: 'num' }, value) : null) : null;
  const waiting = gifts ? gifts.rows.filter((g) => !g.sent && g.status === 'waiting').length : 0;
  return h('div', {}, memCard([['바꾼 할인권', `${fmtNum(coupons)}장`]]), h('a', { class: 'btn btn--ghost btn--block', href: '#/history' }, '내역 모두 보기'),
  h('nav', { class: 'mw', 'aria-label': '포인트 모으기' }, h('h2', {}, '포인트 모으기'), tile('#/perks', '더 받기', icPlay), tile('#/missions', '오늘의 미션', icList), tile('#/play', '게임', icGame), tile('#/points', '포인트 안내', icFlag)),
  h('nav', { class: 'mw', 'aria-label': '포인트 쓰기' }, h('h2', {}, '포인트 쓰기'), tile('#/exchange', '할인권 바꾸기', icSlip), gifts ? tile('#/gifts', '선물함', icGift, waiting ? `${fmtNum(waiting)}개` : '') : null,
    emo ? tile('#/emoticons', '이모티콘', icChat, `${fmtNum(emo.owned.length)}세트`) : null, give ? tile('#/donate', '기부와 응원', icFriends, give.total ? `${fmtNum(give.total)}P` : '') : null));
}

/** 쿠폰 지갑: 바꾼 할인권 모두 보기·코드 복사 */
export const walletPage = () => page('쿠폰 지갑', async (el) => {
  const list: Coupon[] = await api.coupons();
  const total = list.reduce((a, c) => a + c.faceValueWon, 0);
  el.replaceChildren(...(TALK ? [walletTop(list, () => void openQr()), await myWallet(list.length)] : []),
    sheet('wl-h', '내 할인권', h('span', { class: 'muted num' }, `${list.length}장 · ${fmtNum(total)}원`),
      list.length ? h('ul', { class: 'wl-list' }, ...list.map((c) => {
        const b = copyBtn('복사', () => c.code, 'btn--sm', '코드를 복사했어요', '길게 눌러 복사해 주세요'); b.setAttribute('aria-label', tr(`${c.title} 코드 복사`));
        return h('li', { class: 'wl-item' },
          h('div', {}, h('b', {}, c.title), h('p', { class: 'num muted' }, c.code), h('small', { class: 'muted' }, new Date(c.at).toLocaleDateString(locale()))),
          h('div', { class: 'wl-side' }, h('span', { class: c.status === 'ISSUED' ? 'tag' : 'tag tag--pending' }, c.status === 'ISSUED' ? '앱으로 보냄' : '연결 대기'), b));
      })) : h('p', { class: 'muted' }, '아직 바꾼 할인권이 없어요.'),
      h('a', { class: 'btn btn--block', href: '#/exchange' }, TALK ? '까까바 앱으로 보내기' : '포인트 쓰기')),
    myPrizesSheet(),
    h('p', { class: 'notice' }, '"연결 대기" 할인권은 까까바 앱과 연결하면 앱으로 보내져요. 현금으로 바꿀 수 없어요.'));
});

/** 알림함: 오늘 할 일을 모아 보여 줌 (기기 안에서 계산, 서버 저장 없음) */
export const inboxPage = () => page('알림함', async (el) => {
  const day = kstDay(Date.now());
  const opt = <T,>(on: boolean, p: () => Promise<T>) => (on ? p().catch(() => null) : Promise.resolve(null));
  // 쇼핑 서버가 안 되어도 톡 알림은 보이게: 할 일만 비운다
  const [sum, ms, farm, raffle, st] = await Promise.all([api.summary().catch(() => null), opt(featureOn('missions'), () => api.missions()), opt(featureOn('fun'), () => api.farm()),
    opt(featureOn('fun'), () => api.raffle()), opt(featureOn('stamps'), () => api.stamps())]);
  const hs = loadHealth(), hd = hs.days[day];
  const items: [string, string, string][] = [];
  if (sum && featureOn('attendance') && !sum.attendance.todayClaimed) items.push(['📅', '오늘 출석 체크를 아직 안 했어요', '#/']);
  if (ms && !ms.claimed) items.push(['🎯', `오늘의 미션 ${ms.missions.filter((m) => m.done).length}/3 · 다 하면 +${ms.bonus}P`, '#/missions']);
  if (farm && (farm.lastDay !== day || farm.activityReady > 0)) items.push(['🌱', farm.lastDay !== day ? '텃밭 물방울을 받을 수 있어요' : `활동 물방울 ${farm.activityReady}개가 기다려요`, '#/farm']);
  if (raffle && !raffle.claimedToday) items.push(['🎟️', '매일 포인트를 받을 수 있어요', '#/raffle']);
  if (st && !st.stampedToday) items.push(['⭐', '오늘 단골 스탬프를 찍을 수 있어요', '#/stamps']);
  if (featureOn('health') && (!hd || doneCount(hd, hs.goals) < 3)) items.push(['💧', '건강 체크 3개를 하면 보상을 받아요', '#/health']);
  if (featureOn('live')) items.push(['⏰', '실시간 경매는 15분마다 열려요', '#/live']);
  if (sum && featureOn('favorites')) for (const a of (await api.raw<Favorites>('GET', '/v1/favorites').catch(() => null))?.alerts.slice(0, 5) ?? []) items.push(['🔔', a.text, `#/store/${encodeURIComponent(a.ref)}`]);
  if (featureOn('stats')) { const w = await api.raw<{ on: boolean; report: unknown }>('GET', '/v1/stats/weekly').catch(() => null); if (w?.on && w.report) items.unshift(['📊', '지난주 가게 성적표가 나왔어요', '#/insight?k=week']); }
  if (featureOn('shopmall') && (featureOn('regulars') || featureOn('membership'))) { // 단골·생일·회원 할인권: 조건은 서버가 확인해 넣어 준다
    const o = await api.raw<{ new: { title: string; shopId: string; shopName: string }[] }>('POST', '/v1/mall/offers', {}).catch(() => null);
    for (const x of o?.new.slice(0, 10) ?? []) items.unshift(['🎟️', tr('{0}에서 할인권이 왔어요: {1}').replace('{0}', x.shopName).replace('{1}', x.title), `#/mall?shop=${encodeURIComponent(x.shopId)}`]);
  }
  if (featureOn('membership')) { const p = await api.raw<{ status: string; until: number | null }>('GET', '/v1/membership/perks').catch(() => null), left = p?.until ? Math.ceil((p.until - Date.now()) / 864e5) : 99; if (p?.status === 'active' && left <= 7) items.unshift(['💳', tr('월정액이 {0}일 뒤에 끝나요').replace('{0}', String(left)), '#/membership']); }
  const todo = sheet('ib-h', '오늘 할 일', h('span', { class: 'muted num' }, `${items.length}개`),
      h('ul', { class: 'ib-list' }, ...items.map(([i, t, href]) => h('li', {}, h('a', { href }, h('span', { 'aria-hidden': 'true' }, i), h('span', {}, t), h('i', { class: 'go', 'aria-hidden': 'true' }))))));
  const c = TALK ? (await import('../talk/session.ts').catch(() => null))?.client : null;
  if (!c) { el.replaceChildren(todo); return; }
  // 알림 센터: 알림(댓글·1촌 신청·방명록·문의·메시지) | 대화(안 읽은 대화) | 오늘 할 일. 모두 이 기기에서 만든다
  const [{ alertsView, ago }, { adTop }, { roomHref, avatar }, { isChat }] = await Promise.all([import('../talk/alerts.ts'), import('../ui/ads.ts'), import('../talk/session.ts'), import('../talk/matrix.ts')]);
  const body = h('div', {}); let tab = 'al';
  const chats = () => { const me = c.session.userId, list = [...c.rooms.values()].filter((r) => !r.invite && isChat(r) && r.unread > 0).sort((a, b) => (b.msgs.at(-1)?.ts ?? 0) - (a.msgs.at(-1)?.ts ?? 0));
    return list.length ? h('ul', { class: 'al-list' }, ...list.map((r) => { const last = r.msgs.at(-1), who = last && last.sender !== me ? r.members[last.sender]?.name ?? '' : ''; return h('li', { class: 'al-row is-new' }, h('a', { href: roomHref(r.id) }, h('span', { class: 'al-face', 'aria-hidden': 'true' }, avatar(r.title || who, undefined, last?.sender)), h('span', { class: 'al-main' }, h('span', { class: 'al-top' }, h('span', { class: 'al-kind' }, tr('{0}개').replace('{0}', String(r.unread))), h('b', {}, r.title || who), h('small', {}, last ? ago(last.ts) : '')), h('span', { class: 'al-text' }, who ? tr('{0}님의 새 메시지').replace('{0}', () => who) : '')))); })) : blank(icChat, '읽지 않은 대화가 없어요.', '새 메시지가 오면 여기에 보여요.'); };
  const show = () => { body.replaceChildren(tab === 'al' ? alertsView(c, (n) => { const a = adTop(n); a.classList.add('al-adbox'); return a; }, (name, id) => avatar(name, undefined, id)) : tab === 'chat' ? chats() : todo); for (const b of tabs.children) (b as HTMLElement).dataset.t === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); };
  const tabs = h('nav', { class: 'tabpills al-tabs', 'aria-label': '알림함' }, ...([['al', '알림'], ['chat', '대화'], ['todo', '오늘 할 일']] as const).map(([v, t]) => h('button', { type: 'button', 'data-t': v, onclick: () => { tab = v; show(); } }, t)));
  el.replaceChildren(items.length ? h('ul', { class: 'ib-list ib-top' }, ...items.slice(0, 3).map(([i, t, href]) => h('li', {}, h('a', { href }, emoji3d(i, 24), h('span', {}, t), h('i', { class: 'go', 'aria-hidden': 'true' }))))) : '', tabs, body); show();
});
