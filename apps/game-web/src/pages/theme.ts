/** 테마와 색(#/theme): 준비된 테마를 고르거나 바탕·카드·글자·단추 색을 직접 정한다. 견본이 먼저 바뀌고, '이 테마 쓰기'를 눌러야 앱 전체가 바뀐다 */
import '../talk/settings.css';
import './theme-page.css';
import { h, toast, tr } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { DEPTHS, inkOn, MINE, mineColor, paintSkin, paintTheme, readSkin, readTheme, resetTheme, setMine, setSkin, setTheme, SHAPES, type Colors } from '../talk/own-data.ts';
import { APP_ONLY, FOLDED, THEME_GROUPS, THEME_SHAPE, THEMES } from '../talk/themes.ts';
import { TALK } from '../talk/flag.ts';
import { ring } from '../ui/turn.ts';
import { palette } from '../talk/palette.ts';

/** 지어낸 글로 만든 작은 휴대폰 화면 셋(톡방·홈·쇼핑). 그림 파일 없이 색 변수로만 그린다 */
function sample(): HTMLElement {
  const bar = (t: string) => h('div', { class: 'ts-bar' }, h('b', {}, t), h('span', { class: 'ts-pill' }, '1,240P'));
  const tabs = h('div', { class: 'ts-tabs' }, ...['홈', '톡', '쇼핑', '마이'].map((t, i) => h('span', { class: i === 1 ? 'is-on' : undefined }, t)));
  const chat = h('section', { class: 'ts-screen' }, bar('하늘반 모임'), h('div', { class: 'ts-body' },
    h('p', { class: 'ts-other' }, '내일 소풍 몇 시에 모여요?'), h('p', { class: 'ts-mine' }, '아홉 시에 정문 앞이에요'), h('p', { class: 'ts-other' }, '좋아요, 김밥 챙길게요'), h('div', { class: 'ts-input' }, h('span', {}, '메시지'), h('b', { class: 'ts-btn' }, '보내기'))), tabs.cloneNode(true) as HTMLElement);
  const home = h('section', { class: 'ts-screen' }, bar('까까바톡'), h('div', { class: 'ts-body' },
    h('div', { class: 'ts-card ts-card--hero' }, h('b', {}, '오늘의 출석'), h('small', {}, '3일째 모으는 중')), h('div', { class: 'ts-row' }, h('div', { class: 'ts-card' }, '친구 12'), h('div', { class: 'ts-card' }, '새 글 4')), h('b', { class: 'ts-btn ts-btn--wide' }, '출석하기')), tabs.cloneNode(true) as HTMLElement);
  const shop = h('section', { class: 'ts-screen' }, bar('쇼핑'), h('div', { class: 'ts-body' },
    h('div', { class: 'ts-row' }, h('div', { class: 'ts-card ts-item' }, h('i', { 'aria-hidden': 'true' }, '🍓'), h('small', {}, '딸기잼'), h('b', {}, '9,900원')), h('div', { class: 'ts-card ts-item' }, h('i', { 'aria-hidden': 'true' }, '☕'), h('small', {}, '머그컵'), h('b', {}, '15,000원'))),
    h('span', { class: 'ts-chip' }, '오늘만 20%'), h('b', { class: 'ts-btn ts-btn--wide' }, '장바구니 담기')), tabs.cloneNode(true) as HTMLElement);
  return h('div', { class: 'ts', role: 'img', 'aria-label': '고른 색으로 칠한 앱 견본 (톡방, 홈, 쇼핑)' }, h('div', { class: 'ts-track', tabindex: '0' }, chat, home, shop));
}

