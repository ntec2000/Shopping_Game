/**
 * 톡 입력창의 # 바로가기: 계산기, 날씨, 운세, 환율, D-DAY, 텍스트콘, 맞춤법 문제, 사다리, 미니게임, 카드 만들기.
 * 앱 안의 기능만 찾아 준다. 찾은 말은 어디에도 남기거나 보내지 않는다. 바깥에서 받는 것은 날씨(기상청)와 환율(유럽중앙은행)뿐이다.
 */
import './hash.css';
import { LETTER_FONTS } from '../ui/font.ts';
import { h, locale, prefersReducedMotion, raw, set, svg, toast, tr } from '../ui/dom.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { openModal } from '../ui/modal.ts';
import { routeOn } from '../ui/features.ts';
import { searchMenu, type MenuItem } from '../menu/catalog.ts';
import { datePick } from '../ui/date-pick.ts';
import { api } from '../api/index.ts';
import { actBtn, message, txnId } from './session.ts';
import type { MatrixClient, Room } from './matrix.ts';
import { blockedSearch } from './app/safety.ts';
import { addDays, calc, conLines, daysTo, dLabel, exchange, ladder, MONEY, showMoney, showNum, SPELL, walk } from './app/hash.ts';

export interface HashCtx { c: MatrixClient; r: Room; input: HTMLTextAreaElement; sendFiles: (f: File[]) => void }
type Panel = (x: HashCtx, close: () => void) => (Node | null)[];
const today = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const day = (iso: string) => new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }).format(new Date(`${iso}T00:00:00Z`));

/** 결과를 이 대화방에 글로 보낸다 */
const share = (x: HashCtx, close: () => void, text: () => string) => { const b = actBtn('대화방에 보내기', 'btn--block', async () => {
  const body = text().trim(); if (!body) throw new Error(tr('보낼 내용이 아직 없어요.'));
  await x.c.event(x.r.id, 'm.room.message', { msgtype: 'm.text', body }, txnId()); close();
}); b.hidden = !x.r; return b; };

