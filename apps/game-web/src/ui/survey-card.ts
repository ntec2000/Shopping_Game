/** 앱 안 설문 카드(스위치 surveyplus): 관리자가 고른 설문을 홈·쇼핑·게임 화면 아래에 하루 한 번 작게 보인다. 하던 일을 막지 않고, 닫은 설문은 다시 보이지 않는다 */
import '../survey.css';
import { h, raw } from './dom.ts';
import { lucide } from './lucide.ts';
import { modalOpen } from './modal.ts';
import { kstDay } from '../config.ts';
import { readSeen, spotOf } from './survey-seen.ts';
import { api } from '../api/index.ts';

const KEY = 'kkb-survey-card', WAIT = 4000;
let turn = 0;
export async function offerSurvey() {
  const my = ++turn; document.querySelector('.su-float')?.remove();
  const at = spotOf(location.hash), day = kstDay(Date.now()), seen = readSeen(() => localStorage.getItem(KEY)); if (!at || !seen || seen.day === day) return;
  await new Promise((ok) => setTimeout(ok, WAIT)); if (my !== turn || modalOpen()) return;
  const { survey: s } = await api.raw<{ survey: { id: string; title: string; asks: number } | null }>('GET', `/v1/surveys/now?at=${at}`);
  if (!s || !/^[0-9a-f]{12}$/.test(s.id) || seen.ids.includes(s.id) || my !== turn || modalOpen()) return;
  try { localStorage.setItem(KEY, JSON.stringify({ day, ids: [...seen.ids, s.id] })); } catch { return; }
  const el = h('section', { class: 'su-float', 'aria-label': '설문' }, h('div', {}, h('small', {}, `설문 · 질문 ${s.asks}개`), h('b', {}, raw(s.title))),
    h('button', { type: 'button', class: 'btn btn--sm', onclick: () => { el.remove(); void import('../talk/open-survey.ts').then((x) => x.openSurvey(s.id)); } }, '답하기'),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': '닫기', onclick: () => el.remove() }, lucide('x')));
  document.body.append(el);
}
