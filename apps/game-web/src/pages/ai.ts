/** AI 비서 (#/ai): 톡 서버 PC에서 도는 무료 AI. 주고받은 말은 이 화면을 닫으면 사라진다 */
import { earn } from '../ui/earn.ts';
import '../club.css';
import '../ai.css';
import { h, raw, toast, tr } from '../ui/dom.ts';
import { aiOff, askAi, chatBody, outBox, streamAi, type Turn } from '../talk/ai.ts';
import { answerView, checkNote } from '../talk/answer-ui.ts';
import { talkPage } from '../talk/session.ts';
import { KitError } from '../talk/kit/errors.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { action, field } from './club.ts';
import { featureOn, routeOn } from '../ui/features.ts';

const TABS = { chat: '물어보기', polish: '글 다듬기', reply: '답장 초안', translate: '번역', note: '요약', draft: '상품 설명' } as const;
type Tab = keyof typeof TABS;
const TONES = { polite: '정중하게', soft: '부드럽게', short: '짧게', fix: '맞춤법만' }, REPLY_TONES = { polite: '정중하게', soft: '부드럽게', short: '짧게' }, LANGS = { ko: '한국어', en: '영어', ja: '일본어', zh: '중국어', vi: '베트남어', fil: '필리핀어' };
const pick = (label: string, o: Record<string, string>) => h('select', { class: 'inp', 'aria-label': label }, ...Object.entries(o).map(([v, t]) => h('option', { value: v }, t)));
const copy = (text: string) => action('복사', async () => { await navigator.clipboard.writeText(text); toast('복사했어요.'); });
const need = (v: string) => { const x = v.trim(); if (!x) throw new KitError('required', '내용을 적어 주세요.'); return x; };

