/** 오늘의 포인트: 서버가 한국 날짜마다 정해 모두에게 같은 값을 준다(docs/API-TODAY-POINTS.md).
 * 화면은 받은 값만 보여 주고, 서버가 모르면 아무것도 보이지 않는다. 보이는 값과 실제 적립이 달라지면 안 되기 때문 */
import { api } from '../api/index.ts';
import { fmtNum, h } from './dom.ts';
import { featureOn, loadFeatures } from './features.ts';

import { kstDay, readToday, type Today } from './today-data.ts';

let got: Promise<Today | null> | null = null, at = '';
/** 하루에 한 번 받는다. 날짜가 바뀌면 다시 묻는다 */
export function today(): Promise<Today | null> {
  if (at !== kstDay()) { at = kstDay(); got = null; }
  return got ??= loadFeatures().then(() => featureOn('todaypoints') ? api.raw<unknown>('GET', '/v1/today-points').then(readToday) : null).catch(() => { got = null; return null; });
}
/** '오늘 ○○P' 배지. 값이 오기 전과 없을 때는 숨어 있다 */
export function todayBadge(id: string) {
  const b = h('span', { class: 'k-today num', hidden: true });
  void today().then((t) => { const r = t?.rows.find((x) => x.id === id); if (!r) return; b.textContent = r.hot ? `오늘 높음 ${fmtNum(r.points)}P` : `오늘 ${fmtNum(r.points)}P`; b.classList.toggle('is-hot', r.hot); b.hidden = false; });
  return b;
}
/** 높은 포인트를 맨 앞으로 옮긴다. 각 칸은 data-today에 아이디를 둔다 */
export function hotFirst<T extends HTMLElement>(box: T): T {
  void today().then((t) => { const hot = new Set(t?.rows.filter((r) => r.hot).map((r) => r.id)); if (!hot.size) return; box.prepend(...[...box.children].filter((c) => hot.has((c as HTMLElement).dataset.today ?? ''))); });
  return box;
}
