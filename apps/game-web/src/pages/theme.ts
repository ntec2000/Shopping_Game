/** 테마와 색(#/theme): 준비된 테마를 고르거나 바탕·카드·글자·단추 색을 직접 정한다. 견본이 먼저 바뀌고, '이 테마 쓰기'를 눌러야 앱 전체가 바뀐다 */
import { lead } from './tops-talk.ts';
import '../talk/settings.css';
import './theme-page.css';
import { h, set, toast, tr } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { DEPTHS, inkOn, MINE, mineColor, paintSkin, paintTheme, readSkin, readTheme, resetTheme, setMine, setSkin, setTheme, SHAPES, type Colors } from '../talk/own-data.ts';
import { APP_ONLY, THEME_GROUPS, THEME_SHAPE, THEMES } from '../talk/themes.ts';
import { TALK } from '../talk/flag.ts';
import { ring } from '../ui/turn.ts';
import { palette } from '../talk/palette.ts';
import { lucide } from '../ui/lucide.ts';

/** 테마를 이루는 색 넷: 글자, 단추, 옅은 면, 바탕 */
function swatch(v: Record<string, string>) { return h('span', { class: 'th-sw', 'aria-hidden': 'true' }, ...['--ink', '--lime', '--lime-wash', '--theme-bg'].map((k) => { const i = h('i', {}); i.style.background = v[k]!; return i; })); }
const VIEWS = ['대화', '홈', '쇼핑'] as const;
/** 앱을 그대로 줄인 견본 세 화면(대화, 홈, 쇼핑). 색은 견본에 칠한 변수만 쓴다. show는 보이는 화면을 바꾼다 */
function sample() {
  const top = (...x: Node[]) => h('div', { class: 'ts-top' }, ...x), face = (n: number) => h('img', { class: 'ts-face', src: `./avatar-flat/${n % 2 ? 'w' : 'm'}${n}.webp`, alt: '', loading: 'lazy' });
  const goods = (img: string, name: string, won: string) => h('div', { class: 'ts-item' }, h('img', { src: `./auctions/${img}.webp`, alt: '', loading: 'lazy' }), h('span', {}, name), h('b', {}, won));
  const said = (n: number, text: string) => h('div', { class: 'ts-said' }, face(n), h('p', {}, text));
  const chat = h('section', {}, top(lucide('chevron-left'), h('b', {}, '하늘반 모임'), lucide('search')), h('div', { class: 'ts-body ts-body--chat' }, said(3, '내일 소풍 몇 시에 모여요?'), h('p', { class: 'ts-mine' }, '아홉 시에 정문 앞이에요'), said(4, '좋아요, 김밥 챙길게요'), h('p', { class: 'ts-mine' }, '고마워요!')),
    h('div', { class: 'ts-input' }, lucide('plus'), h('span', {}, '메시지'), h('i', {}, lucide('send'))));
  const home = h('section', {}, top(h('b', {}, '까까바톡'), lucide('bell')), h('div', { class: 'ts-body' }, h('div', { class: 'ts-hero' }, h('small', {}, '오늘의 출석'), h('b', {}, '3일째 모으는 중'), h('span', { class: 'ts-days' }, ...[1, 1, 1, 0, 0, 0, 0].map((on) => h('i', { class: on ? 'is-on' : undefined })))), h('b', { class: 'ts-btn' }, '출석하기'),
    h('div', { class: 'ts-line' }, face(5), h('span', {}, h('b', {}, '하늘반 모임'), h('small', {}, '좋아요, 김밥 챙길게요')), h('em', {}, '2'))));
  const shop = h('section', {}, top(h('b', {}, '쇼핑'), lucide('shopping-cart')), h('div', { class: 'ts-body' }, h('div', { class: 'ts-chips' }, h('span', { class: 'is-on' }, '전체'), h('span', {}, '식품'), h('span', {}, '패션')), h('div', { class: 'ts-two' }, goods('a-tote', '가방', '32,000원'), goods('a-sneakers', '운동화', '59,000원')), h('b', { class: 'ts-btn' }, '장바구니 담기')));
  const tabs = (['house', 'message-circle', 'shopping-cart', 'user-round'] as const).map((k) => h('span', {}, lucide(k)));
  const all = [chat, home, shop], el = h('div', { class: 'ts', role: 'img', 'aria-label': '고른 색으로 칠한 앱 견본 (톡방, 홈, 쇼핑)' }, ...all, h('div', { class: 'ts-tabs' }, ...tabs));
  return { el, show: (n: number) => { all.forEach((x, i) => { x.hidden = i !== n; }); tabs.forEach((x, i) => x.classList.toggle('is-on', i === [1, 0, 2][n])); } };
}

