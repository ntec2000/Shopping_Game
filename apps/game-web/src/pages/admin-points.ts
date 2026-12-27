/** 관리자 '포인트 설정'(쇼핑 서버). 보기는 관리자, 바꾸기는 총관리자만이고 서버가 다시 확인하고 기록을 남긴다 */
import { h, locale, raw, toast, tr } from '../ui/dom.ts';
import { api } from '../api/index.ts';
import { actBtn } from '../talk/session.ts';
import { insignia, RANKS } from '../ui/rank.ts';
import '../ui/promotion.css';

type Key = 'talk.msgPoints' | 'video.adPoints' | 'video.points' | 'video.dailyLimit' | 'daily.caps.video' | 'ctxAd.viewPoints' | 'daily.caps.activity' | 'daily.total' | 'daily.caps.ctxad' | 'welcome.points' | 'invite.points' | 'invite.max' | 'referral.points' | 'referral.slots' | 'referral.secondDays' | 'referral.minDays' | 'referral.perDay' | 'todayGames.min' | 'todayGames.max' | 'todayGames.count' | 'kkbcoupon.rate' | 'kkbcoupon.dayPoints' | 'kkbcoupon.monthPoints' | 'kkbcoupon.allDayPoints';
interface View { values: Record<Key, number | null>; keys: Record<Key, { min: number; max: number; none: boolean; step?: number }>; log?: { by: string; at: number; diff: { key: Key; from: number | null; to: number | null }[] }[] }
const ROWS: [Key, string, string][] = [
  ['talk.msgPoints', '메시지 보내기 포인트', '메시지 한 번에. 활동 하루 한도 안에서 쌓여요'],
  ['video.adPoints', '영상 광고 포인트', '올린 영상을 끝까지 보거나 링크 광고 문구를 10초 봤을 때, 한 사람에 한 번씩'],
  ['video.points', '일반 영상 포인트', '광고가 아닌 영상 한 편을 끝까지 봤을 때'],
  ['video.dailyLimit', '하루에 포인트를 받는 영상 수', '한 사람이 하루에 포인트를 받을 수 있는 영상 편수'],
  ['daily.caps.video', '영상 포인트 하루 한도', '영상으로 하루에 받는 최대 포인트'],
  ['ctxAd.viewPoints', '대화 속 광고 포인트', '대화 속 광고를 10초 보고 받는 포인트'],
  ['daily.caps.activity', '활동 포인트 하루 한도', '톡·좋아요·댓글·게임 등 활동으로 하루에 받는 최대 포인트. 10,000P 단위로 골라요'],
  ['daily.total', '하루 전체 한도', '모든 포인트를 합친 하루 최대(환영·초대·출석은 따로)'],
  ['daily.caps.ctxad', '대화 속 광고 하루 한도', '광고를 보고 받는 포인트. 활동 한도와 따로 세요'],
  ['welcome.points', '가입 환영 포인트', '가입한 사람에게 한 번(스위치를 켜야 줘요)'],
  ['invite.points', '친구 초대 포인트', '초대 링크로 가입하면 두 사람에게 각각'],
  ['invite.max', '초대 포인트 받는 인원', '한 사람이 초대로 받을 수 있는 최대 인원'],
  ['referral.points', '추천인 연결 포인트', '둘째 추천인을 넣을 때 두 사람에게 각각(추천인 1:2 스위치를 켜야 줘요)'],
  ['referral.slots', '추천인 자리 수', '0~2. 1이면 가입 때 초대만, 2면 가입 뒤 한 명 더'],
  ['referral.secondDays', '둘째 추천인 넣는 기간(일)', '가입하고 며칠 안에만. 0은 제한 없음'],
  ['referral.minDays', '추천인 넣기 전 기다릴 날(일)', '가입하고 며칠이 지나야 넣을 수 있게. 0은 바로'],
  ['referral.perDay', '추천인 한 명의 하루 인원', '한 사람이 하루에 추천인으로 붙을 수 있는 인원'],
  ['todayGames.min', '게임 포인트 최소', '날마다 게임마다 최소~최대 사이에서 새로 정해요'],
  ['todayGames.max', '게임 포인트 최대', '오늘의 게임은 최대 값을 받아요'],
  ['todayGames.count', '오늘의 게임 수', '날마다 최대 포인트를 받는 게임 수'],
  ['kkbcoupon.rate', '1,000원 할인권 한 장의 포인트', '까까바 할인권으로 바꿀 때. 처음 값 1,000P'],
  ['kkbcoupon.dayPoints', '할인권 교환 하루 한도(한 사람)', '한 사람이 하루에 할인권으로 바꿀 수 있는 포인트. 10,000P 단위로 골라요'],
  ['kkbcoupon.monthPoints', '할인권 교환 한 달 한도(한 사람)', '한 사람이 한 달에 바꿀 수 있는 포인트. 0은 한 달 한도 없음'],
  ['kkbcoupon.allDayPoints', '할인권 교환 하루 전체 한도', '모든 회원을 합친 하루 교환 포인트. 0은 전체 한도 없음'],
];

