/** 직함·경력·학력·자격증·보유 기술(내 스토리 방의 상태)과 사람 찾기 명함의 자료. 받은 값은 모양을 다시 확인한다 */
export const CAREER = 'com.kkakkabatalk.career', PERSON = 'com.kkakkabatalk.person';
const rec = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const line = (v: unknown, max: number) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
export const PARTS = { job: '경력', school: '학력', cert: '자격증' } as const;
export type Part = keyof typeof PARTS;
/** from·to는 '2024-03'. 경력에서 to가 비면 지금까지 */
export interface Item { k: Part; title: string; org: string; from: string; to: string }
export interface Career { head: string; items: Item[]; skills: string[] }
export const HEAD_MAX = 120, ITEMS_MAX = 30, SKILLS_MAX = 20;
/** '2024.3', '2024/03'도 받는다. 틀리면 빈칸 */
export const month = (v: unknown): string => { const m = /^(\d{4})[-./ ]{1,2}(\d{1,2})\.?$/.exec(line(v, 12)); return m && +m[1]! >= 1900 && +m[1]! <= 2100 && +m[2]! >= 1 && +m[2]! <= 12 ? `${m[1]}-${m[2]!.padStart(2, '0')}` : ''; };
export const skillsOf = (v: unknown): string[] => { const seen = new Set<string>(); return (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\n]/) : []).map((x) => line(x, 20)).filter((x) => x && !seen.has(x.toLowerCase()) && !!seen.add(x.toLowerCase())).slice(0, SKILLS_MAX); };
export function readCareer(v: unknown): Career {
  const o = rec(v), items = (Array.isArray(o.items) ? o.items : []).slice(0, ITEMS_MAX).map(rec).filter((x) => typeof x.k === 'string' && Object.hasOwn(PARTS, x.k)).map((x) => ({ k: x.k as Part, title: line(x.title, 60), org: line(x.org, 60), from: month(x.from), to: month(x.to) })).filter((x) => x.title || x.org);
  return { head: line(o.head, HEAD_MAX), skills: skillsOf(o.skills), items: items.sort((a, b) => (b.to || (b.k === 'job' && b.from ? '9999' : b.from)).localeCompare(a.to || (a.k === 'job' && a.from ? '9999' : a.from)) || b.from.localeCompare(a.from)) };
}
/** 찾기에 걸리는 글: 직함·분야·기술. 경력과 학력은 넣지 않는다 */
export const personTopic = (head: string, field: string, skills: readonly string[]) => [head, field, ...skills].filter(Boolean).join(' · ').slice(0, 500);
/** 이 사람과 함께 아는 친구: 같은 방에 둘 다 있는 내 친구 수 */
export function mutual(id: string, friends: ReadonlySet<string>, rooms: readonly (readonly string[])[]): number {
  const both = new Set<string>(); for (const r of rooms) if (r.length <= 200 && r.includes(id)) for (const x of r) if (x !== id && friends.has(x)) both.add(x); return both.size;
}
