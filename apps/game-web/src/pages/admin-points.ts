/** 관리자 '포인트 설정'(쇼핑 서버). 보기는 관리자, 바꾸기는 총관리자만이고 서버가 다시 확인하고 기록을 남긴다 */
import { h, toast, tr } from '../ui/dom.ts';
import { api } from '../api/index.ts';
import { actBtn } from '../talk/session.ts';

type Key = 'daily.caps.activity' | 'daily.total' | 'daily.caps.ctxad' | 'welcome.points' | 'invite.points' | 'invite.max' | 'referral.points' | 'referral.slots' | 'referral.secondDays' | 'referral.minDays' | 'referral.perDay' | 'todayGames.min' | 'todayGames.max' | 'todayGames.count';
interface View { values: Record<Key, number | null>; keys: Record<Key, { min: number; max: number; none: boolean }> }
const ROWS: [Key, string, string][] = [
  ['daily.caps.activity', '활동 포인트 하루 한도', '톡·좋아요·댓글·게임 등 활동으로 하루에 받는 최대 포인트'],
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
];

export function pointsSheet(owner: boolean): HTMLElement {
  const box = h('section', { class: 'sheet' }, h('h2', {}, '포인트 설정'), h('p', { class: 'muted' }, '불러오는 중'));
  void api.raw<View>('GET', '/v1/mall/review/points-policy').then((v) => {
    const inputs = ROWS.filter(([k]) => v.keys[k]).map(([k, name, help]) => {
      const spec = v.keys[k], cur = v.values[k];
      const num = h('input', { class: 'inp num', type: 'number', inputmode: 'numeric', min: spec.min, max: spec.max, step: 1, value: cur === null ? '' : String(cur), disabled: !owner || cur === null, 'aria-label': name }) as HTMLInputElement;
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
      await api.raw('POST', '/v1/mall/review/points-policy', { values }); toast(tr('저장했어요. 바꾼 기록이 남아요.'));
    }) : h('p', { class: 'muted' }, '포인트 설정은 총관리자만 바꿀 수 있어요.');
    box.replaceChildren(h('h2', {}, '포인트 설정'), ...inputs.map((x) => x.row), save);
  }, () => { box.replaceChildren(h('h2', {}, '포인트 설정'), h('p', { class: 'muted' }, '쇼핑 서버에 아직 포인트 설정이 없어요. 서버를 올린 뒤에 보여요.')); });
  return box;
}
