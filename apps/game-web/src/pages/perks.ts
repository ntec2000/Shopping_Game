// v11 적립 편의 화면 (#/perks): 오늘의 질문·조각 모으기·게임 단계 보상·보너스 코드·내 포인트 한눈에·누락 문의
import { api } from '../api/index.ts';
import { fmtNum, h, toast, tr, withBusy, raw } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import { play } from '../ui/sfx.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { CAT_LINK, GAMES, remaining, type Overview, type Poll, type PuzzleView, type StepsView } from '../perks/rules.ts';
import { exTag, loading, retryView, showError } from './common.ts';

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
        h('a', { href: GAMES[g.game]?.[1] ?? '#/play' }, h('b', {}, g.name), g.plays === 0 ? h('span', { class: 'tag tag--mint' }, '첫 판 +10P') : null),
        h('span', { class: 'pk-steps__dots', 'aria-label': `${g.plays}판` }, ...g.steps.map((s) => h('i', { class: s.claimed ? 'is-done' : s.reached ? 'is-ready' : undefined, title: `${s.at}판 ${s.points}P` }))),
        next ? act(ready ? `+${next.points}P` : `${next.at}판`, !ready, async () => { got(await api.raw<Pts>('POST', `/v1/perks/steps/${g.game}/${next.at}`), `${g.name} 보너스`); reload(); }, 'btn btn--sm')
          : h('span', { class: 'muted' }, '완료'));
    })),
    h('p', { class: 'muted' }, '누적 1·5·20판을 마치면 10·30·100P. 하루 게임 보상 3회 한도는 그대로예요.'));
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
      h('p', { class: 'muted' }, o.pointsExpire ? '포인트에는 사용 기한이 있어요.' : '지금 포인트에는 사라지는 기한이 없어요. 포인트는 현금으로 바꿀 수 없고 까까바 할인권으로만 써요.'),
      h('a', { class: 'btn btn--line btn--block', href: '#/history' }, '적립 내역 보기')),
    sheet('iq-h', '적립이 안 됐나요?', h('span', { class: 'muted' }, '관리자가 확인해요'), about, memo,
      act('누락 문의 남기기', false, async () => { await api.raw('POST', '/v1/perks/inquiries', { about: about.value, memo: memo.value }); toast('문의를 남겼어요'); reload(); }),
      o.inquiries.length ? h('ul', { class: 'iq' }, ...o.inquiries.map((q) => h('li', {}, h('span', { class: q.status === 'DONE' ? 'tag' : 'tag tag--pending' }, q.status === 'DONE' ? '답변 완료' : '확인 중'),
        h('b', {}, q.about), q.answer ? h('p', { class: 'muted' }, q.answer) : null))) : null),
  ];
}

export function perksPage(): Page {
  const el = h('div', { class: 'pc-2col' });
  const ways = () => sheet('earn-ways', '포인트 모으기', null,
    h('p', { class: 'muted' }, '원하는 활동을 골라 시작하세요.'),
    h('nav', { class: 'earn-ways', 'aria-label': '포인트 모으는 방법' },
      h('a', { href: '#/' }, h('b', {}, '출석'), h('small', {}, '오늘의 출석 확인')),
      h('a', { href: '#/missions' }, h('b', {}, '오늘의 미션'), h('small', {}, '활동과 진행 상황')),
      h('a', { href: '#/play?tab=point' }, h('b', {}, '포인트 게임'), h('small', {}, '게임하고 참여')),
      h('a', { href: '#/videos' }, h('b', {}, '영상 보기'), h('small', {}, '시청 보상 확인')),
      h('a', { href: '#/invite' }, h('b', {}, '친구 초대'), h('small', {}, '초대 조건 확인')),
      h('a', { href: '#/stamps' }, h('b', {}, '매장 스탬프'), h('small', {}, '단골 매장 혜택'))));
  const load = () => {
    el.replaceChildren(loading(3));
    const opt = <T,>(on: boolean, path: string) => (on ? api.raw<T>('GET', path).catch(() => null) : Promise.resolve(null));
    Promise.all([opt<{ poll: Poll | null }>(featureOn('poll'), '/v1/perks/poll'), api.raw<PuzzleView>('GET', '/v1/perks/puzzle'), api.raw<StepsView>('GET', '/v1/perks/steps'), api.raw<Overview>('GET', '/v1/perks/overview')])
      .then(([pl, z, st, ov]) => {
        const [balance, inquiry] = overviewCard(ov, load);
        el.replaceChildren(...[balance, ways(), todayLeft(ov), pollCard(pl?.poll ?? null, load), puzzleCard(z, load), stepsCard(st, load), featureOn('codes') ? codeCard() : null, inquiry,
          h('p', { class: 'notice' }, '모든 보상은 무료 참여 포인트예요. 뽑기·확률형 보상은 없고, 포인트는 현금으로 바꿀 수 없어요.')].filter((x): x is HTMLElement => !!x));
      })
      .catch(() => el.replaceChildren(retryView(load)));
  };
  load();
  return { el, title: '포인트 더 받기' };
}
