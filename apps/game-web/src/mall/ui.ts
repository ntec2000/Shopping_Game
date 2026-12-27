/** 쇼핑몰 화면이 함께 쓰는 버튼: 누르는 동안 잠그고, 안 된 까닭을 알려 준다 */
import { ApiFailure } from '../api/index.ts';
import { h, toast, withBusy } from '../ui/dom.ts';
import { showError } from '../pages/common.ts';
export const btn = (label: string, cls: string, fn: () => unknown, more: Record<string, unknown> = {}) => { const b = h('button', { type: 'button', class: `btn ${cls}`, ...more }, label); b.onclick = () => void withBusy(b, async () => { try { await fn(); } catch (e) { if (e instanceof ApiFailure || !(e instanceof Error)) showError(e); else toast(e.message, 'err'); } }); return b; };
