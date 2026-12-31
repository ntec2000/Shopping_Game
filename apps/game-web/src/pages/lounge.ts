/**
 * 게임 라운지 (#/play): 고급 10 · 3D 5 · 해외 인기 6 · 카지노식 10(재미로만) · 보드 10 + 기존 포인트 게임.
 * 한 판 화면은 #/g/<id>.
 */
import { playTop } from './tops-talk.ts';
import { blank, clearBtn } from '../ui/blank.ts';
import { icSearch } from '../ui/icons.ts';
import { featureOn } from '../ui/features.ts';
import { h } from '../ui/dom.ts';
import { art, type ArtKey } from '../ui/art.ts';
import { finale, play, press, warm } from '../ui/sfx-game.ts';
import { drive, type Style } from '../ui/sfx-beat.ts';
import { setSfx, sfxOn } from '../ui/sfx.ts';
import type { Page } from '../ui/shell.ts';
import { ADV } from '../games/adv.ts';
import { ARCADE } from '../games/arc.ts';
import { CASINO } from '../games/casino.ts';
import { HIDDEN_GAMES } from '../games/hidden.ts';
import { BOARD } from '../games/board.ts';
import { STRATEGY } from '../games/strategy.ts';
import { G3D } from '../games/g3d.ts';
import { WORLD } from '../games/world.ts';
import { MINI } from '../games/mini.ts';
import { OPEN, OPEN_TAGS } from '../games/open.ts';
import { best, saveBest, type Cat, type GameDef } from '../games/kit.ts';
import { addRecent, recentIds } from '../games/recent.ts';
import { gameSession } from '../games/session.ts';

import { emoji3d } from '../ui/emoji3d.ts';
import { findItem } from '../menu/catalog.ts';
import { TALK } from '../talk/flag.ts';
import { hotFirst, todayBadge } from '../ui/today.ts';
/** 게임 그림: 전체 메뉴에 적힌 이모지의 3D 그림, 없으면 예전 선 그림 */
const gameArt = (g: GameDef, size: number) => { if (g.thumb) return h('img', { class: 'og-thumb', src: g.thumb, alt: '', width: 160, height: 160, loading: 'lazy', decoding: 'async' }); const em = findItem(`#/g/${g.id}`)?.em; return em ? emoji3d(em, size) : art(g.art as ArtKey, size); };
export const ALL: GameDef[] = [...G3D, ...OPEN, ...MINI, ...ARCADE, ...ADV, ...WORLD, ...CASINO, ...STRATEGY, ...BOARD].filter((g) => !HIDDEN_GAMES.has(g.id)); // 빼 둔 게임은 games/hidden.ts
/** 끝까지 한 판에 활동 포인트를 주는 게임인가 */
export const pays = (g: GameDef) => g.cat !== 'casino' && !g.fun && (g.cat !== 'mini' || featureOn('pointmini'));
const CATS: [Cat | 'all' | 'point', string, string][] = [['all', '전체', `${ALL.length}종`], ['open', '공개 게임', '그래픽 좋은'], ['mini', '미니게임', '포인트'], ['3d', '3D', '고화질'], ['adv', '고급', '오래 즐기는'], ['world', '해외 인기', '세계가 즐기는'], ['strat', '전략 보드', '깊게 생각하는'], ['board', '보드·카드', '컴퓨터와 대결'], ['point', '포인트 게임', '적립']];
const CAT_NAME: Record<Cat, string> = { open: '그래픽 좋은 공개 게임', mini: '포인트 미니게임', '3d': '3D 게임', world: '해외 인기 게임', adv: '고급 게임', casino: '카지노 (재미로만)', board: '보드·카드', strat: '전략 보드' };
const RECENT_KEY = 'kkb-recent-games';
function recentGames(): GameDef[] {
  try {
    const ids = recentIds(localStorage.getItem(RECENT_KEY));
    return ids ? ids.slice(0, 5).map((id) => ALL.find((g) => g.id === id)).filter((g): g is GameDef => !!g) : [];
  } catch { return []; }
}
function rememberGame(id: string) {
  try { const ids = recentIds(localStorage.getItem(RECENT_KEY)); if (ids) localStorage.setItem(RECENT_KEY, JSON.stringify(addRecent(ids, id))); } catch { /* 저장을 사용할 수 없어도 게임은 실행한다 */ }
}

