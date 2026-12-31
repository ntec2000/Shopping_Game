/**
 * 그래픽 좋은 공개 게임(오픈 소스). 게임마다 public/open-games/<id>.html 한 파일이고, '게임 시작'을 누를 때만 내려받는다.
 * 남이 만든 코드라 앱과 완전히 떨어진 칸(sandbox iframe)에서 돌린다: 앱의 저장소·로그인에 닿지 못하고, 파일 안의 CSP가 바깥 연결을 모두 막는다.
 * 목록(open-list.ts)·파일·그림은 scripts/open-games/pack.mjs가 만든다. 출처와 라이선스는 docs/OPEN-SOURCE-GAMES.md.
 */
import '../open-games.css';
import { h, toast, tr } from '../ui/dom.ts';
import { holdBack } from '../ui/back.ts';
import type { GameCtx, GameDef } from './kit.ts';
import { LIST, type OpenGame } from './open-list.ts';
import { setSfx, sfxOn } from '../ui/sfx.ts';
import { play, type GameSfx } from '../ui/sfx-game.ts';
import { beat, type Style } from '../ui/sfx-beat.ts';
import { cleanSave, parseSave } from './open-save.ts';

/** 공개 게임은 끝나는 신호가 없어, 1분 넘게 놀고 닫으면 한 판으로 센다 */
const ONE_PLAY = 60_000;
const key = (id: string) => `kkb-og-${id}`;
const load = (id: string) => { try { return parseSave(localStorage.getItem(key(id))); } catch { return {}; } };
/** 소리를 만들지 않은 게임이 부탁할 수 있는 효과음(games.json의 cue) */
const ASK = new Set<GameSfx>(['tap', 'coin', 'win', 'lose', 'popup', 'hit', 'boom', 'combo', 'whoosh', 'go', 'wood', 'metal', 'glass', 'laser', 'jump', 'power']);
/** 원작에 음악이 있거나 소리가 끊이지 않아 장단을 얹지 않는 게임(소리를 재서 고름) */
const OWN = new Set(['ogstardust', 'ogafterglow', 'ogtank', 'ogglasshouse', 'oggems', 'ogfishing', 'ogblockychum', 'ogsaltroad', 'ogsunny', 'ogclimber', 'ogmoth', 'oglastspark']);
const TAG_BEAT: Record<string, Style> = { 레이싱: 'race', 스포츠: 'sport', 액션: 'chase', 모험: 'chase', 전략: 'fight', 퍼즐: 'bounce' };
const BEAT: Record<string, Style> = { ognova: 'fight', ogcrown: 'fight', ogaether: 'fight', ogcurverun: 'race', ogsurf: 'race', ogskyline: 'race', ogpinball: 'fight', ogcatapult: 'fight', ogcozyroom: 'think', ogvantage: 'think', ogsanctuary: 'think', ogcube: 'think' };
/** 그림은 휴대폰에 오래 저장되니, 바뀌면 새로 받도록 판 번호(v)를 붙인다 */
const pic = (g: OpenGame) => `open-games/${g.id}.webp?v=${g.v}`;
const how = (g: OpenGame) => h('ul', { class: 'og-how' }, ...g.how.map((t) => h('li', {}, h('span', {}, t))));

