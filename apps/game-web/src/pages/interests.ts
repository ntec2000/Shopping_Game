import { h, toast } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { TALK } from '../talk/flag.ts';
import { kstDay } from '../farm/farm.ts';
import { HABIT_LATER, INTERESTS, habitsToday, loadInterests, quizFor, saveInterests, toggleHabit, type Interest } from '../interests/interests.ts';

const QUIZ_NAME: Record<string, string> = { ai: 'AI·디지털 상식', economy: '경제 상식', discount: '할인 계산', currency: '화폐', body: '인체', food: '세계 음식', sports: '스포츠', it: 'IT 용어', science: '과학', english: '영어 단어', movie: '영화와 감독', book: '책과 작가', ktravel: '국내 여행' };

/** 관심사 고르기 + 맞춤 추천 (미리보기: 기기에만 저장, 습관 체크는 포인트 없음) */
export function interestsPage(): Page {
  let sel = loadInterests();
  const el = h('div', {});
  function render() {
    const day = kstDay(), done = habitsToday(day);
    const chips = h('div', { class: 'int-pick', role: 'group', 'aria-label': '관심사 (여러 개 고를 수 있어요)' }, ...INTERESTS.map((d) => {
      const on = sel.includes(d.id);
      return h('button', { type: 'button', class: `int-chip${on ? ' is-on' : ''}`, 'aria-pressed': String(on), onclick: () => { sel = on ? sel.filter((x) => x !== d.id) : [...sel, d.id as Interest]; saveInterests(sel); render(); } },
        h('span', { class: 'int-chip__icon', 'aria-hidden': 'true' }, d.icon), h('b', {}, d.name), h('small', {}, d.desc));
    }));
    const picked = INTERESTS.filter((d) => sel.includes(d.id));
    el.replaceChildren(h('div', {},
      h('section', { class: 'sheet', 'aria-labelledby': 'int-h' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'int-h' }, '내 관심사'), h('span', { class: 'pill' }, '미리보기')),
        h('p', { class: 'muted' }, '고른 관심사에 맞춰 퀴즈·미션·소식을 먼저 보여 드려요. 이 기기에만 저장돼요.'), chips),
      picked.length ? h('section', { class: 'sheet', 'aria-labelledby': 'int-q' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'int-q' }, '나를 위한 퀴즈')),
        h('div', { class: 'funrow' }, ...quizFor(sel).slice(0, 8).map((id) => h('a', { class: 'funrow__tile', href: `#/trivia/${id}` }, h('span', { 'aria-hidden': 'true' }, '🧠'), h('b', {}, QUIZ_NAME[id] ?? id), h('small', {}, '맞히면 20P'))))) : null,
      picked.length ? h('section', { class: 'sheet', 'aria-labelledby': 'int-m' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'int-m' }, '오늘의 습관 체크'), h('span', { class: 'muted num' }, `${done.length}개 완료`)),
        h('ul', { class: 'int-habits' }, ...picked.flatMap((d) => d.habits.map((n) => {
          const on = done.includes(n);
          return h('li', {}, h('button', { type: 'button', class: `int-habit${on ? ' is-on' : ''}`, 'aria-pressed': String(on), onclick: () => { toggleHabit(day, n); if (!on) toast('잘했어요!'); render(); } }, h('span', { 'aria-hidden': 'true' }, on ? '✅' : '⬜'), ` ${d.icon} ${n}`));
        }))),
        h('p', { class: 'muted' }, `정식 연결 때 추가 후보: ${HABIT_LATER.join(', ')}`)) : null,
      h('p', { class: 'notice' }, '습관 체크는 스스로 기록하는 용도라 포인트를 주지 않아요. 관심사는 서버로 보내지 않아요.')));
  }
  render();
  const root = h('div', {}); // 톡에서는 취미 고르기와 맞춤 소식을 위에 둔다
  if (TALK) void Promise.all([import('../talk/likes-ui.ts'), import('../talk/session.ts')]).then(([x, s]) => { s.restore(); if (s.client) root.prepend(x.likesBox()); }).catch(() => {});
  root.append(el);
  return { title: '내 관심사', el: root };
}