function card(g: GameDef) {
  const b = best(g.id);
  return h('a', { class: `gx-tile gx-tile--${g.cat}`, href: `#/g/${g.id}`, 'data-today': pays(g) ? `game:${g.id}` : undefined },
    h('span', { class: 'gx-tile__art' }, gameArt(g, 48)), pays(g) ? todayBadge(`game:${g.id}`) : null,
    h('b', {}, g.name), h('small', {}, g.desc),
    h('span', { class: 'gx-tile__meta num' }, g.cat === 'casino' ? '재미 칩' : g.fun ? '재미로만' : g.tag ? g.tag : b ? `최고 ${b}${g.unit}` : 'NEW'));
}

/** 톡 앱 더보기의 게임: 큰 그림 카드 하나, 미션 한 줄, 바로 하는 게임 다섯 개 */
function talkTop(recent: GameDef[]): HTMLElement[] {
  const hero = OPEN.find((g) => g.id === 'ogaurelia') ?? ADV[0]!, five = [...recent, ...[OPEN, G3D, WORLD, BOARD, ADV].flatMap((l) => l.slice(0, 2))].filter((g, i, l) => g !== hero && l.indexOf(g) === i).slice(0, 5);
  const name = (g: GameDef) => h('span', { class: 'k-game__t' }, h('b', {}, g.name), h('small', {}, g.desc)), go = () => h('span', { class: 'k-play' }, '플레이');
  return [
    h('a', { class: 'k-gamehero', href: `#/g/${hero.id}` }, h('span', { class: 'k-gamehero__art' }, gameArt(hero, 132)), h('span', { class: 'k-game' }, name(hero), go())),
    h('a', { class: 'k-line', href: '#/missions' }, '오늘의 미션', h('i', { class: 'go', 'aria-hidden': 'true' })),
    h('section', { class: 'k-card', 'aria-labelledby': 'k-five' }, h('h2', { class: 'k-h', id: 'k-five' }, '바로 하는 게임'),
      ...five.map((g) => h('a', { class: 'k-game', href: `#/g/${g.id}` }, h('span', { class: `gx-tile__art gx-tile--${g.cat}` }, gameArt(g, 34)), name(g), go())),
      h('button', { class: 'k-all', type: 'button', onclick: () => document.getElementById('game-categories')?.scrollIntoView() }, '전체 보기')),
  ];
}

