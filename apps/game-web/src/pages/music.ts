/** 음악(#/music): 앱이 그 자리에서 만들어 내는 곡들. 다른 화면으로 가도 계속 나온다 */
import '../club.css';
import '../own.css';
import { h, toast } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { now, play, setVolume, stop, TRACKS, volume } from '../ui/music.ts';

export function musicPage(): Page {
  const list = h('ul', { class: 'mu' }), off = h('select', { class: 'inp', 'aria-label': '저절로 끄기' }, ...[[0, '계속 듣기'], [15, '15분 뒤 끄기'], [30, '30분 뒤 끄기'], [60, '한 시간 뒤 끄기']].map(([n, t]) => h('option', { value: n }, t)));
  const loud = h('input', { type: 'range', min: 0, max: 100, value: Math.round(volume() * 100), 'aria-label': '소리 크기', oninput: () => setVolume(Number(loud.value) / 100) });
  const start = (id: string) => void play(id, Number(off.value)).catch(() => toast('이 브라우저에서는 소리를 낼 수 없어요.', 'err'));
  const draw = () => list.replaceChildren(...Object.entries(TRACKS).map(([id, t]) => h('li', {}, h('button', { type: 'button', 'aria-pressed': String(now() === id), onclick: () => now() === id ? stop() : start(id) }, h('i', { 'aria-hidden': 'true' }, now() === id ? '■' : '▶'), h('span', {}, h('b', {}, t.name), h('small', {}, t.note))))));
  off.onchange = () => { if (now()) start(now()); }; addEventListener('kkb-music', draw); draw();
  return { title: '음악', el: h('div', { class: 'club mr' }, list, off, h('label', {}, '소리 크기', loud), h('p', { class: 'bd-note' }, '모두 이 앱이 직접 만든 소리라 저작권 걱정이 없고 데이터도 쓰지 않아요.')), dispose: () => removeEventListener('kkb-music', draw) };
}
