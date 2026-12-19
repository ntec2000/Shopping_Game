/** 말로 쓰기와 읽어 주기. 브라우저가 가진 기능만 쓴다. 말로 쓰기는 브라우저 회사의 서버가 소리를 글로 바꿀 수 있어 처음 한 번 알리고 묻는다 */
interface Heard { results: ArrayLike<ArrayLike<{ transcript: string }>> }
interface Ear { lang: string; interimResults: boolean; maxAlternatives: number; onresult: ((e: Heard) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start(): void; stop(): void }
type Ears = { SpeechRecognition?: new () => Ear; webkitSpeechRecognition?: new () => Ear };
const Kind = () => { const w = window as unknown as Ears; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };
export const canListen = () => !!Kind();
export const canSpeak = () => 'speechSynthesis' in window;
const LOCALE: Record<string, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', zh: 'zh-CN', vi: 'vi-VN', fil: 'fil-PH' }, ASKED = 'kkb-voice-ok';
const WHY: Record<string, string> = { 'not-allowed': '마이크를 쓸 수 있게 허락해 주세요.', 'service-not-allowed': '이 브라우저에서는 말로 쓸 수 없어요.', 'no-speech': '말소리가 들리지 않았어요. 다시 눌러 주세요.', network: '인터넷 연결을 확인해 주세요.', 'audio-capture': '마이크를 찾지 못했어요.' };
/** 한 문장을 듣고 글로 돌려준다. 그만두면 빈칸 */
export async function listen(lang: string): Promise<string> {
  const K = Kind(); if (!K) throw new Error('이 브라우저에서는 말로 쓸 수 없어요. 자판의 마이크를 써 주세요.');
  let ok = false; try { ok = localStorage.getItem(ASKED) === '1'; } catch { /* 매번 묻는다 */ }
  if (!ok) { if (!confirm('말로 쓰면 목소리를 글로 바꾸려고 브라우저 회사의 서버로 보낼 수 있어요. 계속할까요?')) return ''; try { localStorage.setItem(ASKED, '1'); } catch { /* 이번만 */ } }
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
