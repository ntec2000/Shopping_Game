/** 대화방 안의 AI: 묻기, 내 글 다듬기, 번역, 답장 초안. 고른 글만 보내고 결과는 입력창에만 넣는다(보내기는 회원이 누른다). 비밀 대화에서는 열리지 않는다 */
import '../ai.css';
import { h, raw, set, tr } from '../ui/dom.ts';
import { earn } from '../ui/earn.ts';
import { openModal } from '../ui/modal.ts';
import { action, field } from '../pages/club.ts';
import { aiOff, askAi, outBox } from './ai.ts';
import { maskPii } from './app/safety.ts';
import { deskInfo } from './desk.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';

const KINDS = { chat: '묻기', polish: '내 글 다듬기', reply: '답장 초안', translate: '번역' } as const; type Kind = keyof typeof KINDS;
const TONES = { polite: '정중하게', soft: '부드럽게', short: '짧게' }, LANGS = { en: '영어', ko: '한국어', ja: '일본어', zh: '중국어', vi: '베트남어', fil: '필리핀어' };
/** 마지막으로 받은 글. 사진, 파일, 지운 글은 건너뛴다 */
export const lastGot = (msgs: readonly Msg[], me: string) => [...msgs].reverse().find((m) => m.sender !== me && !m.deleted && !m.locked && !m.image && !m.file && !m.poll && !!m.body)?.body ?? '';

export async function openRoomAi(c: MatrixClient, r: Room, input: HTMLTextAreaElement) {
  if (r.encrypted) return;
  if (aiOff() || !(await deskInfo()).ai) throw new Error('관리자가 AI 기능을 잠시 꺼 두었어요.');
  let kind: Kind = 'chat';
  const text = field('AI에게 보낼 글', 2000, true), out = h('div', { class: 'ai-box', role: 'status' }), far = outBox(c, 'chat'), nav = h('nav', { class: 'pc-pills', 'aria-label': 'AI 기능' }), opt = h('div', {}); text.rows = 3;
  const pick = (label: string, o: Record<string, string>) => h('select', { class: 'inp', 'aria-label': label }, ...Object.entries(o).map(([v, t]) => h('option', { value: v }, t)));
  const put = (t: string) => { input.value = t.slice(0, 4000); input.dispatchEvent(new Event('input', { bubbles: true })); m.close(); input.focus(); };
  const draw = () => {
    set(nav, ...(Object.keys(KINDS) as Kind[]).map((k) => h('button', { type: 'button', 'aria-pressed': String(k === kind), onclick: () => { kind = k; draw(); } }, KINDS[k])));
    // 받은 글은 연락처를 가려 칸에 먼저 보여 준다. 회원이 보고 고친 것만 AI로 간다
    text.value = kind === 'polish' ? input.value : kind === 'chat' ? '' : maskPii(lastGot(r.msgs, c.session.userId)).text.slice(0, 2000);
    text.placeholder = tr(kind === 'chat' ? '무엇이든 물어보세요' : kind === 'polish' ? '다듬을 글' : kind === 'reply' ? '받은 글' : '번역할 글');
    set(opt, kind === 'chat' ? null : kind === 'translate' ? pick('어느 말로', LANGS) : pick('말투', TONES)); set(out);
  };
  const go = action('AI에게 부탁하기', async () => {
    const t = text.value.trim(), now = kind, v = opt.querySelector('select')?.value; if (!t) throw new Error('내용을 적어 주세요.');
    set(out, h('p', { class: 'bd-note' }, 'AI가 쓰고 있어요. 길면 1분쯤 걸려요.'));
    try {
      const a = await askAi<{ text: string }>(c, now === 'chat' ? { kind: now, messages: [{ role: 'user', text: t }] } : now === 'translate' ? { kind: now, text: t, to: v } : { kind: now, text: t, tone: v }, far.on()); if (now !== kind) return; void earn('ai');
      set(out, ...(now === 'reply' ? a.text.split('\n').filter(Boolean) : [a.text]).map((x) => h('div', { class: 'ai-say', 'data-role': 'assistant' }, h('p', {}, raw(x)), h('button', { type: 'button', class: 'btn', onclick: () => put(now === 'chat' ? `${tr('AI 답변')}: ${x}` : x) }, '입력창에 넣기'))));
    } catch (e) { if (now === kind) set(out); throw e; }
  }, 'btn--primary');
  const m = openModal(h('section', { class: 'sheet ai' }, h('h2', {}, 'AI에게 부탁하기'), nav, far.el, text, opt, go, out, h('p', { class: 'muted' }, '위 칸에 보이는 글만 AI가 읽어요. 결과는 입력창에만 들어가고, 보내기는 직접 눌러요. 틀릴 수 있으니 확인해 주세요.')), { label: 'AI에게 부탁하기' });
  draw();
}
