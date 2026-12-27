/** 공감 고르기: 자주 쓴 것, 갈래별 전체. 대화와 글이 함께 쓴다 */
import { h, raw, set, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';

const GROUPS: [string, string][] = [
  ['마음', '❤️ 🧡 💛 💚 💙 💜 🩷 🤍 💕 💖 💘 💯 🔥 ✨ ⭐ 🎉'], ['얼굴', '😆 😂 🥹 😍 🥰 😘 😎 🤩 🥳 🤔 😮 😱 🥺 😢 😭 😡 😴 🤗 🫡 🙄 😅 🤭 🤯 😇'],
  ['손짓', '👍 👎 👏 🙌 🙏 💪 👌 ✌️ 🤞 🤝 👋 🫶 👀 ✅ ❌ ❓'], ['동물', '🐶 🐱 🐰 🐻 🐼 🐯 🦁 🐷 🐸 🐵 🐔 🐧 🦄 🐢'], ['먹을 것', '🍰 🎂 🍗 🍕 🍔 🍜 🍣 🍓 🍎 ☕ 🍺 🍿'], ['축하와 놀이', '🎁 🏆 🥇 🎈 🎵 ⚽ 🎮 🚀 🌈 🌸 🍀 ☀️'],
];
export const ALL_FEELS = new Set(GROUPS.flatMap(([, x]) => x.split(' ')));
const KEY = 'kkb-feels';
export const recentFeels = (): string[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && ALL_FEELS.has(x)).slice(0, 8) : []; } catch { return []; } };
export const usedFeel = (k: string) => { if (ALL_FEELS.has(k)) try { localStorage.setItem(KEY, JSON.stringify([k, ...recentFeels().filter((x) => x !== k)].slice(0, 8))); } catch { /* 이번만 */ } };
/** mine: 이미 누른 공감, who: 누가 무엇을 눌렀는지 */
export function pickFeel(mine: readonly string[], who: readonly { key: string; names: readonly string[] }[], done: (key: string) => Promise<unknown>) {
  const grid = (list: readonly string[]) => h('div', { class: 'feel-grid' }, ...list.map((k) => h('button', { type: 'button', 'aria-label': `${tr('공감')} ${k}`, 'aria-pressed': String(mine.includes(k)), onclick: () => { m.close(); usedFeel(k); void done(k); } }, raw(k))));
  const body = h('div'), names = ['자주 쓴 것', ...GROUPS.map(([n]) => n)], recent = recentFeels(); let tab = recent.length ? 0 : 1;
  const tabs = h('div', { class: 'feel-tabs', role: 'tablist' }), draw = () => { set(tabs, ...names.map((n, i) => i || recent.length ? h('button', { type: 'button', role: 'tab', 'aria-selected': String(i === tab), onclick: () => { tab = i; draw(); } }, n) : null)); set(body, grid(tab ? GROUPS[tab - 1]![1].split(' ') : recent)); };
  const m = openModal(h('div', { class: 'sheet feel' }, h('h2', {}, '공감'), tabs, body, who.length ? h('ul', { class: 'feel-who' }, ...who.map((x) => h('li', {}, h('b', {}, raw(`${x.key} ${x.names.length}`)), h('span', {}, raw(x.names.slice(0, 30).join(', ')))))) : null), { label: '공감' }); draw();
}
