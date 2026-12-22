/** 음악(#/music): 저작권이 풀린 연주곡, 앱이 그 자리에서 만드는 곡, 자연 소리. 다른 화면으로 가도 계속 나온다.
 *  연주곡은 누를 때만 받는다. 끄기 타이머는 마지막 1분 동안 서서히 작아진다 */
import '../club.css';
import '../own.css';
import { h, set, toast, tr } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { now, play, repeatMode, setQueue, setVolume, SONGS, stop, TRACKS, volume, type Repeat } from '../ui/music.ts';
import { NATURE, natureVolume, playingNature, setNatureVolume, sleepIn, sleepLeft, stopNature, toggleNature, type Nature } from '../ui/nature.ts';

const LIKES = 'kkb-music-likes', LIC: Record<string, string> = { cc0: 'CC0', by: 'CC BY', pd: '퍼블릭 도메인' };
const likes = (): string[] => { try { const v = JSON.parse(localStorage.getItem(LIKES) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } };
type Tab = 'song' | 'made' | 'nature';

export function musicPage(): Page {
  let tab: Tab = 'song', cat = '전체';
  const box = h('div', { class: 'club mr' }), cats = ['전체', '좋아요', ...new Set(Object.values(SONGS).map((x) => x.cat))];
  const fail = () => toast('이 브라우저에서는 소리를 낼 수 없어요.', 'err');
  const shown = () => Object.entries(SONGS).filter(([id, x]) => cat === '전체' || (cat === '좋아요' ? likes().includes(id) : x.cat === cat)).map(([id]) => id);
  const start = (id: string) => { if (SONGS[id]) setQueue(shown()); void play(id).catch(fail); };
  const range = (label: string, v: number, on: (n: number) => void) => { const r = h('input', { type: 'range', min: 0, max: 100, value: Math.round(v * 100), 'aria-label': tr(label) }) as HTMLInputElement; r.oninput = () => on(Number(r.value) / 100); return h('label', {}, label, r); };
  const dark = () => { const o = h('button', { type: 'button', class: 'mu-dark', 'aria-label': tr('어두운 화면 끝내기') }, h('span', {}, tr('눌러서 돌아가기'))); o.onclick = () => o.remove(); document.body.append(o); };
  const draw = () => {
    const playingSong = now(), left = sleepLeft();
    const bar = h('div', { class: 'mu-now' }, h('b', {}, playingSong ? (SONGS[playingSong]?.n ?? TRACKS[playingSong]?.name ?? '') : tr('듣는 곡 없음')),
      playingSong ? h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: () => { stop(); } }, '멈추기') : null,
      h('select', { class: 'inp', 'aria-label': tr('이어 듣기 방식'), onchange: (e: Event) => setQueue(shown(), (e.target as HTMLSelectElement).value as Repeat) }, ...([['all', '이어 듣기'], ['one', '한 곡 반복'], ['shuffle', '섞어 듣기']] as const).map(([v, t]) => h('option', { value: v, selected: repeatMode() === v }, t))));
    const timer = h('select', { class: 'inp', 'aria-label': tr('끄기 타이머'), onchange: (e: Event) => sleepIn(Number((e.target as HTMLSelectElement).value)) }, ...[[0, left ? `${tr('남은 시간')} ${Math.ceil(left / 60_000)}${tr('분')}` : '끄기 타이머 없음'], [15, '15분 뒤 끄기'], [30, '30분 뒤 끄기'], [60, '60분 뒤 끄기']].map(([n, t]) => h('option', { value: n }, t)));
    const tabs = h('div', { class: 'clk-tabs', role: 'tablist' }, ...([['song', '연주곡'], ['made', '앱이 만든 곡'], ['nature', '자연 소리']] as const).map(([k, t]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; draw(); } }, t)));
    let body: HTMLElement;
    if (tab === 'song') {
      const liked = likes();
      body = h('div', { class: 'mr' }, h('div', { class: 'mu-cats' }, ...cats.map((c) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(c === cat), onclick: () => { cat = c; draw(); } }, c))),
        h('ul', { class: 'mu' }, ...shown().map((id) => { const x = SONGS[id]!, mine = liked.includes(id); return h('li', { class: 'mu-song' },
          h('button', { type: 'button', 'aria-pressed': String(now() === id), onclick: () => now() === id ? stop() : start(id) }, h('i', { 'aria-hidden': 'true' }, now() === id ? '■' : '▶'), h('span', {}, h('b', {}, x.n), h('small', {}, `${x.by} · ${tr(x.cat)} · ${tr(LIC[x.lic] ?? x.lic)}`))),
          h('button', { type: 'button', class: 'icon-btn', 'aria-pressed': String(mine), 'aria-label': tr(mine ? '좋아요 취소' : '좋아요'), onclick: () => { localStorage.setItem(LIKES, JSON.stringify(mine ? liked.filter((y) => y !== id) : [...liked, id])); draw(); } }, mine ? '♥' : '♡'),
          h('a', { class: 'mu-src', href: x.src, target: '_blank', rel: 'noopener noreferrer' }, '출처')); })),
        shown().length ? null : h('p', { class: 'muted' }, '좋아요 한 곡이 없어요.'));
    } else if (tab === 'made') {
      body = h('ul', { class: 'mu' }, ...Object.entries(TRACKS).map(([id, t]) => h('li', {}, h('button', { type: 'button', 'aria-pressed': String(now() === id), onclick: () => now() === id ? stop() : void play(id).catch(fail) }, h('i', { 'aria-hidden': 'true' }, now() === id ? '■' : '▶'), h('span', {}, h('b', {}, t.name), h('small', {}, t.note))))));
    } else {
      const on = playingNature();
      body = h('div', { class: 'mr' }, h('p', { class: 'muted' }, '음악과 함께 겹쳐 틀 수 있어요. 여러 개를 함께 켜도 돼요.'),
        h('ul', { class: 'mu' }, ...(Object.keys(NATURE) as Nature[]).map((k) => h('li', {}, h('button', { type: 'button', 'aria-pressed': String(on.includes(k)), onclick: () => void toggleNature(k).catch(fail) }, h('i', { 'aria-hidden': 'true' }, on.includes(k) ? '■' : '▶'), h('span', {}, h('b', {}, NATURE[k])))))),
        on.length ? h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: stopNature }, '자연 소리 모두 끄기') : null);
    }
    set(box, bar, tabs, body, timer, range('음악 소리 크기', volume(), setVolume), range('자연 소리 크기', natureVolume(), setNatureVolume),
      h('button', { type: 'button', class: 'btn btn--line btn--block', onclick: dark }, '어두운 화면으로'),
      h('p', { class: 'bd-note' }, '연주곡은 저작권이 끝났거나(퍼블릭 도메인·CC0) 출처를 밝히면 쓸 수 있는(CC BY) 곡만 담았어요. 누를 때만 받아요. 앱이 만든 곡과 자연 소리는 데이터를 쓰지 않아요.'));
  };
  addEventListener('kkb-music', draw); draw();
  return { title: '음악', el: box, dispose: () => removeEventListener('kkb-music', draw) };
}