const STARTS = ['친구는 어떻게 추가해요?', '포인트는 어떻게 모아요?', '부산 하루 여행 일정 짜 줘', '생일 축하 글 써 줘'];
function chat(c: MatrixClient, out: () => boolean) {
  let turns: Turn[] = [], run: AbortController | null = null; const sent = new Set<Turn>();
  const log = h('div', { class: 'ai-log', role: 'log', 'aria-live': 'polite' }), q = field('무엇이든 물어보세요', 2000, true); q.rows = 2;
  const starts = h('div', { class: 'ai-starts' }, ...STARTS.map((t) => h('button', { type: 'button', onclick: () => { q.value = tr(t); ask.click(); } }, t)));
  const say = (role: Turn['role'], text: string) => { const b = h('div', { class: 'ai-say', 'data-role': role }, h('p', {}, raw(text))); log.append(b); b.scrollIntoView({ block: 'nearest' }); return b; };
  const stop = h('button', { type: 'button', class: 'btn btn--ghost', hidden: true, onclick: () => run?.abort() }, '멈추기');
  const fresh = h('button', { type: 'button', class: 'btn btn--ghost', hidden: true, onclick: () => { run?.abort(); turns = []; sent.clear(); log.replaceChildren(); starts.hidden = false; fresh.hidden = true; q.focus(); } }, '새 대화');
  const ask = action('보내기', async () => {
    const far = out(), text = need(q.value), me = run = new AbortController(), was = turns, mine = say('user', text), wait = say('assistant', tr('생각하고 있어요. 길면 1분쯤 걸려요.')), p = wait.firstElementChild!;
    q.value = ''; starts.hidden = true; stop.hidden = false; fresh.hidden = false; wait.setAttribute('aria-busy', 'true'); let got = '';
    try {
      const r = await streamAi(c, chatBody([...turns.filter((t) => !far || sent.has(t)), { role: 'user', text }]), far, me.signal, (all) => { got = all; p.textContent = all; wait.scrollIntoView({ block: 'nearest' }); });
      if (was !== turns) return; void earn('ai');
      const pair: Turn[] = [{ role: 'user', text }, { role: 'assistant', text: r.text }]; turns.push(...pair); if (far) for (const t of pair) sent.add(t);
      const v = answerView(r.text, text), go = (r.links ?? []).filter((l) => l.go.startsWith('#/') && routeOn(l.go));
      wait.classList.toggle('is-wide', v.wide); wait.replaceChildren(v.el, h('div', { class: 'ai-acts' }, ...go.map((l) => h('button', { type: 'button', class: 'btn', onclick: () => { location.hash = l.go; } }, tr('{0} 열기').replace('{0}', () => tr(l.name)))), copy(v.text))); wait.scrollIntoView({ block: 'nearest' });
    } catch (e) {
      if (was !== turns) return;
      if (me.signal.aborted && got) { wait.append(h('small', { class: 'muted' }, '여기서 멈췄어요.')); return; } // 멈춘 답은 보여만 주고 다음 질문에 싣지 않는다
      mine.remove(); wait.remove(); q.value ||= text; if (!turns.length && !log.childElementCount) { starts.hidden = false; fresh.hidden = true; } if (!me.signal.aborted) throw e;
    } finally { wait.removeAttribute('aria-busy'); if (run === me) { run = null; stop.hidden = true; } }
  }, 'btn--primary');
  q.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask.click(); } };
  return h('div', { class: 'ai-box' }, starts, log, q, h('div', { class: 'ai-acts' }, ask, stop, fresh));
}
function tool(c: MatrixClient, tab: Exclude<Tab, 'chat'>, far: () => boolean) {
  const out = h('div', { role: 'status' }), name = field('상품 이름', 60), text = field({ polish: '다듬을 글', reply: '받은 글', translate: '번역할 글', note: '요약할 글 (세 줄 이상)', draft: '특징 (재료, 크기, 개수처럼 사실만)' }[tab], tab === 'draft' ? 500 : tab === 'note' ? 8000 : 2000, true);
  const opt = tab === 'polish' ? pick('말투', TONES) : tab === 'reply' ? pick('말투', REPLY_TONES) : tab === 'translate' ? pick('어느 말로', LANGS) : null; if (tab === 'translate') opt!.value = 'en';
  const body = () => {
    const t = need(text.value);
    if (tab === 'polish' || tab === 'reply') return { text: t, tone: opt!.value };
    if (tab === 'translate') return { text: t, to: opt!.value };
    if (tab === 'draft') return { name: need(name.value), facts: t.replace(/\s+/g, ' '), lang: 'ko' };
    const lines = t.split(/\n|(?<=[.!?。])\s+/).map((x) => x.trim().slice(0, 200)).filter(Boolean).slice(0, 80);
    if (lines.length < 3) throw new KitError('invalid', '세 문장 이상 적어 주세요.');
    return { lines, lang: 'ko' };
  };
  return h('div', { class: 'ai-box' }, tab === 'draft' ? name : null, text, opt, action({ polish: '다듬기', reply: '초안 쓰기', translate: '번역하기', note: '요약하기', draft: '설명 쓰기' }[tab], async () => {
    const b = body(); out.replaceChildren(h('p', { class: 'bd-note' }, 'AI가 쓰고 있어요. 길면 1분쯤 걸려요.'));
    try { const r = await askAi<{ text: string }>(c, { kind: tab, ...b }, far()); void earn('ai'); 
      // 요약만 모양을 나눈다. 다듬기·번역·상품 설명은 회원이 가져다 쓸 글이라 글자 그대로 둔다
      if (tab === 'reply') { out.replaceChildren(...r.text.split('\n').filter(Boolean).map((t) => h('div', { class: 'ai-say', 'data-role': 'assistant' }, h('p', {}, raw(t)), copy(t)))); return; }
      const v = tab === 'note' ? answerView(r.text, text.value) : null;
      out.replaceChildren(h('div', { class: v?.wide ? 'ai-say is-wide' : 'ai-say', 'data-role': 'assistant' }, v ? v.el : h('p', {}, raw(r.text)), v ? null : checkNote(text.value, r.text), copy(v?.text ?? r.text))); } catch (e) { out.replaceChildren(); throw e; }
  }, 'btn--primary'), out);
}
export function aiPage() {
  let tab: Tab = 'chat', root: HTMLElement | null = null; const made = new Map<Tab, HTMLElement>();
  // 새 소식이 올 때마다 다시 그려지므로 적던 글이 사라지지 않게 한 번 만든 화면을 그대로 쓴다
  return talkPage('AI 비서', (c) => {
    if (root) return [root];
    if (aiOff() || !featureOn('aichat')) return [h('p', { class: 'bd-note' }, 'AI가 지금 꺼져 있어요. 나중에 다시 해 주세요.')];
    const nav = h('nav', { class: 'pc-pills', 'aria-label': 'AI 기능' }), body = h('div', {}), far = outBox(c, 'chat');
    const draw = () => {
      nav.replaceChildren(...(Object.keys(TABS) as Tab[]).map((k) => h('button', { type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k; draw(); } }, TABS[k])));
      if (!made.has(tab)) made.set(tab, tab === 'chat' ? chat(c, far.on) : tool(c, tab, far.on)); body.replaceChildren(made.get(tab)!);
    };
    draw();
    root = h('div', { class: 'club ai' }, nav, far.el, body, h('p', { class: 'bd-note' }, 'AI가 쓴 글이라 틀릴 수 있어요. 바깥 회사 AI를 켜지 않으면 우리 톡 서버의 AI만 읽고 저장하지 않아요. 비밀번호나 주민등록번호는 적지 마세요.'));
    return [root];
  });
}