export function themePage(): Page {
  type Look = { c: Colors; shape: string; depth: string; mine: string };
  const base = THEMES.basic!, now = (): Look => { const [shape, depth] = readSkin(); return { c: readTheme(), shape, depth, mine: mineColor() }; };
  let look = now();
  const preview = sample(), tiles: HTMLButtonElement[] = [], skins: HTMLButtonElement[] = [];
  const color = (label: string) => h('input', { type: 'color', 'aria-label': label }) as HTMLInputElement;
  const bg = color('바탕'), card = color('카드'), ink = color('글자'), ac = color('단추와 강조'), bub = color('내 말풍선');
  const warn = h('p', { class: 'th-warn', role: 'status', hidden: true }, '고른 색으로는 글자가 잘 안 보여서, 읽히는 가장 가까운 색으로 맞췄어요.');
  const use = h('button', { class: 'btn', type: 'button', onclick: () => ring(() => { try { const { c } = look; if (c[0]) setTheme(...c); else resetTheme(); setSkin(look.shape, look.depth); setMine(look.mine); toast('테마를 바꿨어요.'); draw(); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'err'); } }, use) }, '이 테마 쓰기');
  const undo = h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { look = now(); draw(); } }, '되돌리기');
  const decide = h('div', { class: 'set-decide' }, undo, use);
  const draw = () => {
    const [b, a, ...rest] = look.c, all: Colors = [b || base[1], a || base[2], ...rest], p = palette(...all), same = JSON.stringify(look) === JSON.stringify(now());
    warn.hidden = !paintTheme(preview, ...all); paintSkin(preview, look.shape, look.depth);
    const mine = /^#/.test(look.mine) ? look.mine : look.mine === 'lime' ? p.vars['--lime']! : MINE[look.mine]?.[1] ?? p.vars['--lime']!; preview.style.setProperty('--mine', mine); preview.style.setProperty('--mine-ink', inkOn(mine)); // 말풍선을 따로 고르지 않았으면 앱처럼 단추 색을 따라간다
    bg.value = b || base[1]; ac.value = a || base[2]; card.value = p.vars['--surface']!; ink.value = p.vars['--ink']!; bub.value = mine;
    tiles.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.c === look.c.join() || (!b && x.dataset.k === 'basic'))));
    skins.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === (x.dataset.g === 's' ? look.shape : look.depth))));
    decide.hidden = same;
  };
  const tile = (k: string) => {
    const [name, b, a, card = '', ink = '', ...tones] = THEMES[k]!, c: Colors = [b, a, card, ink, ...tones], v = palette(...c).vars;
    const x = h('button', { type: 'button', 'aria-pressed': 'false', 'data-k': k, 'data-c': c.join(), onclick: () => { look = { c: k === 'basic' ? ['', ''] : c, shape: THEME_SHAPE[k] ?? 'round', depth: look.depth, mine: look.mine }; draw(); } }, h('span', { 'aria-hidden': 'true' }, h('i', {}), h('b', {})), h('small', {}, name)) as HTMLButtonElement;
    for (const [n, key] of [['--b', '--theme-bg'], ['--c', '--surface'], ['--i', '--ink'], ['--a', '--lime']] as const) x.style.setProperty(n, v[key]!);
    tiles.push(x); return x;
  };
  const pills = (g: 's' | 'd', list: Record<string, [string, unknown]>) => h('div', { class: 'set-skin' }, ...Object.entries(list).map(([v, [name]]) => { const b = h('button', { type: 'button', class: 'btn btn--sm btn--ghost', 'aria-pressed': 'false', 'data-g': g, 'data-v': v, onclick: () => { if (g === 's') look.shape = v; else look.depth = v; draw(); } }, name) as HTMLButtonElement; skins.push(b); return b; }));
  const full = (): Colors => look.c[0] ? look.c : [base[1], base[2]];
  ([[bg, 0], [ac, 1], [card, 2], [ink, 3]] as const).forEach(([el, n]) => el.addEventListener('input', () => { const [b, a, card = '', ink = ''] = full(), c: Colors = [b, a, card, ink]; c[n] = el.value; if (n === 0) c[2] = c[3] = ''; look = { ...look, c }; draw(); })); // 한 색이라도 직접 고르면 여섯 색 묶음은 풀리고, 바탕을 바꾸면 카드와 글자도 다시 맞춘다
  bub.addEventListener('input', () => { look = { ...look, mine: bub.value }; draw(); });
  const own = (el: HTMLElement, t: string, s: string) => h('label', {}, el, h('span', {}, h('b', {}, t), h('small', {}, s)));
  const sheet = (t: string, ...x: Node[]) => h('section', { class: 'sheet' }, h('h2', {}, t), ...x);
  const el = h('div', { class: 'th' }, h('div', { class: 'th-top' }, preview, warn, decide),
    sheet('준비된 테마', ...THEME_GROUPS.filter(([g]) => !TALK || g !== APP_ONLY).map(([g, keys]) => g === FOLDED ? h('details', { class: 'set-tgroup', open: keys.some((k) => THEMES[k]![1] === look.c[0] && THEMES[k]![2] === look.c[1]) }, h('summary', {}, `${g} 계열 보기`), h('div', { class: 'set-themes' }, ...keys.map(tile))) : h('div', { class: 'set-tgroup' }, h('h3', {}, g), h('div', { class: 'set-themes' }, ...keys.map(tile))))),
    sheet('내 색 만들기', h('div', { class: 'set-own' }, own(bg, '바탕', '화면 뒤'), own(card, '카드', '상자와 메뉴'), own(ink, '글자', '제목과 본문'), own(ac, '단추와 강조', '누르는 곳'), own(bub, '내 말풍선', '대화방')), h('p', { class: 'muted' }, '어떤 색을 골라도 글자가 읽히도록 나머지 색을 저절로 맞춰요.')),
    sheet('모양', h('div', { class: 'set-skins' }, h('small', {}, '모서리'), pills('s', SHAPES), h('small', {}, '그림자'), pills('d', DEPTHS))),
    h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: (e: Event) => ring(() => { resetTheme(); setMine('lime'); look = now(); draw(); toast('처음 색으로 돌렸어요.'); }, e.currentTarget as Element) }, '처음 색으로 되돌리기'),
    h('p', { class: 'muted' }, '이 기기에서만 바뀌어요. 다른 사람에게는 그대로 보여요.'));
  draw(); return { el, title: tr('테마와 색') };
}