export function themePage(): Page {
  type Look = { c: Colors; shape: string; depth: string; mine: string };
  const base = THEMES.basic!, now = (): Look => { const [shape, depth] = readSkin(); return { c: readTheme(), shape, depth, mine: mineColor() }; };
  let look = now();
  const shown = sample(), preview = shown.el, tiles: HTMLButtonElement[] = [], skins: HTMLButtonElement[] = [];
  const color = (label: string) => h('input', { type: 'color', 'aria-label': label }) as HTMLInputElement;
  const bg = color('바탕'), card = color('카드'), ink = color('글자'), ac = color('단추와 강조'), bub = color('내 말풍선');
  const warn = h('p', { class: 'th-warn', role: 'status', hidden: true }, '고른 색으로는 글자가 잘 안 보여서, 읽히는 가장 가까운 색으로 맞췄어요.');
  const use = h('button', { class: 'btn', type: 'button', onclick: () => ring(() => { try { const { c } = look; if (c[0]) setTheme(...c); else resetTheme(); setSkin(look.shape, look.depth); setMine(look.mine); toast('테마를 바꿨어요.'); draw(); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'err'); } }, use) }, '이 테마 쓰기');
  const undo = h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { look = now(); draw(); } }, '되돌리기');
  const pick = h('span', { class: 'th-pick', role: 'status' }), decide = h('div', { class: 'th-bar' }, pick, undo, use);
  const views = VIEWS.map((v, i) => h('button', { type: 'button', 'aria-pressed': String(!i), onclick: () => { shown.show(i); views.forEach((x, n) => x.setAttribute('aria-pressed', String(n === i))); } }, v)); shown.show(0);
  const draw = () => {
    const [b, a, ...rest] = look.c, all: Colors = [b || base[1], a || base[2], ...rest], p = palette(...all), same = JSON.stringify(look) === JSON.stringify(now());
    warn.hidden = !paintTheme(preview, ...all); paintSkin(preview, look.shape, look.depth);
    const mine = /^#/.test(look.mine) ? look.mine : look.mine === 'lime' ? p.vars['--lime']! : MINE[look.mine]?.[1] ?? p.vars['--lime']!; preview.style.setProperty('--mine', mine); preview.style.setProperty('--mine-ink', inkOn(mine)); // 말풍선을 따로 고르지 않았으면 앱처럼 단추 색을 따라간다
    bg.value = b || base[1]; ac.value = a || base[2]; card.value = p.vars['--surface']!; ink.value = p.vars['--ink']!; bub.value = mine;
    tiles.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.c === look.c.join() || (!b && x.dataset.k === 'basic'))));
    skins.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === (x.dataset.g === 's' ? look.shape : look.depth))));
    const hit = tiles.find((x) => x.getAttribute('aria-pressed') === 'true'); set(pick, swatch(p.vars), h('b', {}, hit ? THEMES[hit.dataset.k!]![0] : '내가 고른 색'));
    [bg, card, ink, ac, bub].forEach((x) => { (x.nextSibling as HTMLElement).textContent = x.value.toUpperCase(); });
    decide.hidden = same;
  };
  const tile = (k: string) => {
    const [name, b, a, card = '', ink = '', ...tones] = THEMES[k]!, c: Colors = [b, a, card, ink, ...tones], v = palette(...c).vars;
    const x = h('button', { type: 'button', class: 'th-tile', 'aria-pressed': 'false', 'data-k': k, 'data-c': c.join(), onclick: () => { look = { c: k === 'basic' ? ['', ''] : c, shape: THEME_SHAPE[k] ?? 'round', depth: look.depth, mine: look.mine }; draw(); } },
      h('span', { class: 'th-tile__v', 'aria-hidden': 'true' }, h('i', {}, '안녕하세요'), h('i', {}, '반가워요')), h('span', { class: 'th-tile__n' }, h('b', {}, name), swatch(v)), h('span', { class: 'th-tile__ok', 'aria-hidden': 'true' }, lucide('check'))) as HTMLButtonElement;
    for (const [n, key] of [['--b', '--theme-bg'], ['--c', '--surface'], ['--i', '--ink'], ['--a', '--lime'], ['--o', '--on-lime'], ['--l', '--line']] as const) x.style.setProperty(n, v[key]!);
    tiles.push(x); return x;
  };
  const pills = (g: 's' | 'd', label: string, list: Record<string, [string, unknown]>) => h('div', { class: 'th-seg', role: 'group', 'aria-label': label }, ...Object.entries(list).map(([v, [name]]) => { const b = h('button', { type: 'button', 'aria-pressed': 'false', 'data-g': g, 'data-v': v, onclick: () => { if (g === 's') look.shape = v; else look.depth = v; draw(); } }, h('i', { 'aria-hidden': 'true' }), h('span', {}, name)) as HTMLButtonElement; skins.push(b); return b; }));
  const full = (): Colors => look.c[0] ? look.c : [base[1], base[2]];
  ([[bg, 0], [ac, 1], [card, 2], [ink, 3]] as const).forEach(([el, n]) => el.addEventListener('input', () => { const [b, a, card = '', ink = ''] = full(), c: Colors = [b, a, card, ink]; c[n] = el.value; if (n === 0) c[2] = c[3] = ''; look = { ...look, c }; draw(); })); // 한 색이라도 직접 고르면 여섯 색 묶음은 풀리고, 바탕을 바꾸면 카드와 글자도 다시 맞춘다
  bub.addEventListener('input', () => { look = { ...look, mine: bub.value }; draw(); });
  const own = (el: HTMLElement, t: string, s: string) => h('label', { class: 'th-own' }, h('span', {}, h('b', {}, t), h('small', {}, s)), el, h('code', {}));
  const part = (t: string, ...x: Node[]) => h('section', { class: 'th-part' }, h('h2', {}, t), ...x);
  // 묶음은 한 번에 하나만 보인다. 처음에는 지금 쓰는 테마가 있는 묶음
  const groups = THEME_GROUPS.filter(([g]) => !TALK || g !== APP_ONLY), grids = groups.map(([, keys]) => h('div', { class: 'th-grid' }, ...keys.map(tile)));
  const cats = groups.map(([g], i) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: () => open(i) }, g));
  const open = (n: number) => { grids.forEach((x, i) => { x.hidden = i !== n; }); cats.forEach((x, i) => x.setAttribute('aria-pressed', String(i === n))); };
  if (!TALK) open(Math.max(0, groups.findIndex(([, keys]) => keys.some((k) => look.c[0] && THEMES[k]!.slice(1).join() === look.c.slice(0, THEMES[k]!.length - 1).join()))));
  const el = h('div', { class: TALK ? 'th th--ly' : 'th' }, ...((stage, set) => TALK ? [lead('테마와 색 · 마음에 드는 색을 고르고 아래에서 바꾸기를 눌러요.'), set, stage] : [stage, set])(h('div', { class: 'th-stage' }, preview, h('div', { class: 'th-view', role: 'group', 'aria-label': '미리보기' }, ...views)),
    h('div', { class: 'th-set' }, part('준비된 테마', h('div', { class: 'th-chips' }, ...cats), ...grids.flatMap((g, i) => TALK ? [h('h3', {}, groups[i]![0]), g] : [g])),
      part('내 색 만들기', warn, h('div', {}, own(bg, '바탕', '화면 뒤'), own(card, '카드', '상자와 메뉴'), own(ink, '글자', '제목과 본문'), own(ac, '단추와 강조', '누르는 곳'), own(bub, '내 말풍선', '대화방')), h('p', { class: 'muted' }, '어떤 색을 골라도 글자가 읽히도록 나머지 색을 저절로 맞춰요.')),
      part('모양', h('h3', {}, '모서리'), pills('s', '모서리', SHAPES), h('h3', {}, '그림자'), pills('d', '그림자', DEPTHS)),
      h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: (e: Event) => ring(() => { resetTheme(); setMine('lime'); look = now(); draw(); toast('처음 색으로 돌렸어요.'); }, e.currentTarget as Element) }, '처음 색으로 되돌리기'),
      h('p', { class: 'muted' }, '이 기기에서만 바뀌어요. 다른 사람에게는 그대로 보여요.'))), decide);
  draw(); return { el, title: tr('테마와 색') };
}