export type AskTicket = () => Promise<string>;
/** 새 서버는 2단계 인증 표를 요구하고 옛 서버는 표를 모른다. 먼저 그대로 보내고, 표를 달라고 할 때만 받아서 다시 보낸다 */
export async function savePolicy(values: Record<string, number | null>, ticket: AskTicket, send = (b: object) => api.raw('POST', '/v1/mall/review/points-policy', b)) {
  try { await send({ values }); } catch (e) { if ((e as { code?: string }).code !== 'TICKET_REQUIRED') throw e; await send({ values, ticket: await ticket() }); }
}
const rankKey = (k: string) => { const m = /^rank\.(at|bonus|extra)\.(\d+)$/.exec(k); return m ? `${tr(RANKS[Number(m[2])]?.[0] ?? k)} ${tr(m[1] === 'at' ? '진급 기준' : m[1] === 'bonus' ? '축하 포인트' : '하루 보너스')}` : k === 'rank.extraDay' ? tr('계급 보너스 하루 최대') : null; };
/** 계급별 진급 기준과 축하 포인트 표. '모든 설정' 화면에 둔다 */
export function rankSheet(owner: boolean, ticket: AskTicket): HTMLElement {
  const box = h('section', { class: 'sheet', hidden: true });
  const load = () => void api.raw<View>('GET', '/v1/mall/review/points-policy').then((v) => {
    const keys = v.keys as Record<string, { min: number; max: number }>, vals = v.values as Record<string, number | null>, cells: { k: string; num: HTMLInputElement }[] = [];
    if (!keys['rank.at.1']) return; const more = !!keys['rank.extra.1'];
    const cell = (k: string) => { const num = h('input', { class: 'inp num', type: 'number', inputmode: 'numeric', min: keys[k]!.min, max: keys[k]!.max, step: 1, value: String(vals[k] ?? 0), disabled: !owner, 'aria-label': rankKey(k)! }) as HTMLInputElement; cells.push({ k, num }); return h('td', {}, num); };
    box.replaceChildren(h('h2', {}, '계급 진급 기준'), h('p', { class: 'muted' }, '활동으로 모은 포인트가 진급 기준에 닿으면 올라가고, 축하 포인트는 계급마다 한 번 줘요. 진급 기준은 아래로 갈수록 커야 해요.'),
      h('p', { class: 'muted' }, '칸마다 직접 고칠 수 있어요. 진급 축하 포인트는 계급에 세지 않아요.'),
      h('table', { class: more ? 'ap-rank ap-rank--4' : 'ap-rank' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '계급'), h('th', { scope: 'col' }, '진급 기준'), h('th', { scope: 'col' }, '축하 포인트'), more ? h('th', { scope: 'col' }, '하루 보너스(%)') : null)), h('tbody', {}, ...RANKS.map(([n], i) => i ? h('tr', {}, h('th', { scope: 'row' }, insignia(i, true), h('span', {}, n)), cell(`rank.at.${i}`), cell(`rank.bonus.${i}`), more ? cell(`rank.extra.${i}`) : null) : null))),
      ...(more ? [h('p', { class: 'muted' }, '하루 보너스는 활동으로 모은 포인트에 그 비율만큼 더 주는 것이에요. 계급에 세지 않고 할인권으로 바꿀 수 없어요. 처음에는 꺼져 있어요. 쓰려면 아래 기능 목록의 계급별 하루 보너스를 켜 주세요.'), h('div', { class: 'field' }, h('b', {}, '계급 보너스 하루 최대'), h('small', { class: 'muted' }, '한 사람이 하루에 보너스로 더 받는 최대 포인트'), h('table', { class: 'ap-rank' }, h('tbody', {}, h('tr', {}, cell('rank.extraDay')))))] : []),
      ...(owner ? [h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => { for (const x of cells) { const [, kind, i] = x.k.split('.'); if (kind === 'at' || kind === 'bonus') x.num.value = String(RANKS[Number(i)]![kind === 'at' ? 1 : 2]); } toast(tr('기본값을 채웠어요. 저장을 눌러야 적용돼요.')); } }, '진급 기준과 축하 포인트를 기본값으로 채우기'),
        actBtn('계급 표 저장', 'btn--block', async () => {
          const values: Record<string, number> = {};
          for (const x of cells) { const n = Number(x.num.value); if (!x.num.value.trim() || !Number.isInteger(n)) throw new Error(tr('{0}에 숫자를 적어 주세요.').replace('{0}', rankKey(x.k)!)); values[x.k] = n; }
          await savePolicy(values, ticket); toast(tr('저장했어요. 바꾼 기록이 남아요.')); load();
        })] : []));
    box.hidden = false;
  }, () => {});
  load(); return box;
}
const say = (v: number | null) => v === null ? tr('한도 없음') : v.toLocaleString('ko-KR');
/** 누가 언제 무엇을 얼마로 바꿨는지. 서버가 남긴 기록이고 지울 수 없다 */
const history = (log: NonNullable<View['log']>) => h('details', { class: 'ap-log' }, h('summary', {}, '바꾼 기록'), log.length ? h('ul', {}, ...log.map((x) => h('li', {}, h('b', {}, raw(x.by)), ' ', h('small', { class: 'muted num' }, raw(new Date(x.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }))),
  ...x.diff.map((d) => h('div', { class: 'num' }, rankKey(d.key) ?? tr(ROWS.find(([k]) => k === d.key)?.[1] ?? d.key), ': ', raw(`${say(d.from)} → ${say(d.to)}`)))))) : h('p', { class: 'muted' }, '아직 바꾼 기록이 없어요.'));