function openGame(g: OpenGame, c: GameCtx) {
  if (document.querySelector('.og-play')) return; // 두 번 눌러도 한 판만 연다
  const src = `open-games/${g.id}.html?v=${g.v}`;
  const frame = h('iframe', { title: g.name, sandbox: 'allow-scripts', allow: 'autoplay; gyroscope; accelerometer; gamepad', name: JSON.stringify({ save: load(g.id), mute: !sfxOn() }), src });
  const wait = h('p', { class: 'og-wait', role: 'status' }, h('img', { src: pic(g), alt: '' }), h('span', {}, `불러오는 중… (${g.mb}MB)`));
  const help = h('div', { class: 'og-help', role: 'dialog', 'aria-label': '게임 방법', hidden: true }, h('h2', {}, g.name), how(g), h('button', { class: 'btn btn--block btn--lg', type: 'button', onclick: () => { help.hidden = true; frame.focus(); } }, '계속하기'));
  let mute = !sfxOn(), closed = false, timer = 0, on = 0, since = performance.now();
  const drum = beat(BEAT[g.id] ?? TAG_BEAT[g.tag]), soundText = () => (mute ? '소리 켜기' : '소리 끄기');
  const sound = h('button', { type: 'button', 'aria-pressed': String(mute), onclick: () => { mute = !mute; if (mute) drum.stop(); else if (!sfxOn()) { setSfx(true); document.dispatchEvent(new Event('kkb-sfx')); } sound.textContent = tr(soundText()); sound.setAttribute('aria-pressed', String(mute)); frame.contentWindow?.postMessage({ kkb: 1, t: 'mute', on: mute }, '*'); } }, soundText());
  const end = h('button', { class: 'og-bar__end', type: 'button', onclick: () => history.back() }, '끝내기');
  const box = h('div', { class: `og-play${g.land ? ' is-land' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': g.name },
    h('div', { class: 'og-bar' }, h('b', {}, g.name), h('button', { type: 'button', onclick: () => { help.hidden = !help.hidden; } }, '방법'), sound, end), h('div', { class: 'og-box' }, frame, wait, help));
  // 막히거나 파일이 없으면 빈 칸 대신 알린다. 브라우저는 막힌 칸에도 load를 보내므로 따로 확인한다
  let bad = false; const fail = () => { if (closed) return; bad = true; clearTimeout(timer); frame.remove(); sound.remove(); if (!wait.isConnected) box.lastElementChild!.append(wait); wait.lastChild!.textContent = tr('이 게임은 업데이트 중이에요. 다른 게임을 먼저 즐겨 주세요.'); };
  const blocked = (e: SecurityPolicyViolationEvent) => { if (e.effectiveDirective === 'frame-src') fail(); };
  document.addEventListener('securitypolicyviolation', blocked); void fetch(src, { method: 'HEAD' }).then((r) => { if (r.status === 404 || r.status === 403) fail(); }, () => { /* 인터넷이 끊긴 때는 저장된 게임이 열릴 수 있다 */ });
  const ready = () => { if (bad || closed) return; wait.remove(); clearTimeout(timer); frame.focus(); };
  timer = window.setTimeout(() => { if (!closed) wait.lastChild!.textContent = '인터넷이 느려요. 조금만 더 기다려 주세요.'; }, 15_000);
  frame.addEventListener('load', () => { window.setTimeout(ready, 300); });
  const msg = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow || typeof e.data !== 'object' || e.data?.kkb !== 1) return;
    if (e.data.t === 'save') { const s = cleanSave(e.data.data); if (s) try { localStorage.setItem(key(g.id), s); } catch { /* 저장 공간이 없어도 게임은 계속한다 */ } }
    else if (e.data.t === 'say' && typeof e.data.text === 'string') toast(e.data.text.slice(0, 80));
    else if (mute) return;
    else if (e.data.t === 'sfx' && ASK.has(e.data.k)) play(e.data.k);
    else if (e.data.t === 'touch') { if (e.data.own || OWN.has(g.id)) drum.touch(); else drum.start(); if (e.data.hot === true) drum.heat(.06); }
    else if (e.data.t === 'beat') { if (e.data.on === true) drum.start(); else drum.stop(); }
  };
  const vis = () => { if (document.hidden) { on += performance.now() - since; since = Infinity; } else since = performance.now(); };
  const close = () => {
    if (closed) return; closed = true; clearTimeout(timer); drum.stop();
    window.removeEventListener('message', msg); document.removeEventListener('securitypolicyviolation', blocked); off(); document.removeEventListener('visibilitychange', vis);
    box.remove(); document.documentElement.style.overflow = '';
    if (since !== Infinity) on += performance.now() - since;
    if (on >= ONE_PLAY) void import('../ui/earn.ts').then((e) => e.earn('game', undefined, g.id)).catch(() => {});
  };
  window.addEventListener('message', msg); document.addEventListener('visibilitychange', vis);
  const off = holdBack(close); // 휴대폰의 뒤로 가기로도 닫힌다
  document.documentElement.style.overflow = 'hidden'; document.body.append(box); c.onDispose(close);
}

export const OPEN: GameDef[] = LIST.map((g) => ({
  id: g.id, cat: 'open', name: g.name, desc: g.desc, art: 'game', unit: '점', better: 'high', tag: g.tag, thumb: pic(g),
  credit: `${g.by} (${g.license}) · 라이선스 전문은 open-games/${g.id}.txt`,
  run: (c) => { c.stage.append(h('div', { class: 'og-start' }, h('img', { class: 'og-start__pic', src: pic(g), alt: `${g.name} 게임 화면` }),
    g.land ? h('p', { class: 'lx-fine' }, '가로로 하는 게임이에요. 휴대폰을 옆으로 돌려 주세요.') : null,
    h('button', { class: 'btn btn--block btn--lg', type: 'button', onclick: () => openGame(g, c) }, `게임 시작 (${g.mb}MB)`), how(g))); },
}));
export const OPEN_TAGS = [...new Set(LIST.map((g) => g.tag))];
