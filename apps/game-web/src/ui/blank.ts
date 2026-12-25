/** 빈 화면 한 가지 모양: 그림 하나, 한 줄 제목, 한 줄 설명, 다음에 할 일. 찾거나 거른 결과가 비었으면 clearBtn으로 바로 풀 수 있게 한다 */
import { h, raw, tr, type Child } from './dom.ts';

/** 두 문장짜리 안내는 앞 문장을 제목, 나머지를 설명으로 나눈다(번역은 통째로 하고 나서) */
export const twoLines = (s: string): [string, string] => { const m = /^(.+?(?:[.!?](?=\s)|[。！？।]))\s*(\S.*)$/s.exec(s); return m ? [m[1]!, m[2]!] : [s, '']; };

export const blank = (icon: (() => SVGElement) | null, title: string, note = '', ...acts: Child[]) => {
  const todo = acts.filter((x) => !!x), [top, rest] = note ? [tr(title), tr(note)] : twoLines(tr(title));
  return h('div', { class: 'empty blank', role: 'status' }, icon ? h('span', { class: 'blank__i' }, icon()) : null, h('p', { class: 'blank__t' }, raw(top)), rest ? h('p', {}, raw(rest)) : null,
    todo.length ? h('div', { class: 'blank__a' }, ...todo) : null);
};
export const clearBtn = (run: () => void, label = '조건 지우기') => h('button', { type: 'button', class: 'btn btn--ghost', onclick: run }, label);