export function pointsSheet(owner: boolean, ticket: AskTicket): HTMLElement {
  const box = h('section', { class: 'sheet' }, h('h2', {}, '포인트 설정'), h('p', { class: 'muted' }, '불러오는 중'));
  const load = () => void api.raw<View>('GET', '/v1/mall/review/points-policy').then((v) => {
    const inputs = ROWS.filter(([k]) => v.keys[k]).map(([k, name, help]) => {
      const spec = v.keys[k], cur = v.values[k];
      const step = spec.step ?? 0, num = step // 1만 단위 한도는 고르기만(사용자 12-23: 10,000P~100,000P)
        ? h('select', { class: 'inp', disabled: !owner, 'aria-label': name }, ...Array.from({ length: Math.floor((spec.max - spec.min) / step) + 1 }, (_, i) => spec.min + i * step).map((n) => h('option', { value: String(n), selected: n === cur }, `${n.toLocaleString('ko-KR')}P`))) as HTMLSelectElement
        : h('input', { class: 'inp num', type: 'number', inputmode: 'numeric', min: spec.min, max: spec.max, step: 1, value: cur === null ? '' : String(cur), disabled: !owner || cur === null, 'aria-label': name }) as HTMLInputElement;
      const none = spec.none ? h('input', { type: 'checkbox', checked: cur === null, disabled: !owner }) as HTMLInputElement : null;
      none?.addEventListener('change', () => { num.disabled = none.checked; });
      return { k, name, num, none, row: h('div', { class: 'field' }, h('b', {}, name), h('small', { class: 'muted' }, help), h('div', { class: 'inv-two' }, num, none ? h('label', {}, none, ' 한도 없음') : null)) };
    });
    const save = owner ? actBtn('저장', 'btn--block', async () => {
      const values: Record<string, number | null> = {};
      for (const x of inputs) {
        if (x.none?.checked) { values[x.k] = null; continue; }
        const n = Number(x.num.value);
        if (!x.num.value.trim() || !Number.isInteger(n)) throw new Error(tr('{0}에 숫자를 적어 주세요.').replace('{0}', tr(x.name)));
        values[x.k] = n;
      }
      await savePolicy(values, ticket); toast(tr('저장했어요. 바꾼 기록이 남아요.')); load();
    }) : h('p', { class: 'muted' }, '포인트 설정은 총관리자만 바꿀 수 있어요.');
    box.replaceChildren(h('h2', {}, '포인트 설정'), ...inputs.map((x) => x.row), save, ...(v.log ? [history(v.log)] : []));
  }, () => { box.replaceChildren(h('h2', {}, '포인트 설정'), h('p', { class: 'muted' }, '쇼핑 서버에 아직 포인트 설정이 없어요. 서버를 올린 뒤에 보여요.')); });
  load(); return box;
}