const calculator: Panel = (x, close) => {
  let src = ''; const out = h('div', { class: 'hs-out', role: 'status' }); let v: number | null = null;
  const draw = () => { v = calc(src); set(out, h('small', {}, raw(src)), raw(v === null ? src ? '…' : '0' : showNum(v))); };
  const key = (k: string, cls = '') => h('button', { type: 'button', class: cls, 'aria-label': k === '⌫' ? tr('한 글자 지우기') : k === 'C' ? tr('모두 지우기') : undefined, onclick: () => {
    if (k === 'C') src = ''; else if (k === '⌫') src = src.replace(/(?:sin|cos|tan|ln|log|√)\($|.$/, ''); else if (k === '=') { if (v !== null) src = String(v); } else if (src.length < 120) src += /^[a-z√]/.test(k) ? `${k}(` : k; draw(); } }, raw(k));
  draw(); return [out, h('div', { class: 'hs-keys hs-keys--fn' }, ...['sin', 'cos', 'tan', 'ln', 'log', '√'].map((k) => key(k))),
    h('div', { class: 'hs-keys' }, ...['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '%', '⌫'].map((k) => key(k, /[÷×+\-⌫C()%]/.test(k) ? 'is-op' : ''))), key('=', 'btn btn--ghost btn--block'),
    share(x, close, () => v === null || !src ? '' : `${src} = ${showNum(v)}`)];
};

/** 생활 도구 화면(#/tools)에서 대화방 없이 쓴다. 보내기 단추만 빠진다 */
export const calcPanel = () => calculator({} as HashCtx, () => {});
export const moneyPanel = () => money({} as HashCtx, () => {});

const weather: Panel = (x, close) => {
  const box = h('div', { class: 'hs-out is-mid', role: 'status' }, h('small', {}, '날씨를 불러오는 중')); let say = '';
  void (async () => { const w = (await (await import('../ui/livebar.ts')).liveFeed())?.weather; if (!w) { set(box, h('small', {}, '지금은 날씨를 불러올 수 없어요. 잠시 뒤에 다시 열어 주세요.')); return; }
    const dust = w.pm10 != null ? `${tr('미세먼지')} ${tr(w.pm10Grade ?? '')} ${w.pm10}` : '';
    say = `${tr(w.city)} ${tr(w.text)} ${Math.round(w.temp)}°${dust ? `, ${dust}` : ''}`; const { art } = await import('../ui/art.ts'); set(box, art(w.sky, 72), raw(` ${Math.round(w.temp)}°`), h('small', {}, `${tr(w.city)} ${tr(w.text)}`), dust ? h('small', {}, raw(dust)) : null); })().catch(() => set(box, h('small', {}, '지금은 날씨를 불러올 수 없어요. 잠시 뒤에 다시 열어 주세요.')));
  return [box, h('p', { class: 'muted' }, '기상청과 에어코리아 자료예요. 지금은 서울만 보여요.'), share(x, close, () => say)];
};

const fortune: Panel = (x, close) => {
  const box = h('div', { class: 'hs-body' });
  void Promise.all([import('../fortune/profile.ts'), import('../fortune/calc.ts')]).then(([p, f]) => { const draw = () => {
    const me = p.readProfile(); if (!me) { set(box, p.birthForm({ id: 'hs-ft', title: '생일을 넣어 주세요', button: '오늘의 운세 보기', onSave: (v) => { p.saveProfile(v); draw(); } })); return; }
    const r = f.personal(me, new Date());
    set(box, h('b', {}, r.relation.title), h('p', {}, r.sign.line), h('ul', { class: 'hs-stars' }, ...r.areas.map((a) => h('li', {}, h('span', {}, a.k), h('b', { 'aria-label': `5점 중 ${a.v}점` }, raw('★'.repeat(a.v) + '☆'.repeat(5 - a.v)))))), h('p', {}, `행운의 색 ${r.lucky.color}, 숫자 ${r.lucky.number}`),
      share(x, close, () => `${tr('오늘의 운세')} (${r.zodiac.animal}띠)\n${r.areas.map((a) => `${tr(a.k)} ${'★'.repeat(a.v)}`).join(' ')}\n${tr(r.relation.title)}\n${tr('재미로 보는 운세')}`)); }; draw(); }).catch((e: unknown) => toast(message(e), 'err'));
  return [box, h('p', { class: 'muted' }, '생일은 이 기기에만 저장돼요. 보낼 때 생일은 들어가지 않아요.'), h('a', { class: 'btn btn--ghost btn--block', href: '#/fortune' }, '운세 더 보기')];
};

const money: Panel = (x, close) => {
  const n = h('input', { class: 'inp', inputmode: 'decimal', value: '1', maxlength: 15, 'aria-label': '금액' }), pick = (label: string, v: string) => { const s = h('select', { class: 'inp', 'aria-label': label }); s.value = v; return s; };
  const from = pick('바꿀 돈', 'USD'), to = pick('받을 돈', 'KRW'), out = h('div', { class: 'hs-out', role: 'status' }, h('small', {}, '환율을 불러오는 중')), note = h('p', { class: 'muted' }); let rates: Record<string, number> = {}, date = '', say = '';
  const draw = () => { const a = Number(n.value.replace(/,/g, '')), v = n.value.trim() ? exchange(rates, a, from.value, to.value) : null; say = v === null ? '' : `${showMoney(a)} ${from.value} = ${showMoney(v)} ${to.value} (${date} ${tr('기준')})`; set(out, h('small', {}, raw(`${n.value} ${from.value}`)), raw(v === null ? '…' : `${showMoney(v)} ${to.value}`)); };
  const box = h('div', { class: 'hs-body' });
  void api.raw<{ date: string | null; rates: Record<string, number> | null }>('GET', '/v1/feed/rates').then((r) => { if (!r.rates || !r.date) throw new Error(); rates = r.rates; date = r.date;
    for (const [s, v] of [[from, 'USD'], [to, 'KRW']] as const) { s.replaceChildren(...Object.keys(MONEY).filter((k) => rates[k]).map((k) => h('option', { value: k }, raw(`${tr(MONEY[k]!)} (${k})`)))); s.value = v; }
    note.textContent = tr('유럽중앙은행 {0} 기준 환율로 셈했어요. 참고용이고 은행 환율과 달라요.').replace('{0}', date); draw(); }).catch(() => { set(box, h('p', { role: 'status' }, '지금은 환율을 불러올 수 없어요. 잠시 뒤에 다시 열어 주세요.')); });
  n.oninput = from.onchange = to.onchange = draw;
  set(box, h('div', { class: 'hs-row' }, n, from), h('div', { class: 'hs-row' }, h('button', { type: 'button', class: 'btn btn--ghost hs-fix', onclick: () => { [from.value, to.value] = [to.value, from.value]; draw(); } }, '바꾸기'), to), out, note, share(x, close, () => say)); return [box];
};

const dday: Panel = (x, close) => {
  const name = h('input', { class: 'inp', maxlength: 30, placeholder: '이름 (예: 여행 가는 날)', 'aria-label': '이름' }), at = datePick('날짜', addDays(today(), 100), '1950-01-01', '2099-12-31'), out = h('div', { class: 'hs-out is-mid', role: 'status' }), more = h('ul', { class: 'hs-stars' }); let say = '';
  const draw = () => { const v = at.value(); if (!v) { say = ''; set(out, h('small', {}, '날짜를 골라 주세요.')); set(more); return; } const n = daysTo(today(), v), label = dLabel(n); say = `${name.value.trim() ? `${name.value.trim()} ` : ''}${label} (${day(v)})`; set(out, raw(label), h('small', {}, raw(day(v)))); set(more, ...[100, 200, 365, 1000].map((k) => h('li', {}, h('span', {}, `${k}일째`), h('b', {}, raw(addDays(v, k - 1).slice(2).replace(/-/g, '.')))))); };
  name.oninput = draw; at.el.addEventListener('input', draw); at.el.addEventListener('change', draw); draw();
  return [name, at.el, out, h('p', { class: 'muted' }, '고른 날을 1일로 세었어요.'), more, share(x, close, () => say), h('a', { class: 'btn btn--ghost btn--block', href: '#/anniv' }, '기념일에 적어 두기')];
};

/** [바탕, 글자] 어느 짝이든 글자가 또렷하다 */
const TONES: [string, string, string][] = [['연두', 'rgb(216 243 78)', 'rgb(17 17 17)'], ['검정', 'rgb(20 20 22)', 'rgb(255 255 255)'], ['노랑', 'rgb(255 209 74)', 'rgb(40 32 10)'], ['분홍', 'rgb(255 178 190)', 'rgb(74 14 30)'], ['하늘', 'rgb(168 215 246)', 'rgb(12 40 62)'], ['초록', 'rgb(26 110 66)', 'rgb(255 255 255)']];
const textcon: Panel = (x, close) => {
  const cv = h('canvas', { width: 720, height: 720, role: 'img' }), box = h('textarea', { class: 'inp', rows: 2, maxlength: 60, placeholder: '크게 보낼 글을 적어 주세요', 'aria-label': '텍스트콘 글' }), warn = h('p', { class: 'muted', role: 'status' }), side = h('div', {}); let on = 0;
  box.value = x.input.value.trim().slice(0, 48);
  const draw = () => { const g = cv.getContext('2d')!, [, bg, ink] = TONES[on]!, { lines, fits } = conLines(box.value || tr('안녕')); g.fillStyle = bg; g.fillRect(0, 0, 720, 720);
    const px = Math.min(300, 560 / lines.length, 600 / Math.max(...lines.map((l) => { g.font = `100px ${LETTER_FONTS[0]}`; return g.measureText(l).width / 100; }))); g.font = `${px}px ${LETTER_FONTS[0]}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink; g.globalAlpha = box.value.trim() ? 1 : .4;
    lines.forEach((l, i) => g.fillText(l, 360, 360 + (i - (lines.length - 1) / 2) * px * 1.18)); g.globalAlpha = 1; cv.setAttribute('aria-label', lines.join(' ')); warn.textContent = fits ? tr('한 줄에 12글자, 네 줄까지 들어가요.') : tr('네 줄을 넘어서 뒤쪽 글은 빠져요. 조금 줄여 주세요.'); };
  const ready = async () => { (await import('../ui/rich.ts')).loadPostFonts(); try { for (let i = 0; i < 20 && ![...document.fonts].some((f) => /Jua/.test(f.family)); i++) await new Promise((r) => setTimeout(r, 100)); await document.fonts.load('100px Jua', box.value || tr('안녕')); } catch { /* 글꼴이 없으면 기본 글꼴로 */ } draw(); };
  const tones = () => set(side, ...TONES.map(([name, bg], i) => { const b = h('button', { type: 'button', 'aria-label': name, 'aria-pressed': String(i === on), onclick: () => { on = i; tones(); draw(); } }); b.style.setProperty('--c', bg); return b; }));
  box.oninput = () => void ready(); tones(); draw(); void ready();
  return [box, warn, h('div', { class: 'hs-con' }, cv, side), actBtn('대화방에 보내기', 'btn--block', async () => {
    if (!box.value.trim()) throw new Error(tr('글을 먼저 적어 주세요.')); await ready(); const b = await new Promise<Blob | null>((ok) => { cv.toBlob(ok, 'image/jpeg', .92); }); if (!b) throw new Error(tr('그림을 만들지 못했어요.'));
    if (x.input.value.trim() === box.value.trim()) { x.input.value = ''; x.input.dispatchEvent(new Event('input')); } x.sendFiles([new File([b], 'textcon.jpg', { type: 'image/jpeg' })]); close(); })];
};

const spelling: Panel = (x, close) => {
  const five = [...SPELL].map((q) => ({ q, k: Math.random() })).sort((a, b) => a.k - b.k).slice(0, 5).map((v) => v.q), box = h('div', { class: 'hs-body' }); let at = 0, ok = 0;
  const draw = () => { if (at === five.length) { set(box, h('div', { class: 'hs-out is-mid' }, raw(`${ok} / 5`), h('small', {}, ok === 5 ? '모두 맞혔어요!' : '틀린 말은 다음에 또 나와요.')), share(x, close, () => tr('맞춤법 퀴즈에서 5문제 가운데 {0}문제를 맞혔어요.').replace('{0}', String(ok))), h('a', { class: 'btn btn--ghost btn--block', href: '#/trivia/spell' }, '맞춤법 문제 더 풀기')); return; }
    const [q, yes, no, why] = five[at]!, two = Math.random() < .5 ? [yes, no] : [no, yes], tell = h('p', { role: 'status' });
    const bs = two.map((w) => h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => { const hit = w === yes; if (hit) ok++; for (const b of bs) b.disabled = true; set(tell, h('b', {}, hit ? '맞았어요. ' : '아쉬워요. '), raw(why)); at++; go.hidden = false; go.focus(); } }, raw(w)));
    const go = h('button', { type: 'button', class: 'btn btn--block', hidden: true, onclick: draw }, at === 4 ? '결과 보기' : '다음 문제');
    set(box, h('p', { class: 'muted' }, `${at + 1} / 5`), h('p', { class: 'hs-quiz' }, raw(q.replace('___', '□□'))), h('div', { class: 'hs-pair' }, ...bs), tell, go); };
  draw(); return [box];
};

const ladderGame: Panel = (x, close) => {
  const names = Object.values(x.r.members).filter((m) => m.membership === 'join').slice(0, 8).map((m) => m.name.slice(0, 10)); while (names.length < 2) names.push(tr('손님'));
  const who = h('textarea', { class: 'inp', rows: 3, maxlength: 200, 'aria-label': '하는 사람 (한 줄에 한 명)' }), what = h('textarea', { class: 'inp', rows: 3, maxlength: 200, 'aria-label': '결과 (한 줄에 하나)', placeholder: '예: 커피 사기' }), box = h('div', { class: 'hs-body' }); who.value = names.join('\n');
  let say = ''; const rows = (t: string) => t.split(/[\n,]/).map((s) => s.trim().slice(0, 10)).filter(Boolean);
  const start = () => { const a = rows(who.value), b = rows(what.value); if (a.length < 2 || a.length > 8) { toast('사람은 2명부터 8명까지 적어 주세요.', 'err'); return; } if (!b.length || b.length > a.length) { toast('결과를 한 가지 이상, 사람 수보다 많지 않게 적어 주세요.', 'err'); return; }
    while (b.length < a.length) b.push(tr('통과')); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j]!, b[i]!]; }
    const l = ladder(a.length), W = 64, H = 22, X = (c: number) => W / 2 + c * W, Y = (r: number) => 34 + r * H, end = Y(l.length + 1), seen = new Map<number, number>(), tell = h('p', { role: 'status' }, '이름을 누르면 길을 따라 내려가요.'), send = share(x, close, () => say); send.hidden = true;
    const way = svg('path', { class: 'is-way', pathLength: 1 }), feet = b.map((t, i) => { const e = svg('text', { x: X(i), y: end + 20, 'text-anchor': 'middle' }); e.textContent = '?'; return e; });
    const art = svg('svg', { viewBox: `0 0 ${W * a.length} ${end + 30}`, width: W * a.length, height: end + 30, role: 'img', 'aria-label': tr('사다리') }, svg('path', { d: a.map((_, c) => `M${X(c)} 34V${end}`).join('') + l.map((r, i) => r.map((c) => `M${X(c)} ${Y(i + 1)}H${X(c + 1)}`).join('')).join('') }), way, ...feet);
    const go = (i: number) => { const p = walk(l, i), last = p.at(-1)!; way.remove(); way.setAttribute('d', `M${X(i)} 34${p.slice(1).map((c, r) => `V${Y(r + 1)}H${X(c)}`).join('')}V${end}`); art.append(way); seen.set(i, last); btns.children[i]!.setAttribute('aria-pressed', 'true');
      setTimeout(() => { feet[last]!.textContent = b[last]!; set(tell, raw(`${a[i]} → ${b[last]}`)); if (seen.size === a.length) { say = `${tr('사다리 결과')}\n${a.map((n, k) => `${n} → ${b[seen.get(k)!]}`).join('\n')}`; send.hidden = false; } }, prefersReducedMotion() ? 0 : 1400); };
    const btns = h('div', { class: 'k-chips' }, ...a.map((n, i) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => go(i) }, raw(n))));
    set(box, btns, h('div', { class: 'hs-lad' }, art), tell, h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: async () => { const wait = prefersReducedMotion() ? 0 : 300; for (let i = 0; i < a.length; i++) { go(i); await new Promise((r) => setTimeout(r, wait)); } } }, '한 번에 모두 보기'), send); };
  set(box, h('div', { class: 'hs-pair' }, h('label', { class: 'field' }, '하는 사람', who), h('label', { class: 'field' }, '결과', what)), h('p', { class: 'muted' }, '한 줄에 하나씩 적어요. 결과가 모자라면 나머지는 통과예요.'), h('button', { type: 'button', class: 'btn btn--block', onclick: start }, '사다리 타기'));
  return [box];
};

const games: Panel = (x, close) => {
  const tile = (em: string, name: string, go: string | (() => void)) => typeof go === 'string' ? h('a', { href: go }, emoji3d(em, 44), name) : h('button', { type: 'button', onclick: go }, emoji3d(em, 44), name);
  const pip = () => 1 + Math.floor(Math.random() * 6), send = async (body: string) => { try { await x.c.event(x.r.id, 'm.room.message', { msgtype: 'm.text', body }, txnId()); close(); } catch (e) { toast(message(e), 'err'); } };
  return [h('p', { class: 'muted' }, '친구와 바로 하는 놀이예요. 돈이나 포인트는 걸지 않아요.'), h('div', { class: 'hs-games' },
    x.r.encrypted ? null : tile('🎮', '게임 대결', () => { close(); void import('./duel.ts').then((m) => m.openDuel(x.c, x.r)); }), x.r.encrypted ? null : tile('🎨', '그림 맞히기', () => { close(); void import('./draw-guess.ts').then((m) => m.openDraw(x.c, x.r.id)); }),
    tile('🎲', '주사위 던지기', () => void send(`🎲 ${tr('주사위')}: ${pip()}`)), tile('🪙', '동전 던지기', () => void send(`🪙 ${tr('동전')}: ${tr(Math.random() < .5 ? '앞면' : '뒷면')}`)),
    ...([['🎴', '고스톱', '#/g/matgo'], ['🎲', '윷놀이', '#/yut'], ['🎤', '노래방', '#/sing'], ['❓', '상식 퀴즈', '#/trivia'], ['🕹️', '무료 게임 전체', '#/arcade']] as const).filter(([, , to]) => routeOn(to)).map(([e, n, to]) => tile(e, n, to)))];
};

const card: Panel = (x, close) => [h('p', {}, '배경을 고르고 사진과 글을 넣어 축하 카드, 초대장, 안내 포스터를 만들어요.'), actBtn('카드 만들기', 'btn--block', async () => { const m = await import('../pages/card-maker.ts'); close(); m.openCardMaker((f) => x.sendFiles([f])); })];

const ITEMS: [string, string, Panel][] = [['미니게임', '게임 주사위 동전 놀이', games], ['사다리게임', '사다리타기 내기 뽑기 제비', ladderGame], ['계산기', '셈 더하기 퍼센트', calculator], ['오늘의 날씨', '기온 비 눈 미세먼지', weather], ['오늘의 운세', '띠 사주 행운', fortune], ['환율', '달러 엔 원 유로 환전 페소', money], ['D-DAY', '디데이 날짜 기념일 dday 며칠', dday], ['텍스트콘', '큰 글씨 글자 그림', textcon], ['맞춤법 퀴즈', '띄어쓰기 국어 문제', spelling], ['카드 만들기', '초대장 포스터 청첩장 축하 안내 전단', card]];

export function openHash(x: HashCtx, start = '') {
  let on = -1; const find = h('input', { class: 'inp', type: 'search', maxlength: 30, placeholder: '기능 찾기', 'aria-label': '기능 찾기', enterkeyhint: 'search', autocomplete: 'off' }), chips = h('div', { class: 'hs-chips', role: 'group', 'aria-label': '바로가기' }), body = h('div', { class: 'hs-body' }), list = h('ul', { class: 'hs-list' });
  const key = (s: string) => s.toLowerCase().replace(/[\s#·-]/g, '');
  const row = (i: MenuItem) => h('li', {}, h('a', { href: i.href }, emoji3d(i.em, 36), h('span', {}, h('b', {}, i.name), i.tags ? h('small', {}, i.tags.split(' ').slice(0, 4).join(' ')) : null)));
  const draw = () => { const q = find.value.trim(), k = key(q), bad = !!q && blockedSearch(q), hit = ITEMS.map((v, i) => ({ v, i })).filter(({ v }) => !k || key(v[0]).includes(k) || v[1].split(' ').some((w) => key(w).startsWith(k)));
    set(chips, ...(bad ? [] : hit).map(({ v, i }) => h('button', { type: 'button', 'aria-pressed': String(i === on), onclick: () => { on = on === i ? -1 : i; find.value = ''; draw(); if (on >= 0) set(body, ...ITEMS[on]![2](x, () => m.close())); } }, v[0])));
    chips.classList.toggle('is-row', on >= 0); chips.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (q) { on = -1; const found = bad ? [] : searchMenu(q.replace(/^#/, '')).filter((i) => routeOn(i.href.split('?')[0]!)).slice(0, 12); set(body, bad ? h('p', { role: 'status' }, '이 말은 찾을 수 없어요. 다른 말로 찾아보세요.') : found.length ? (set(list, ...found.map(row)), list) : hit.length ? null : h('p', { role: 'status' }, '앱 안에 맞는 기능이 없어요.')); } else if (on < 0) set(body); };
  find.oninput = draw; draw();
  const m = openModal(h('section', { class: 'sheet talk-ask hs' }, h('label', { class: 'hs-find' }, h('span', { 'aria-hidden': 'true' }, '#'), find), chips, body), { label: tr('바로가기') });
  if (start) { on = ITEMS.findIndex(([n]) => n === start); draw(); if (on >= 0) set(body, ...ITEMS[on]![2](x, () => m.close())); }
}
