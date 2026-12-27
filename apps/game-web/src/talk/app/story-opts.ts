/** 내 계정 화면의 선택(내 스토리 방의 상태)과 저장한 글(내 계정 자료) */
export const OPTS = 'com.kkakkabatalk.story_opts', SAVED = 'com.kkakkabatalk.saved', SAVED_MAX = 300;
const rec = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
export interface Opts { hideLikes: boolean; /** 내 글 리포스트와 보내기를 막는다 */ noRepost: boolean; phone: string; mail: string }
export const cleanPhone = (v: string) => { const n = v.replace(/[^\d+]/g, ''); return /^\+?\d{8,15}$/.test(n) ? n : ''; };
export const cleanMail = (v: string) => { const m = v.trim(); return m.length <= 100 && /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(m) ? m : ''; };
export function readOpts(v: unknown): Opts {
  const o = rec(v); return { hideLikes: o.hideLikes === true, noRepost: o.noRepost === true, phone: typeof o.phone === 'string' ? cleanPhone(o.phone) : '', mail: typeof o.mail === 'string' ? cleanMail(o.mail) : '' };
}
export interface Saved { r: string; e: string }
export const readSaved = (v: unknown): Saved[] => (Array.isArray(rec(v).list) ? rec(v).list as unknown[] : []).map(rec).filter((x) => typeof x.r === 'string' && /^![^\s]{1,400}$/.test(x.r) && typeof x.e === 'string' && /^\$[^\s]{1,511}$/.test(x.e)).map((x) => ({ r: x.r as string, e: x.e as string })).slice(0, SAVED_MAX);
export const toggleSaved = (list: readonly Saved[], x: Saved): Saved[] => list.some((y) => y.e === x.e) ? list.filter((y) => y.e !== x.e) : [x, ...list].slice(0, SAVED_MAX);
/** 숨길 단어 */
export const WORDS = 'com.kkakkabatalk.hide_words';
export const readWords = (v: unknown): string[] => [...new Set((Array.isArray(rec(v).words) ? rec(v).words as unknown[] : []).filter((x) => typeof x === 'string').map((x) => (x as string).trim().slice(0, 30)).filter((x) => x))].slice(0, 100);
export const hitWord = (words: readonly string[], text: string) => { const t = text.toLowerCase(); return words.some((w) => t.includes(w.toLowerCase())); };
/** 한국 날짜로 달마다 묶는다. 대표 사진은 반응이 가장 많은 글의 것 */
export function months(posts: readonly { ts: number; photo?: string; hits: number }[]) {
  const by = new Map<string, { key: string; posts: number; hits: number; photo?: string; best: number }>();
  for (const p of posts) {
    const key = new Date(p.ts + 9 * 3_600_000).toISOString().slice(0, 7), m = by.get(key) ?? { key, posts: 0, hits: 0, best: -1 };
    m.posts++; m.hits += p.hits; if (p.photo && p.hits > m.best) { m.photo = p.photo; m.best = p.hits; } by.set(key, m);
  }
  return [...by.values()].sort((a, b) => b.key.localeCompare(a.key)).slice(0, 24);
}
