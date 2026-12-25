/** 지도 탐험 퀴즈 화면: 지도에 핀 꽂기, 차례대로 누르기, 넷 가운데 고르기 */
import './genre.css';
import { h, tr } from '../../ui/dom.ts';
import { readGameNumber } from '../storage.ts';
import type { GameCtx } from '../kit.ts';
import { big } from './hold.ts';
import { draw, km, mapScore, orderScore, PACKS, readPack, ROUND, shown, toLonLat, toXY, type GeoMap, type Pack, type Q } from './quiz-rules.ts';
import { board } from './ui.ts';

const NS = 'http://www.w3.org/2000/svg', KEY = (id: string) => `kkb-gx-arcquiz-${id}`;
const svg = (tag: string, a: Record<string, string | number>) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, String(a[k])); return e; };
const get = async (name: string): Promise<unknown> => { const r = await fetch(`./quizpack/${name}.json`, { cache: 'no-cache' }); if (!r.ok) throw new Error(`quizpack ${r.status}`); return r.json(); };

export function quiz(c: GameCtx) {
  let gone = false; c.onDispose(() => { gone = true; });
  const fail = () => { if (gone) return; const again = big('다시 불러오기', 'btn btn--lg btn--block'); again.addEventListener('click', () => quiz(c)); c.stage.replaceChildren(h('p', { class: 'empty', role: 'alert' }, '문제를 불러오지 못했어요. 연결을 확인해 주세요.'), again); };
  void Promise.all(PACKS.map((id) => get(id).then(readPack))).then((packs) => {
    if (gone) return;
    c.stage.replaceChildren(h('div', { class: 'gr-packs' }, h('p', { class: 'gr-lead' }, '어디로 떠날까요?'), ...packs.map((p) => {
      const top = readGameNumber(() => localStorage.getItem(KEY(p.id)), 0), b = h('button', { type: 'button', class: `gr-pack${p.map ? ' is-map' : ''}` }, h('b', {}, p.name), h('span', {}, p.about), h('small', { class: 'num' }, top ? `최고 ${top}점` : `${p.items.length}문제`));
      b.addEventListener('click', async () => { c.sfx('tap'); b.disabled = true; try { const m = p.map ? await get(`map-${p.map}`) as GeoMap : null; if (!gone) round(c, p, m); } catch { fail(); } }); return b;
    }), h('p', { class: 'ark-tip' }, '한 판에 열 문제, 한 문제에 100점이에요')));
  }).catch(fail);
}
function round(c: GameCtx, p: Pack, m: GeoMap | null) {
  const qs = draw(p), hud = board(['문제', '점수']); let at = 0, score = 0;
  const box = h('div', { class: 'gr-quiz' }); c.stage.replaceChildren(hud.el, box);
  function show() {
    hud.set(`${at + 1}/${ROUND}`, score); const q = qs[at]!, foot = h('div', { class: 'gr-foot' }), title = h('h3', { class: 'gr-q', tabindex: '-1' }, q.q);
    const done = (got: number, head: string) => {
      score += got; hud.set(`${at + 1}/${ROUND}`, score); c.sfx(got >= 75 ? 'correct' : got > 0 ? 'coin' : 'wrong');
      const next = big(at + 1 < ROUND ? '다음 문제' : '결과 보기', 'btn btn--lg btn--block');
      next.addEventListener('click', () => { if (++at < ROUND) { show(); return; } try { if (score > readGameNumber(() => localStorage.getItem(KEY(p.id)), 0)) localStorage.setItem(KEY(p.id), String(score)); } catch { /* 저장하지 못해도 끝낸다 */ } c.end(score, `${tr(p.name)} 1,000점 가운데 ${score}점이에요`, score < 200); });
      foot.replaceChildren(h('p', { class: 'gr-why', role: 'status' }, h('b', {}, head), h('span', {}, q.why)), next); next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest' });
    };
    box.replaceChildren(title, q.t === 'map' ? pin(c, q, m!, p.map!, foot, done) : q.t === 'order' ? order(c, q, foot, done) : pick(q, done), foot); if (at) title.focus({ preventScroll: true });
  }
  show(); c.stage.scrollIntoView({ block: 'start' });
}
type Done = (got: number, head: string) => void;
function pin(c: GameCtx, q: Extract<Q, { t: 'map' }>, m: GeoMap, kind: 'korea' | 'world', foot: HTMLElement, done: Done) {
  const s = svg('svg', { viewBox: `0 0 ${m.w} ${m.h}`, 'aria-hidden': 'true' }), box = h('div', { class: `gr-map is-${kind}`, tabindex: '0', role: 'application', 'aria-label': '지도. 화살표로 핀을 옮기고 엔터로 정해요' }), u = kind === 'world' ? 2.5 : 2.8;
  if (m.near) s.append(svg('path', { d: m.near, class: 'gr-near' })); s.append(svg('path', { d: m.land, class: 'gr-land' }));
  const line = svg('path', { class: 'gr-line' }), mark = (cls: string) => { const e = svg('g', { class: `gr-pin ${cls}`, visibility: 'hidden' }); e.append(svg('path', { d: 'M0 0C-3 -9 -11 -13 -11 -22A11 11 0 1 1 11 -22C11 -13 3 -9 0 0Z' }), svg('circle', { cy: -22, r: 4 })); return e; }, mine = mark('is-mine'), goal = mark('is-goal'); s.append(line, mine, goal); box.append(s);
  const go = big('여기로 정하기', 'btn btn--lg btn--block'); go.disabled = true; foot.append(go, h('p', { class: 'ark-tip' }, kind === 'world' ? '지도를 옆으로 밀어 보고, 눌러서 핀을 꽂아요' : '지도를 눌러 핀을 꽂아요. 다시 누르면 옮겨져요'));
  let x = m.w / 2, y = m.h / 2, set = false, over = false;
  const put = (e: SVGElement, px: number, py: number) => { e.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${u})`); e.setAttribute('visibility', 'visible'); };
  const move = (px: number, py: number) => { x = Math.max(0, Math.min(m.w, px)); y = Math.max(0, Math.min(m.h, py)); set = true; go.disabled = false; put(mine, x, y); };
  s.addEventListener('click', (e) => { if (over) return; const r = s.getBoundingClientRect(); move((e.clientX - r.left) * m.w / r.width, (e.clientY - r.top) * m.h / r.height); c.sfx('tap'); });
  const toView = (px: number) => { box.scrollLeft = px / m.w * box.scrollWidth - box.clientWidth / 2; };
  const settle = () => {
    if (over || !set) return; over = true; const d = km(toLonLat(m, x, y), q.at), [gx, gy] = toXY(m, q.at), got = mapScore(d, kind);
    line.setAttribute('d', `M${x} ${y}L${gx} ${gy}`); put(goal, gx, gy); toView((x + gx) / 2); if (Math.abs(x - gx) / m.w * box.scrollWidth > box.clientWidth - 40) toView(gx);
    done(got, d < (kind === 'world' ? 100 : 8) ? `${got}점, 바로 그곳이에요` : `${got}점, ${Math.round(d).toLocaleString('ko-KR')}km 떨어졌어요`);
  };
  box.addEventListener('keydown', (e) => { if (over) return; const st = e.shiftKey ? 40 : 10, d = ({ ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] } as Record<string, [number, number]>)[e.key]; if (d) { e.preventDefault(); move(x + d[0], y + d[1]); toView(x); } else if (e.key === 'Enter') { e.preventDefault(); settle(); } });
  go.addEventListener('click', settle); requestAnimationFrame(() => toView(m.w * .55)); return box;
}
function order(c: GameCtx, q: Extract<Q, { t: 'order' }>, foot: HTMLElement, done: Done) {
  const mine: string[] = [], go = big('이 순서로 정하기', 'btn btn--lg btn--block'); go.disabled = true; let over = false;
  const bs = shown(q).map((t) => { const n = h('b', { class: 'gr-no num' }), b = h('button', { type: 'button', class: 'gr-opt' }, n, h('span', {}, t)); b.addEventListener('click', () => { if (over) return; const i = mine.indexOf(t); if (i >= 0) mine.splice(i); else mine.push(t); c.sfx('tap'); paint(); }); return { t, b, n }; });
  const paint = () => { bs.forEach(({ t, b, n }) => { const i = mine.indexOf(t); n.textContent = i < 0 ? '' : String(i + 1); b.setAttribute('aria-pressed', String(i >= 0)); }); go.disabled = mine.length < 4; };
  go.addEventListener('click', () => { over = true; const got = orderScore(mine, q.a); bs.forEach(({ t, b, n }) => { const i = q.a.indexOf(t); b.classList.add(mine[i] === t ? 'is-right' : 'is-wrong'); b.disabled = true; n.textContent = String(i + 1); }); done(got, got === 100 ? '100점, 순서가 모두 맞아요' : `${got}점, 숫자가 맞는 순서예요`); });
  foot.append(go, h('p', { class: 'ark-tip' }, '차례대로 눌러요. 다시 누르면 그 뒤가 지워져요')); paint(); return h('div', { class: 'gr-opts' }, ...bs.map((x) => x.b));
}
function pick(q: Extract<Q, { t: 'pick' }>, done: Done) {
  const bs = shown(q).map((t) => { const b = h('button', { type: 'button', class: 'gr-opt is-pick' }, h('span', {}, t)); b.addEventListener('click', () => { const ok = t === q.a[0]; bs.forEach((x) => { x.disabled = true; if (x.textContent === tr(q.a[0]!)) x.classList.add('is-right'); }); if (!ok) b.classList.add('is-wrong'); done(ok ? 100 : 0, ok ? '100점, 맞았어요' : `0점, 답은 ${tr(q.a[0]!)}`); }); return b; });
  return h('div', { class: 'gr-opts' }, ...bs);
}
