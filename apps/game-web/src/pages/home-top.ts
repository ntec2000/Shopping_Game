/**
 * 홈 첫 화면 위쪽 (v13): 날씨·경매 시계 칩 → 로또 행운 번호(추첨기) → 오늘의 운세·지난 당첨번호 → 오늘의 즐길거리 그림 타일.
 */
import { api } from '../api/index.ts';
import { h } from '../ui/dom.ts';
import { art, type ArtKey } from '../ui/art.ts';
import { liveChips } from '../ui/livebar.ts';
import { ballTone, pickLine } from '../lotto/lotto.ts';
import { createDrum } from '../lotto/drum.ts';

export const xball = (n: number, size = '') => h('span', { class: `xb xb--${ballTone(n)}${size ? ` xb--${size}` : ''}` }, n);

/** 하루 동안 같은 번호 (기기·날짜로 정한 씨앗) */
function seeded(seed: string) {
  let x = [...seed].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return (n: number) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x % n; };
}
function deviceId() { try { let v = localStorage.getItem('kkb-dev'); if (!v) { v = crypto.randomUUID(); localStorage.setItem('kkb-dev', v); } return v; } catch { return 'x'; } }
const kstDate = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
export const todayLucky = () => pickLine([], [], seeded(`${kstDate()}:${deviceId()}`));

/** 지난 회차 번호로 다음 회차 번호를 짐작 (동행복권: 토요일 추첨) */
function heroCard(): { el: HTMLElement; dispose: () => void } {
  const nums = todayLucky();
  const cv = h('canvas', { 'aria-hidden': 'true' });
  const kicker = h('span', { class: 'x-hero__k' }, 'LOTTO LUCKY NUMBER');
  const el = h('a', { class: 'x-hero', href: '#/lotto', 'aria-label': `로또 행운 번호. 오늘의 번호 ${nums.join(', ')}. 추첨기 돌리러 가기` },
    kicker,
    h('p', { class: 'x-hero__t' }, '로또', h('em', {}, '행운 번호')),
    h('div', { class: 'x-hero__balls' }, ...nums.map((n) => xball(n))),
    h('p', { class: 'x-hero__note' }, '지난 당첨 통계로 만든 재미 번호예요 · 당첨을 보장하지 않아요'),
    h('span', { class: 'x-hero__cta' }, '추첨기 돌리기 ▶'), cv);
  const drum = createDrum(cv, { mini: true });
  void api.lottoDraws().then((d) => { const last = d.draws.reduce((m, r) => Math.max(m, r[0]), 0); if (last && !d.sample) kicker.textContent = `LOTTO LUCKY NUMBER · ${last + 1}회`; }).catch(() => {});
  return { el, dispose: () => drum.dispose() };
}

/** 운세 카드: 사주 계산(음력 달력 포함)은 무거워서 나중에 불러온다 */
function fortuneCard(): HTMLElement {
  const [, m, d] = kstDate().split('-').map(Number);
  const box = h('a', { class: 'x-card', href: '#/fortune' }, h('span', { class: 'x-card__ic' }, art('fortune', 36)), h('p', { class: 'x-card__k' }, `오늘의 운세 · ${m}월 ${d}일`), h('p', { class: 'x-card__t' }, '오늘의 기운'), h('p', { class: 'x-card__s' }, '띠·별자리·타로 보기 →'));
  void Promise.all([import('../fortune/calc.ts'), import('../fortune/profile.ts')]).then(([{ personal, todayCommon }, { readProfile }]) => {
    const now = new Date(), b = readProfile(), c = todayCommon(now);
    if (!b) { box.replaceChildren(h('span', { class: 'x-card__ic' }, art('fortune', 36)), h('p', { class: 'x-card__k' }, `오늘의 운세 · ${m}월 ${d}일`), h('p', { class: 'x-card__t' }, `${c.pillar}일`),
      h('p', { class: 'x-card__s' }, `${c.el}의 기운이 도는 날`, h('br', {}), '생일 넣고 내 운세 보기 →')); return; }
    const p = personal(b, now), money = p.areas[0]!;
    box.replaceChildren(h('span', { class: 'x-card__ic' }, art('sun', 36)), h('p', { class: 'x-card__k' }, `오늘의 운세 · ${m}월 ${d}일`), h('p', { class: 'x-card__t' }, `${p.zodiac.animal}띠 운세`),
      h('div', { class: 'x-meter', role: 'img', 'aria-label': `재물운 5점 중 ${money.v}점` }, ...[1, 2, 3, 4, 5].map((i) => h('i', { class: i <= money.v ? 'on' : '' }))),
      h('p', { class: 'x-card__s' }, p.relation.title, h('br', {}), `행운의 숫자 ${p.lucky.number} · 타로 보기 →`));
  }).catch(() => {});
  return box;
}