/** 쇼핑게임 화면 맨 위: 최근에 한 게임부터 모든 게임을 옆으로 넘겨 보고, 이름으로 찾는다 */
export function gameShelf(): HTMLElement {
  const recent = recentGames(), list = [...recent, ...ALL.filter((g) => !recent.includes(g))], row = h('div', { class: 'x-games' }, ...list.map(card)); hotFirst(row);
  const q = h('input', { class: 'inp', type: 'search', 'aria-label': '게임 이름으로 찾기', placeholder: '게임 이름으로 찾기', autocomplete: 'off' });
  q.addEventListener('input', () => { const t = q.value.trim().toLowerCase(); [...row.children].forEach((el, i) => { (el as HTMLElement).hidden = !!t && !list[i]!.name.toLowerCase().includes(t); }); });
  return h('section', { class: 'sheet', 'aria-label': '모든 게임' }, h('div', { class: 'd-h' }, h('h2', {}, `모든 게임 ${ALL.length}종`), h('a', { href: '#/play' }, '종류별로 보기')), q, row);
}
export function loungePage(): Page {
  let tab = (new URLSearchParams(location.hash.split('?')[1] ?? '').get('tab') ?? 'all') as Cat | 'all' | 'point';
  if (!CATS.some(([k]) => k === tab)) tab = 'all';
  const body = h('div', {});
  let tag = '';
  let inner: Page | null = null, disposed = false, turn = 0;
  const search = h('input', { class: 'inp game-search', type: 'search', 'aria-label': '게임 검색', placeholder: '게임 이름이나 설명으로 검색', autocomplete: 'off' });
  search.addEventListener('input', () => paint());
  const tabs = h('div', { class: 'lx-tabs', role: 'group', 'aria-label': '게임 종류' }, ...CATS.map(([k, name]) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(k === tab) }, name);
    b.addEventListener('click', () => { tab = k; tabs.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-pressed', String(CATS[i]![0] === k))); history.replaceState(null, '', `#/play?tab=${k}`); play('tap'); paint(); });
    return b;
  }));
  const tagRow = () => h('div', { class: 'lx-tabs og-tags', role: 'group', 'aria-label': '공개 게임 갈래' }, ...['', ...OPEN_TAGS].map((t) => h('button', { type: 'button', 'aria-pressed': String(t === tag), onclick: () => { tag = t; play('tap'); paint(); } }, t || '전부')));
  function paint() {
    if (disposed) return;
    const my = ++turn;
    inner?.dispose?.(); inner = null;
    search.hidden = tab === 'point';
    if (tab === 'point') { body.replaceChildren(h('p', { class: 'muted' }, '불러오는 중…')); void import('./play.ts').then((m) => { if (disposed || my !== turn) return; inner = m.playHubPage(); body.replaceChildren(inner.el); }).catch(() => { if (!disposed && my === turn) body.replaceChildren(h('button', { type: 'button', class: 'btn', onclick: paint }, '불러오지 못했어요. 다시 시도')); }); return; }
    const q = search.value.trim().toLocaleLowerCase('ko');
    const cats = (tab === 'all' ? ['mini', 'open', '3d', 'adv', 'world', 'strat', 'board'] : [tab]) as Cat[];
    const sections = cats.map((ct) => {
      const games = ALL.filter((g) => g.cat === ct && (ct !== 'open' || tab !== 'open' || !tag || g.tag === tag) && (!q || `${g.name} ${g.desc}`.toLocaleLowerCase('ko').includes(q)));
      if (!games.length) return null;
      return h('section', { class: 'gx-sec' },
      h('h2', { class: 'x-h' }, CAT_NAME[ct], h('span', { class: 'muted' }, `${games.length}종`)),
      ct === 'casino' ? h('p', { class: 'lx-fine' }, '카지노 게임은 재미로만 해요. 놀이용 재미 칩만 쓰고 포인트·현금·상품을 걸거나 바꿀 수 없어요.') : null,
      ct === 'open' && tab === 'open' ? tagRow() : null,
      h('div', { class: 'gx-tiles' }, ...(tab === 'all' && !q && ct === 'open' ? games.slice(0, 8) : games).map(card)),
      tab === 'all' && !q && ct === 'open' && games.length > 8 ? h('a', { class: 'btn btn--line btn--block', href: '#/play?tab=open', role: 'button' }, `공개 게임 ${games.length}종 모두 보기`) : null);
    }).filter((section) => section !== null);
    body.replaceChildren(...(sections.length ? sections : [blank(icSearch, '검색 결과가 없어요. 다른 이름으로 찾아보세요.', '', clearBtn(() => { search.value = ''; tag = ''; paint(); search.focus(); }, '검색어 지우기'))]));
  }
  paint();
  const recent = recentGames();
  const el = TALK ? h('div', { class: 'gx-lounge' }, playTop([...ALL.filter((g) => pays(g) && g.cat === 'mini'), ...WORLD, ...G3D].slice(0, 12).map((g) => ({ href: `#/g/${g.id}`, em: findItem(`#/g/${g.id}`)?.em ?? '🎮', name: g.name, sub: g.desc }))), ...talkTop(recent), h('div', { id: 'game-categories' }), tabs, search, body) : h('div', { class: 'gx-lounge' },
    h('section', { class: 'x-hero gx-hero' }, h('h2', { class: 'x-hero__t' }, '게임 ', h('em', { style: 'display:inline' }, `${ALL.length}종`)),
      h('p', { class: 'x-hero__note' }, '그래픽 좋은 공개 게임, 3D 레이싱·볼링부터 2048·솔리테어·바둑·체스까지. 소리와 함께 마음껏.')),
    h('section', { class: 'game-discover', 'aria-labelledby': 'game-discover-title' },
      h('div', { class: 'game-discover__heading' }, h('div', {}, h('p', { class: 'game-discover__eyebrow' }, '가볍게 한 판'), h('h2', { id: 'game-discover-title' }, '오늘의 게임')), h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => document.getElementById('game-categories')?.scrollIntoView() }, '전체 보기 ↓')),
      h('a', { class: 'game-discover__feature', href: `#/g/${ADV[0]!.id}` },
        h('span', { class: 'game-discover__art' }, gameArt(ADV[0]!, 64)),
        h('span', { class: 'game-discover__copy' }, h('b', {}, ADV[0]!.name), h('small', {}, ADV[0]!.desc)),
        h('span', { class: 'game-discover__play' }, '게임 시작'))),
    recent.length ? h('section', { class: 'sheet', 'aria-labelledby': 'recent-games-title' }, h('div', { class: 'sheet__head' }, h('h2', { id: 'recent-games-title' }, '최근 즐긴 게임')), h('div', { class: 'gx-tiles' }, ...recent.map(card)), h('p', { class: 'muted' }, '이 기기에만 저장돼요.')) : null,
    h('div', { id: 'game-categories' }),
    tabs, search, body);
  return { el, title: '게임', dispose: () => { disposed = true; turn++; inner?.dispose?.(); } };
}

