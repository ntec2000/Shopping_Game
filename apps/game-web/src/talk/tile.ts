/** 작은 기능 칸: 선 아이콘 하나와 짧은 이름. 더하기 메뉴와 작은 앱 공유가 함께 쓴다(모양은 plus-menu.css) */
import { h, toast } from '../ui/dom.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';

export const run = (go: () => unknown) => void Promise.resolve().then(go).catch(async (e: unknown) => toast((await import('./session.ts')).message(e), 'err'));
export const tile = (icon: LucideName, label: string, go: () => unknown) => h('button', { type: 'button', class: 'pm-tile', onclick: () => run(go) }, lucide(icon), h('span', {}, label));
export const tiles = (...x: (HTMLElement | null)[]) => h('div', { class: 'pm-tiles' }, ...x);
