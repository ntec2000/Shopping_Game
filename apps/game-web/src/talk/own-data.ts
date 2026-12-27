import { inkOn, palette, VARS } from './palette.ts';
export { inkOn };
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
export const MINE: Record<string, [string, string, string]> = { lime: ['기본', '#d8f34e', '#101010'], bright: ['라임', '#d7ff3e', '#1c2400'], yellow: ['노랑', '#ffe45c', '#2b2300'], mint: ['민트', '#a8f0dc', '#06382c'], sky: ['하늘', '#bfe0ff', '#0b2c4a'], pink: ['분홍', '#ffd0df', '#4a1026'], purple: ['보라', '#6b45d6', '#ffffff'] };
/** 고른 말풍선: MINE의 이름이거나 내가 만든 색(#rrggbb) */
export const mineColor = () => { try { const k = localStorage.getItem('kkb-mine') ?? ''; return Object.hasOwn(MINE, k) || HEX.test(k) ? k : 'lime'; } catch { return 'lime'; } };
export function useMine() { const k = mineColor(), s = document.documentElement.style; if (k === 'lime') { s.removeProperty('--mine'); s.removeProperty('--mine-ink'); return; } const [bg, ink] = HEX.test(k) ? [k, inkOn(k)] : [MINE[k]![1], MINE[k]![2]]; s.setProperty('--mine', bg); s.setProperty('--mine-ink', ink); }
export const setMine = (k: string) => { if (!Object.hasOwn(MINE, k) && !HEX.test(k)) return; localStorage.setItem('kkb-mine', k); useMine(); };

const HEX = /^#[0-9a-f]{6}$/i;
/** 칠할 색: 바탕, 대표색, 카드, 글자, 그리고 색 여섯 개짜리 테마만 쓰는 옅은 면, 밝은 강조, 중간색, 어두운 상자, 나머지 그래프 색 둘(palette.ts). 비우면 저절로 정한다 */
export type Colors = [bg: string, ac: string, card?: string, ink?: string, wash?: string, soft?: string, mid?: string, box?: string, c5?: string, c6?: string];
/** 저장한 색. 고른 적이 없으면 바탕이 빈 글 */
export const readTheme = (): Colors => { try { const v = JSON.parse(localStorage.getItem('kkb-theme') ?? 'null') as unknown; if (Array.isArray(v) && HEX.test(String(v[0])) && HEX.test(String(v[1]))) return v.slice(0, 10).map((x) => (HEX.test(String(x)) ? String(x) : '')) as Colors; } catch { /* 기본 */ } return ['', '']; };
export function useTheme() { const el = document.documentElement; paintTheme(el, ...readTheme()); const [sh, dp] = readSkin(); paintSkin(el, sh, dp); document.querySelector('meta[name=theme-color]')?.setAttribute('content', el.style.getPropertyValue('--bg') || '#ffffff'); try { if (el.style.cssText) localStorage.setItem('kkb-css', el.style.cssText); else localStorage.removeItem('kkb-css'); } catch { /* 다음에 열 때 잠깐 기본색이 보인다 */ } } // main.ts가 앱을 열자마자 이 글을 그대로 칠한다
/**
 * 스킨: 색 말고 모양(모서리 둥글기)과 깊이감(그림자). daisyUI 테마의 색과 모양을 한 묶음으로 두는 방식만 빌렸다(코드·값은 옮기지 않음).
 * 정해진 목록에서만 고른다. 기본(round, basic)은 아무것도 칠하지 않는다
 */
export const SHAPES: Record<string, [string, Record<string, string> | null]> = { round: ['둥근', null], square: ['반듯한', { '--r-ctl': '6px', '--r-card': '8px', '--r-sheet': '12px', '--r-field': '6px' }], soft: ['더 둥근', { '--r-ctl': '20px', '--r-card': '24px', '--r-sheet': '30px', '--r-field': '18px' }] };
export const DEPTHS: Record<string, [string, string | null]> = { basic: ['기본', null], flat: ['평평한', 'none'], deep: ['입체', '0 2px 4px rgb(16 16 16 / .08), 0 14px 30px -10px rgb(16 16 16 / .3)'] };
export const readSkin = (): [string, string] => { try { const v = JSON.parse(localStorage.getItem('kkb-skin') ?? 'null') as unknown; if (Array.isArray(v) && Object.hasOwn(SHAPES, String(v[0])) && Object.hasOwn(DEPTHS, String(v[1]))) return [String(v[0]), String(v[1])]; } catch { /* 기본 */ } return ['round', 'basic']; };
export const setSkin = (shape: string, depth: string) => { if (!Object.hasOwn(SHAPES, shape) || !Object.hasOwn(DEPTHS, depth)) return; if (shape === 'round' && depth === 'basic') localStorage.removeItem('kkb-skin'); else localStorage.setItem('kkb-skin', JSON.stringify([shape, depth])); useTheme(); };
export function paintSkin(el: HTMLElement, shape: string, depth: string) {
  const s = el.style; for (const k of ['--r-ctl', '--r-card', '--r-sheet', '--r-field', '--shadow-1', '--sheet-pad', '--sheet-bg', '--sheet-shadow']) s.removeProperty(k);
  for (const [k, v] of Object.entries(SHAPES[shape]?.[1] ?? {})) s.setProperty(k, v);
  const d = DEPTHS[depth]?.[1]; if (d) { s.setProperty('--shadow-1', d); if (depth === 'deep') for (const [k, v] of [['--sheet-pad', '16px'], ['--sheet-bg', 'var(--surface)'], ['--sheet-shadow', d]] as const) s.setProperty(k, v); } // 입체면 구역도 상자로
}
/** 한 요소에 테마 색을 칠한다. bg가 비면 기본색으로(칠한 것을 지운다). 견본 화면도 이것으로 칠해 앱 전체와 같게 보인다. 카드나 글자색을 읽히게 고쳤으면 true */
export function paintTheme(el: HTMLElement, ...c: Colors): boolean {
  const s = el.style; VARS.forEach((k) => s.removeProperty(k)); s.removeProperty('color-scheme');
  if (!c[0]) return false;
  const p = palette(...c); for (const [k, v] of Object.entries(p.vars)) s.setProperty(k, v);
  if (p.dark) s.setProperty('color-scheme', 'dark');
  return p.fixed;
}
/** 저장하고 바로 칠한다 */
export const setTheme = (...c: Colors) => { if (!c[0] || !c[1] || c.some((x) => x && !HEX.test(x))) throw new Error('색을 다시 골라 주세요.'); localStorage.setItem('kkb-theme', JSON.stringify(c)); useTheme(); };
export const resetTheme = () => { localStorage.removeItem('kkb-theme'); localStorage.removeItem('kkb-skin'); useTheme(); };