/** 게임마다 어울리는 장단. 따로 적지 않은 게임은 갈래의 장단을 쓴다 */
const CAT_BEAT: Partial<Record<GameDef['cat'], Style>> = { '3d': 'sport', adv: 'chase', mini: 'bounce', world: 'luck', casino: 'luck', board: 'think', strat: 'fight' };
const BEAT: Record<string, Style> = { race3d: 'race', maze3d: 'chase', runner: 'race', flyer: 'race', shooter: 'fight', gems: 'bounce', flood: 'bounce', sudoku: 'think', mines: 'think', nonogram: 'think', 2048: 'bounce', navy: 'fight', cardduel: 'fight', matgo: 'luck', koikoi: 'luck', bgmarket: 'luck', bgland: 'think', arcrane: 'fight', arcfish: 'sport', arccook: 'bounce', arcramen: 'bounce', arcquiz: 'bounce' };

export function gamePage(id: string): Page {
  const g = ALL.find((x) => x.id === id);
  if (!g && HIDDEN_GAMES.has(id)) { queueMicrotask(() => { location.replace('#/play'); }); return { title: '게임', el: h('section', { class: 'empty-state' }, h('p', {}, '이 게임은 이제 없어요. 다른 게임을 골라 주세요.')) }; }
  if (!g) return { title: '게임', el: h('section', { class: 'empty-state' }, h('p', { class: 'empty-state__title' }, '게임을 찾을 수 없어요'), h('p', {}, '목록에서 다른 게임을 골라 주세요.'), h('a', { class: 'btn', href: '#/play' }, '게임 목록 보기')) };
  rememberGame(g.id); warm();
  const el = h('div', { class: 'gx-play' });
  let stop = () => {};
  // 소리는 처음부터 켜져 있다. 예전에 꺼 둔 회원에게만 바로 켜는 단추를 보인다
  const quiet = sfxOn() ? null : h('button', { class: 'btn btn--line gx-quiet', type: 'button', onclick: () => { setSfx(true); warm(); quiet?.remove(); document.dispatchEvent(new Event('kkb-sfx')); } }, '소리가 꺼져 있어요. 눌러서 켜기');
  const start = () => {
    stop();
    const stage = h('div', { class: 'gx-stage' });
    el.replaceChildren(h('header', { class: 'gx-head' }, h('span', { class: `gx-tile__art gx-tile--${g.cat}` }, gameArt(g, 34)), h('div', {}, h('h2', { class: 'x-card__t' }, g.name), h('small', { class: 'muted' }, g.desc)),
      pays(g) ? todayBadge(`game:${g.id}`) : null, g.cat === 'casino' ? null : h('span', { class: 'gx-best num' }, best(g.id) ? `최고 ${best(g.id)}${g.unit}` : '')), ...(quiet && !sfxOn() ? [quiet] : []), stage,
      ...(g.credit ? [h('p', { class: 'lx-fine' }, `오픈 소스: ${g.credit}`)] : []));
    const session = gameSession(stage, (score, text, judged) => {
        const board = g.cat === 'board' || g.cat === 'strat';
        if (pays(g) && !judged) void import('../ui/earn.ts').then((e) => e.earn('game', undefined, g.id)).catch(() => {}); // 끝까지 한 판에만. 카지노 모양 게임과 화투는 적립하지 않는다
        const nb = !board && score > 0 && saveBest(g, score); finale(nb);
        const again = h('button', { class: 'btn btn--block btn--lg', type: 'button' }, '다시 하기'); again.addEventListener('click', start);
        const over = h('div', { class: 'gx-over', role: 'dialog', 'aria-label': '게임 결과' },
          h('p', { class: 'x-hero__k' }, 'GAME OVER'), h('p', { class: 'gx-over__score num' }, board ? text?.split('\n')[0] ?? '' : g.better === 'low' && !score ? '아쉬워요' : `${score}${g.unit}`),
          text?.includes('\n') ? h('p', {}, text.split('\n')[1]) : null, h('p', { class: 'muted' }, board ? `통산 ${score}승` : nb ? '새 최고 기록이에요!' : text ?? `최고 기록 ${best(g.id)}${g.unit}`),
          again, h('a', { class: 'btn btn--line btn--block', href: `#/play?tab=${g.cat}`, role: 'button' }, '다른 게임'));
        stage.append(over); again.focus();
      }, play);
    stop = session.dispose;
    if (g.cat !== 'open') session.ctx.onDispose(drive(stage, BEAT[g.id] ?? CAT_BEAT[g.cat])); // 공개 게임의 장단은 games/open.ts가 맡는다
    session.ctx.onDispose(press(stage));
    try { g.run(session.ctx); } catch (e) { stop(); throw e; }
  };
  start();
  return { el, title: g.name, dispose: () => stop() };
}
