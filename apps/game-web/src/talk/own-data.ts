/** 나누어 내기, 방해 금지 시간, 입력창 잠금, 대화방 잠금의 규칙 */
export const SPLIT = 'com.kkakkabatalk.split', SPLIT_OK = 'com.kkakkabatalk.split_ok', QUIET = 'com.kkakkabatalk.quiet';
export interface Split { total: number; memo: string; who: Record<string, number> }
/** 똑같이 나누고 남는 1원씩은 앞사람부터. 합은 늘 처음 금액과 같다 */
export function share(total: number, users: readonly string[]): Record<string, number> { const n = users.length, each = Math.floor(total / n), rest = total - each * n; return Object.fromEntries(users.map((u, i) => [u, each + Number(i < rest)])); }
export function readSplit(x: unknown): Split | null {
  const v = x as Partial<Split> | null; if (!v || typeof v !== 'object' || !Number.isInteger(v.total) || v.total! < 1 || v.total! > 100_000_000 || !v.who || typeof v.who !== 'object') return null;
  const who = Object.entries(v.who).filter(([u, n]) => u.startsWith('@') && u.length <= 255 && Number.isInteger(n) && n >= 0); if (!who.length || who.length > 100 || who.reduce((s, [, n]) => s + n, 0) !== v.total) return null;
  return { total: v.total!, memo: typeof v.memo === 'string' ? v.memo.slice(0, 40) : '', who: Object.fromEntries(who) };
}
/** 누가 보냈다고 했는지. 본인이나 돈을 받을 사람의 표시만 믿고, 마지막 표시가 남는다 */
export function splitPaid(id: string, to: string, s: Split, msgs: readonly { sender: string; deleted?: unknown; content?: Record<string, unknown> }[]): Set<string> {
  const paid = new Set<string>([to]); for (const m of msgs) { const v = m.deleted ? null : m.content?.[SPLIT_OK] as { id?: unknown; user?: unknown; on?: unknown } | undefined; if (v?.id !== id || typeof v.user !== 'string' || !(v.user in s.who) || (m.sender !== v.user && m.sender !== to)) continue; if (v.on === false) paid.delete(v.user); else paid.add(v.user); } return paid;
}
export interface Quiet { on: boolean; from: number; to: number }
/** from, to는 하루의 몇 분째인지. 밤을 넘겨도 된다 */
export const readQuiet = (x: unknown): Quiet => { const v = x as Partial<Quiet> | undefined, ok = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 1440; return { on: v?.on === true, from: ok(v?.from) ? v.from : 1320, to: ok(v?.to) ? v.to : 480 }; };
export const quietNow = (q: Quiet, d = new Date()) => { const n = d.getHours() * 60 + d.getMinutes(); return q.on && q.from !== q.to && (q.from < q.to ? n >= q.from && n < q.to : n >= q.from || n < q.to); };
/** 이 기기에만 두는 방 목록 */
const list = (key: string): string[] => { try { const v = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } };
const put = (key: string, id: string, on: boolean) => localStorage.setItem(key, JSON.stringify([...list(key).filter((x) => x !== id), ...(on ? [id] : [])].slice(-200)));
export const held = (id: string) => list('kkb-hold').includes(id), hold = (id: string, on: boolean) => put('kkb-hold', id, on);
const open = new Set<string>();
export const isLocked = (id: string) => list('kkb-lock').includes(id), lockRoom = (id: string, on: boolean) => { put('kkb-lock', id, on); open.delete(id); };
/** 잠겨 있고 아직 풀지 않음. 앱을 껐다 켜거나 목록으로 나가면 다시 잠긴다 */
export const shut = (id: string) => isLocked(id) && !open.has(id), letIn = (id: string) => { open.add(id); }, shutAll = () => open.clear();
/** 연락처를 마지막으로 맞춘 때 */
export const lastSync = (user: string) => { try { return Number(localStorage.getItem(`kkb-synced:${user}`)) || 0; } catch { return 0; } }, syncedNow = (user: string) => { try { localStorage.setItem(`kkb-synced:${user}`, String(Date.now())); } catch { /* 저장소를 쓸 수 없는 환경 */ } };
/** 새로 찾은 친구를 연락처 이름으로 보일지 */
export const namesOn = () => { try { return localStorage.getItem('kkb-names') !== '0'; } catch { return true; } }, setNames = (on: boolean) => localStorage.setItem('kkb-names', on ? '1' : '0');
/** 내 말풍선 색: 이름, 바탕, 글자 */
export const MINE: Record<string, [string, string, string]> = { lime: ['기본', '#1e3a8a', '#ffffff'], bright: ['라임', '#d7ff3e', '#1c2400'], yellow: ['노랑', '#ffe45c', '#2b2300'], mint: ['민트', '#a8f0dc', '#06382c'], sky: ['하늘', '#bfe0ff', '#0b2c4a'], pink: ['분홍', '#ffd0df', '#4a1026'], purple: ['보라', '#6b45d6', '#ffffff'] };
export const mineColor = () => { try { const k = localStorage.getItem('kkb-mine') ?? ''; return Object.hasOwn(MINE, k) ? k : 'lime'; } catch { return 'lime'; } };
export function useMine() { const k = mineColor(), s = document.documentElement.style; if (k === 'lime') { s.removeProperty('--mine'); s.removeProperty('--mine-ink'); } else { s.setProperty('--mine', MINE[k]![1]); s.setProperty('--mine-ink', MINE[k]![2]); } }
export const setMine = (k: string) => { localStorage.setItem('kkb-mine', k); useMine(); };
