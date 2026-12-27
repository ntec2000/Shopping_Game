/** 경로 표시(브레드크럼): 단계가 셋 이상인 깊은 화면(관리자)에만 쓴다. 마지막은 지금 화면이라 누를 수 없다 */
import { h } from './dom.ts';

export const crumbs = (path: readonly (readonly [name: string, go?: () => unknown])[]) => h('nav', { class: 'crumbs', 'aria-label': '현재 위치' }, h('ol', {}, ...path.map(([name, go], i) =>
  h('li', i === path.length - 1 ? { 'aria-current': 'page' } : {}, go ? h('button', { type: 'button', onclick: () => void go() }, name) : h('span', {}, name)))));
