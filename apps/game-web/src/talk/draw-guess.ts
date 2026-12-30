/** 그림 맞히기: 한 사람이 그려 올리면 방 사람들이 채팅으로 답을 쓴다. 새 서버 없이 톡 메시지 하나로 오간다 */
import { h, raw, set, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { play } from '../ui/sfx-game.ts';
import { actBtn, txnId } from './session.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';
import { DRAW, encode, firstRight, hashOf, readDraw, WORDS, type Pt } from './kit/draw.ts';

const MINE = 'kkb-draw-mine'; // 내가 낸 문제의 답(이 기기에만)
const mine = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(MINE) ?? '{}') as Record<string, string>; } catch { return {}; } };
const rid = (n: number) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, n * 2); };
const ink = () => getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || 'black';
function paintLines(cv: HTMLCanvasElement, strokes: readonly (readonly Pt[])[], upTo = Infinity) {
  const g = cv.getContext('2d')!, w = cv.width, hh = cv.height; g.clearRect(0, 0, w, hh); g.strokeStyle = ink(); g.lineWidth = Math.max(3, w / 90); g.lineCap = g.lineJoin = 'round';
  let left = upTo;
  for (const s of strokes) { if (left <= 0) break; g.beginPath(); s.slice(0, left).forEach(([x, y], i) => (i ? g.lineTo(x * w, y * hh) : g.moveTo(x * w, y * hh))); if (s.length === 1) g.lineTo(s[0]![0] * w + 0.1, s[0]![1] * hh); g.stroke(); left -= s.length; }
}

export function openDraw(c: MatrixClient, roomId: string) {
  let word = WORDS[Math.floor(Math.random() * WORDS.length)]!; const strokes: Pt[][] = [];
  const cv = h('canvas', { class: 'dg-pad', width: 600, height: 600, 'aria-label': '그림판' }) as HTMLCanvasElement, label = h('b', {}, word), sub = h('small', { class: 'muted' }), paintSub = () => { const t = tr(word); sub.textContent = t !== word ? ` (${t})` : ''; }; paintSub();
  const at = (e: PointerEvent): Pt => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); strokes.push([at(e)]); paintLines(cv, strokes); });
  cv.addEventListener('pointermove', (e) => { const s = strokes.at(-1); if (!s || !cv.hasPointerCapture(e.pointerId)) return; const p = at(e), q = s.at(-1)!; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.006) { s.push(p); paintLines(cv, strokes); } });
  const m = openModal(h('div', { class: 'sheet talk-ask dg' }, h('h2', {}, '그림 맞히기'), h('p', {}, tr('그릴 낱말: '), label, sub, ' ', h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: () => { word = WORDS[Math.floor(Math.random() * WORDS.length)]!; label.textContent = word; paintSub(); } }, '다른 낱말')),
    h('p', { class: 'muted' }, '글자나 숫자는 쓰지 말고 그림으로만 그려요. 방 사람들이 채팅으로 답을 쓰면 맞힌 사람이 카드에 떠요.'), cv,
    h('div', { class: 'ml-qty' }, h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: () => { strokes.pop(); paintLines(cv, strokes); } }, '한 획 지우기'), h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: () => { strokes.length = 0; paintLines(cv, strokes); } }, '모두 지우기')),
    actBtn('문제 내기', 'btn--block', async () => {
      if (strokes.flat().length < 5) throw new Error(tr('조금 더 그려 주세요.'));
      const id = rid(8), salt = rid(8), v = { id, strokes: encode(strokes), n: [...word].length, hash: await hashOf(salt, word), salt };
      await c.event(roomId, 'm.room.message', { msgtype: 'm.text', body: `🎨 ${tr('그림 맞히기')}: ${tr('{0}글자').replace('{0}', String(v.n))}`, [DRAW]: v }, txnId());
      localStorage.setItem(MINE, JSON.stringify({ ...Object.fromEntries(Object.entries(mine()).slice(-50)), [id]: word })); m.close(); play('popup');
    })), { label: '그림 맞히기' });
  paintLines(cv, strokes);
}

/** 대화 속 문제 카드: 그림을 다시 그려 보여 주고, 처음 맞힌 사람을 띄운다 */
export function drawCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  const d = m.deleted ? null : readDraw(m.content?.[DRAW]); if (!d) return null;
  const cv = h('canvas', { class: 'dg-view', width: 360, height: 360, 'aria-label': tr('그림 맞히기 문제 그림') }) as HTMLCanvasElement, who = h('p', { class: 'dg-who', role: 'status' }), me = c.session.userId, ans = m.sender === me ? mine()[d.id] : undefined;
  const total = d.strokes.flat().length; let k = 0;
  const step = () => { k = Math.min(total, k + Math.ceil(total / 40)); paintLines(cv, d.strokes, k); if (k < total && cv.isConnected) requestAnimationFrame(step); };
  const replay = () => { k = 0; requestAnimationFrame(step); };
  requestAnimationFrame(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? paintLines(cv, d.strokes) : replay()));
  void firstRight(d, m.sender, m.ts, r.msgs.filter((x) => !x.deleted && !x.content?.[DRAW]).map((x) => ({ sender: x.sender, ts: x.ts, body: x.body }))).then((w) => {
    const line = w ? `🎉 ${tr('{0}님이 맞혔어요').replace('{0}', (r.members[w.sender]?.name ?? w.sender).slice(0, 30))}` : ans ? tr('아직 아무도 못 맞혔어요') : tr('채팅으로 답을 한국어로 써 보세요. {0}글자예요.').replace('{0}', String(d.n));
    set(who, raw(ans ? `${line} · ${tr('답')}: ${ans}` : line));
  });
  return h('section', { class: 'room-plus-card dg-card' }, h('h3', {}, `🎨 ${tr('그림 맞히기')}`), cv, who, h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: replay }, '다시 보기'));
}
