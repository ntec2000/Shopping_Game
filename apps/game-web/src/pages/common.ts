import { ApiFailure } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { h, toast } from '../ui/dom.ts';

export function showError(e: unknown) {
  haptic('error');
  toast(e instanceof ApiFailure ? e.message : '연결이 불안정합니다. 잠시 후 다시 시도하세요.', 'err');
}

export function loading(n = 3) {
  return h('div', { 'aria-busy': 'true', 'aria-label': '불러오는 중' }, ...Array.from({ length: n }, () => h('div', { class: 'skeleton' })));
}

export function retryView(onRetry: () => void) {
  return h('div', { class: 'empty', role: 'alert' },
    h('h2', {}, '정보를 불러오지 못했어요'),
    h('p', {}, '네트워크 연결을 확인한 뒤 다시 시도하세요.'),
    h('button', { class: 'btn', type: 'button', onclick: onRetry }, '다시 시도'));
}

/** 가벼운 1초 틱 (화면이 보일 때만). */
export function everySecond(fn: () => void) {
  const id = window.setInterval(() => { if (!document.hidden) fn(); }, 1000);
  return () => clearInterval(id);
}

export const thumb = (label: string, hue: number, cls = 'thumb') => {
  const el = h('div', { class: cls, 'aria-hidden': 'true' }, label);
  el.style.background = `linear-gradient(140deg, hsl(${hue} 70% 58%), hsl(${(hue + 40) % 360} 65% 46%))`;
  return el;
};
