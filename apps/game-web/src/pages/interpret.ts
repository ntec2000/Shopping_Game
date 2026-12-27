/** 통역 대화(#/interpret): 두 사람이 휴대폰 하나를 두고 번갈아 말한다. 번역은 우리 톡 서버의 AI가 한다 */
import '../club.css';
import '../own.css';
import { h, raw, toast } from '../ui/dom.ts';
import { lang } from '../talk/i18n/index.ts';
import { askAi } from '../talk/ai.ts';
import { talkPage } from '../talk/session.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { canListen, canSpeak, hush, listen, speak } from '../ui/voice.ts';
import { action, field } from './club.ts';

const LANGS: Record<string, string> = { ko: '한국어', en: 'English', ja: '日本語', zh: '中文', vi: 'Tiếng Việt', fil: 'Filipino' };
function build(c: MatrixClient) {
  const mine = Object.hasOwn(LANGS, lang()) ? lang() : 'ko', from = [mine, mine === 'ko' ? 'en' : 'ko'], outs = [0, 1].map(() => h('p', { class: 'itp-out', role: 'status' }));
  const side = (i: 0 | 1) => {
    const other = 1 - i as 0 | 1, who = h('select', { class: 'inp', 'aria-label': i ? '상대방 말' : '내 말' }, ...Object.entries(LANGS).map(([k, t]) => h('option', { value: k }, raw(t)))), text = field(i ? '상대방이 할 말' : '내가 할 말', 500, true); who.value = from[i]!; text.rows = 2; who.onchange = () => { from[i] = who.value; };
    const go = async () => {
      const t = text.value.trim(); if (!t) throw new Error('말하거나 적어 주세요.'); if (from[0] === from[1]) throw new Error('서로 다른 말을 골라 주세요.');
      outs[other]!.textContent = '…'; try { const r = await askAi<{ text: string }>(c, { kind: 'translate', text: t, to: from[other] }); outs[other]!.replaceChildren(raw(r.text)); outs[other]!.lang = from[other]!; if (canSpeak()) speak(r.text, from[other]!); } catch (e) { outs[other]!.textContent = ''; throw e; }
    };
    return h('section', {}, who, outs[i]!, canSpeak() ? action('다시 듣기', async () => { if (outs[i]!.textContent) speak(outs[i]!.textContent!, from[i]!); }) : null, text, h('div', { class: 'mr-acts' }, canListen() ? action('말하기', async () => { hush(); toast('지금 말해 주세요.'); const t = await listen(from[i]!); if (t) { text.value = t; await go(); } }, 'btn--primary') : null, action('옮기기', go, canListen() ? 'btn--ghost' : 'btn--primary')));
  };
  return h('div', { class: 'club itp' }, side(1), side(0), h('p', { class: 'bd-note' }, 'AI 번역이라 틀릴 수 있어요. 병원, 계약, 돈 이야기는 사람 통역을 이용해 주세요.'));
}
export function interpretPage() { let root: HTMLElement | null = null; const p = talkPage('통역 대화', (c) => [root ??= build(c)]); return { ...p, dispose: () => { hush(); p.dispose?.(); } }; }
