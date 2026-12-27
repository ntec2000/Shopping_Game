/** 앱 안 설문 카드(survey-card.ts)를 어느 화면에, 언제 보일지. 화면 없이 시험할 수 있게 나눠 둔다 */
const AT: Record<string, string> = { '': 'home', '#/': 'home', '#/mall': 'mall', '#/play': 'game' };
export interface Seen { day: string; ids: string[] }
/** 저장소를 읽지 못하면 null: 날마다 다시 뜨지 않게 아예 보이지 않는다 */
export function readSeen(read: () => string | null): Seen | null {
  try { const x = JSON.parse(read() ?? '{}') as Partial<Seen> | null; return { day: typeof x?.day === 'string' ? x.day : '', ids: Array.isArray(x?.ids) ? x.ids.filter((i) => typeof i === 'string').slice(-50) : [] }; } catch { return null; }
}
export const spotOf = (hash: string) => AT[hash.split('?')[0]!] ?? null;
