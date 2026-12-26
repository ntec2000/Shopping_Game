/** 메뉴와 위젯의 그림: 이모지 글자를 선 아이콘(Lucide) 한 세트로 보인다. 게임은 그림이 곧 상품이라 3D 그림을 그대로 쓴다 */
import { h } from './dom.ts';
import { emoji3d } from './emoji3d.ts';
import { icGavel } from './icons.ts';
import type { LucideName } from './lucide.ts';

const LINE: Record<string, LucideName> = {
  '🙂': 'smile', '😊': 'sticker', '📊': 'chart-column', '📝': 'notebook-pen', '🎁': 'gift', '💬': 'message-circle', '📅': 'calendar-days', '⏰': 'alarm-clock', '🧮': 'calculator', '☀️': 'thermometer', '🎉': 'party-popper', '⏳': 'hourglass',
  '🧺': 'shopping-cart', '👥': 'users', '📖': 'book-open', '🎬': 'video', '🏪': 'store', '🤝': 'handshake', '🧾': 'file', '🧑‍🍳': 'store', '📦': 'folder-down', '🧳': 'route', '🖼️': 'images', '🎨': 'palette', '🪪': 'id-card',
  '🐾': 'turtle', '⏱️': 'timer', '📋': 'list-checks', '🎫': 'tag', '💳': 'id-card', '🗣️': 'languages', '🎤': 'mic', '🙋': 'pointer', '🛍️': 'shopping-cart', '🛒': 'shopping-cart', '📍': 'map-pin', '❤️': 'bookmark', '💮': 'check-check', '🎪': 'calendar-check',
  '📣': 'volume-2', '🔴': 'radio', '💰': 'tag', '📺': 'monitor-smartphone', '🎟️': 'send', '👛': 'id-card', '💞': 'users', '📈': 'chart-column', '🏅': 'shield', '🏆': 'trophy', '🎮': 'gamepad-2', '🏃': 'footprints', '🧩': 'puzzle', '⚡': 'flame', '🕹️': 'gamepad-2',
  '❓': 'lightbulb', '📰': 'scan-text', '🍀': 'sparkles', '🔮': 'moon', '☯️': 'moon', '🖋️': 'pen-tool', '🪙': 'history', '⭐': 'star', '💎': 'gem', '🌱': 'droplets', '🔔': 'bell', '💪': 'flame', '🌍': 'globe', '✍️': 'square-pen', '💌': 'message-circle', '💝': 'calendar-check', '🎓': 'graduation-cap', '💡': 'lightbulb', '💖': 'calendar-check', '🎯': 'check-check', '📜': 'scan-text', '📏': 'sliders-horizontal', '💵': 'chart-column', '🏛️': 'store', '🔍': 'search', '📗': 'book-open', '🌐': 'globe', '📷': 'camera', '📸': 'camera', '⏲️': 'timer', '🎵': 'music', '🎡': 'rotate-ccw-square', '🐷': 'star', '🤖': 'message-circle', '✅': 'list-checks', '🎂': 'cake', '🌷': 'sprout', '🎭': 'venetian-mask', '🫀': 'heart-pulse', '🧭': 'compass', '🔤': 'type', '🔢': 'key-round', '🌕': 'moon', '🧱': 'shield',
};
/** 목록을 처음 그릴 때 아이콘 모양 묶음을 불러오고, 칸 크기는 미리 잡아 둔다 */
export function menuIcon(e: string, size = 40, cls = ''): HTMLElement {
  const name = LINE[e]; if (!name && e !== '🔨') return emoji3d(e, size, cls);
  const box = h('span', { class: `e3d e3d--ln ${cls}`.trim(), 'aria-hidden': 'true' });
  box.style.setProperty('--ic', `${size}px`);
  if (!name) box.append(icGavel()); else void import('./lucide.ts').then((x) => box.replaceChildren(x.lucide(name))); return box;
}
/** 게임 주소면 3D 그림, 아니면 선 아이콘 */
export const itemIcon = (href: string, e: string, size?: number) => /^#\/(g|trivia|arcade)\//.test(href) ? emoji3d(e, size) : menuIcon(e, size);
