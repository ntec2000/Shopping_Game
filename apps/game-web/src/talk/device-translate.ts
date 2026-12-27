/**
 * 기기 안 번역: 브라우저에 든 번역기(Chrome Translator API)만 쓴다. 대화 글은 서버나 밖으로 나가지 않는다.
 * 언어 팩은 처음 쓸 때 브라우저가 받는다(단추를 누른 뒤에만). 이 기능이 없는 브라우저에서는 단추를 보이지 않는다.
 */
interface Tr { translate(text: string): Promise<string> }
interface TrApi {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>;
  create(o: { sourceLanguage: string; targetLanguage: string; monitor?: (m: EventTarget) => void }): Promise<Tr>;
}
const api = (): TrApi | null => (globalThis as { Translator?: TrApi }).Translator ?? null;
const made = new Map<string, Promise<Tr>>();

export const canTranslateHere = () => api() !== null;

/** null: 이 기기에서 이 언어 쌍을 번역할 수 없음 */
export async function translateHere(text: string, from: string, to: string, progress?: (k: number) => void): Promise<string | null> {
  const t = api(); if (!t || from === to) return null;
  const o = { sourceLanguage: from, targetLanguage: to }, key = `${from}>${to}`;
  if ((await t.availability(o)) === 'unavailable') return null;
  let p = made.get(key);
  if (!p) {
    p = t.create({ ...o, monitor: (m) => m.addEventListener('downloadprogress', (e) => progress?.((e as Event & { loaded: number }).loaded)) });
    made.set(key, p); p.catch(() => made.delete(key)); // 실패는 기억하지 않는다
  }
  return (await p).translate(text);
}