function lastDrawCard(): HTMLElement {
  const t = h('p', { class: 'x-card__t' }, '불러오는 중'), row = h('div', { class: 'x-row' }), k = h('p', { class: 'x-card__k' }, '지난 당첨번호');
  void api.lottoDraws().then((d) => {
    const r = [...d.draws].sort((a, b) => b[0] - a[0])[0];
    if (!r) { t.textContent = '자료 준비 중'; return; }
    k.textContent = `지난 당첨번호 · ${r[0]}회${d.sample ? ' (예시)' : ''}`; t.textContent = r[1] ? r[1] : '최근 회차';
    row.replaceChildren(...(r.slice(2, 8) as number[]).map((n) => xball(n, 'sm')), h('span', { class: 'lx-plus', 'aria-hidden': 'true' }, '+'), xball(r[8], 'sm'));
  }).catch(() => { t.textContent = '잠시 후 다시'; });
  return h('a', { class: 'x-card', href: '#/lotto?tab=history' }, k, t, row, h('p', { class: 'x-card__s' }, '회차별 번호 · 통계 보기 →'));
}

/** 오늘의 즐길거리: 그림 타일 10개, 5칸 2줄 (첫 칸은 라임, 마지막은 전체 메뉴 — 쿠팡·네이버 바로가기 격자 방식) */
export const ENJOY: [string, ArtKey, string, string][] = [
  ['#/lotto', 'lotto', '로또', '행운 번호'], ['#/fortune', 'fortune', '운세', '오늘·타로'], ['#/play', 'game', '게임', '30종'], ['#/live', 'auction', '경매', '실시간'],
  ['#/trivia', 'quiz', '퀴즈', '그림 퀴즈'], ['#/play?tab=casino', 'casino', '카지노', '재미로만'], ['#/play?tab=board', 'board', '보드', '오목·바둑'], ['#/prize', 'gift', '경품 응모', '매장 룰렛'],
  ['#/haggle', 'shop', '흥정', '가격 깎기'], ['#/menu', 'all', '전체', '메뉴 전체'],
];
function tiles(): HTMLElement {
  return h('nav', { class: 'x-tiles', 'aria-label': '오늘의 즐길거리' },
    ...ENJOY.map(([href, ic, name, sub]) => h('a', { class: 'x-tile', href }, h('span', { class: 'x-tile__ic' }, art(ic, 34)), name, h('small', {}, sub))));
}

const HOT: [string, ArtKey, string, string, string][] = [['blocks', 'game', '블록 낙하', '고급', 'adv'], ['slot', 'casino', '잭팟 슬롯', '재미로만', 'casino'], ['gomoku', 'board', '오목', '컴퓨터와 대결', 'board'],
  ['sudoku', 'quiz', '스도쿠', '고급', 'adv'], ['roulette', 'casino', '룰렛', '재미로만', 'casino'], ['matgo', 'cards', '맞고', '보드·카드', 'board']];
export function homeTop(): { el: HTMLElement; dispose: () => void } {
  const hero = heroCard();
  const el = h('div', { class: 'x-top' },
    liveChips(), hero.el,
    h('div', { class: 'x-duo' }, fortuneCard(), lastDrawCard()),
    h('h2', { class: 'x-h' }, '오늘의 즐길거리', h('a', { href: '#/play' }, '전체 보기 ›')),
    tiles(),
    h('h2', { class: 'x-h' }, '인기 게임', h('a', { href: '#/play' }, '30종 ›')),
    h('div', { class: 'x-games' }, ...HOT.map(([id, ic, name, sub, cat]) => h('a', { class: `gx-tile gx-tile--${cat}`, href: `#/g/${id}` }, h('span', { class: 'gx-tile__art' }, art(ic, 40)), h('b', {}, name), h('small', {}, sub)))));
  return { el, dispose: hero.dispose };
}
