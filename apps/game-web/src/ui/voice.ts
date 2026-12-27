/** 말로 쓰기와 읽어 주기. 브라우저가 가진 기능만 쓴다. 말로 쓰기는 브라우저 회사의 서버가 소리를 글로 바꿀 수 있어 처음 한 번 알리고 묻는다 */
interface Heard { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }
interface Ear { lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number; onresult: ((e: Heard) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start(track?: MediaStreamTrack): void; stop(): void }
type Ears = { SpeechRecognition?: new () => Ear; webkitSpeechRecognition?: new () => Ear };
const Kind = () => { const w = window as unknown as Ears; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };
export const canListen = () => !!Kind();
export const canSpeak = () => 'speechSynthesis' in window;
const LOCALE: Record<string, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', zh: 'zh-CN', vi: 'vi-VN', fil: 'fil-PH' }, ASKED = 'kkb-voice-ok';
const WHY: Record<string, string> = { 'not-allowed': '마이크를 쓸 수 있게 허락해 주세요.', 'service-not-allowed': '이 브라우저에서는 말로 쓸 수 없어요.', 'no-speech': '말소리가 들리지 않았어요. 다시 눌러 주세요.', network: '인터넷 연결을 확인해 주세요.', 'audio-capture': '마이크를 찾지 못했어요.' };
/** 녹음 파일의 소리도 받아 적을 수 있는 브라우저인지. 못 하는 브라우저는 파일 대신 마이크를 들어 버리므로, 같은 무렵에 생긴 기능으로 가려낸다 */
export const canHearFile = () => { const K = Kind(); return !!K && 'processLocally' in (K as unknown as { prototype: object }).prototype; };
function allowed() {
  let ok = false; try { ok = localStorage.getItem(ASKED) === '1'; } catch { /* 매번 묻는다 */ }
  if (!ok) { if (!confirm('말로 쓰면 목소리를 글로 바꾸려고 브라우저 회사의 서버로 보낼 수 있어요. 계속할까요?')) return false; try { localStorage.setItem(ASKED, '1'); } catch { /* 이번만 */ } }
  return true;
}
/** 멈출 때까지 이어서 받아 적는다. 문장이 정해질 때마다 say를 부른다. 허락하지 않으면 null */
export function dictate(lang: string, say: (text: string) => void, end: (why?: Error) => void, track?: MediaStreamTrack): (() => void) | null {
  const K = Kind(); if (!K) throw new Error('이 브라우저에서는 말로 쓸 수 없어요. 자판의 마이크를 써 주세요.'); if (!allowed()) return null;
  let on = true, bad = '', quick = 0, at = 0; const k = new K(); k.lang = LOCALE[lang] ?? lang; k.continuous = true; k.interimResults = false; k.maxAlternatives = 1;
  const go = () => { at = Date.now(); k.start(track); };
  k.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]!, t = r[0]?.transcript.trim(); if (r.isFinal && t) say(t); } };
  k.onerror = (e) => { if (e.error !== 'no-speech' && e.error !== 'aborted') bad = e.error; };
  // 브라우저가 저절로 끊으면 다시 듣는다. 켜자마자 끊기는 일이 다섯 번 이어지면 그만둔다
  k.onend = () => { quick = Date.now() - at < 1000 ? quick + 1 : 0; if (on && !bad && quick < 5 && track?.readyState !== 'ended') { try { go(); return; } catch { bad = 'start'; } } const was = on; on = false; end(was && (bad || quick >= 5) ? new Error(WHY[bad] ?? '받아 적기가 멈췄어요. 다시 눌러 주세요.') : undefined); };
  go(); return () => { on = false; k.stop(); };
}
/** 한 문장을 듣고 글로 돌려준다. 그만두면 빈칸 */
export async function listen(lang: string): Promise<string> {
  const K = Kind(); if (!K) throw new Error('이 브라우저에서는 말로 쓸 수 없어요. 자판의 마이크를 써 주세요.');
  if (!allowed()) return '';
  return new Promise((done, fail) => {
    const k = new K(); let text = ''; k.lang = LOCALE[lang] ?? lang; k.interimResults = false; k.maxAlternatives = 1;
    k.onresult = (e) => { text = Array.from(e.results, (r) => r[0]?.transcript ?? '').join(' ').trim(); };
    k.onerror = (e) => e.error === 'aborted' ? done('') : fail(new Error(WHY[e.error] ?? '말을 알아듣지 못했어요. 다시 눌러 주세요.')); k.onend = () => done(text); k.start();
  });
}
export const hush = () => { if (canSpeak()) speechSynthesis.cancel(); };
export function speak(text: string, lang: string) {
  if (!canSpeak()) throw new Error('이 브라우저는 글을 읽어 주지 못해요.');
  hush(); const u = new SpeechSynthesisUtterance(text.slice(0, 2000)), want = LOCALE[lang] ?? lang; u.lang = want;
  const v = speechSynthesis.getVoices().find((x) => x.lang.replace('_', '-').startsWith(want.split('-')[0]!)); if (v) u.voice = v; u.rate = .95; speechSynthesis.speak(u);
}
