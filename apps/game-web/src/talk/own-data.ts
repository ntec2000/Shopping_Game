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

/** 앱 색 테마: 이름, 바탕색, 대표색(단추), 카드색, 글자색. 카드와 글자를 비우면 바탕에 맞춰 저절로 정한다(palette.ts) */
export type Theme = readonly [name: string, bg: string, ac: string, card?: string, ink?: string];
export const THEMES: Record<string, Theme> = {
  basic: ['기본', '#ffffff', '#d8f34e'], white: ['하양과 검정', '#ffffff', '#1b1b1e'], lemon: ['레몬', '#fffbe6', '#ffd43b'], orange: ['오렌지', '#fff6ee', '#ff9f43'], rose: ['장미', '#fff1f4', '#f0547a'], sky: ['하늘', '#eef6ff', '#7cc4ff'],
  ink: ['먹색', '#f4f4f1', '#101010'], forest: ['짙은 숲', '#f3f6f1', '#1f6f43'], wine: ['와인', '#fbf4f4', '#7a1f2b'], choco: ['초콜릿', '#f8f4f0', '#5a3a22'], teal: ['청록', '#f0f7f7', '#0f6e6e'], plum: ['자두', '#f7f2f7', '#6b2a5e'],
  mint: ['민트', '#effbf6', '#6fe0b8'], peach: ['복숭아', '#fff4ee', '#ffb38a'], lilac: ['라벤더', '#f6f3ff', '#b9a6ff'], candy: ['솜사탕', '#fff3f8', '#ffb3d1'], baby: ['아기 하늘', '#f1f8ff', '#a7d3ff'], butter: ['버터', '#fffbea', '#ffe08a'],
  spring: ['봄 벚꽃', '#fff5f7', '#ff8fab'], summer: ['여름 바다', '#effaff', '#25b4e8'], autumn: ['가을 단풍', '#fff6ef', '#e8742a'], winter: ['겨울 눈', '#f5f8fb', '#7a9cc6'], xmas: ['크리스마스', '#f7faf5', '#d63a3a'], newyear: ['설날', '#fdf8f1', '#c8102e'],
  woods: ['숲속', '#f2f7f0', '#5bb36a'], sand: ['모래', '#faf6ef', '#d6a65c'], moss: ['이끼', '#f4f6ee', '#8aa83b'], ocean: ['바다', '#eef8fa', '#3aa6b9'], sunset: ['노을', '#fff4ee', '#ff7a59'], grape: ['포도', '#f5f1ff', '#7c5ce6'],
  night: ['까만 밤', '#121214', '#d8f34e', '#1e1e21'], coal: ['숯과 노랑', '#1b1a18', '#ffd43b', '#282623'], pine: ['밤 숲', '#0f1a14', '#6fe0b8', '#19281f'], rosenight: ['밤 장미', '#1c1114', '#ff8fab', '#2a1a1f'], lagoon: ['깊은 물', '#0c1c1c', '#5fd6cf', '#162a2a'], cocoa: ['코코아', '#1f1713', '#ffb38a', '#2e231d'],
  paper: ['신문', '#f1ede4', '#1b1b1e', '#faf7f0', '#1f1b16'], mono: ['흑백', '#ffffff', '#101010', '#ffffff', '#101010'], clay: ['찰흙', '#efe3d8', '#b5532f', '#fbf5ef', '#2b1a12'], pistachio: ['피스타치오', '#e6efd9', '#3f6b2a', '#f7fbf0', '#17230f'],
};
/** 테마 묶음(화면에서 이 순서로 보인다) */
export const THEME_GROUPS: [string, string[]][] = [['어두운', ['night', 'coal', 'pine', 'rosenight', 'lagoon', 'cocoa']], ['종이', ['paper', 'mono', 'clay', 'pistachio']], ['밝은', ['basic', 'white', 'lemon', 'orange', 'rose', 'sky']], ['진한', ['ink', 'forest', 'wine', 'choco', 'teal', 'plum']], ['파스텔', ['mint', 'peach', 'lilac', 'candy', 'baby', 'butter']],
  ['계절', ['spring', 'summer', 'autumn', 'winter', 'xmas', 'newyear']], ['자연', ['woods', 'sand', 'moss', 'ocean', 'sunset', 'grape']]];
const HEX = /^#[0-9a-f]{6}$/i;
/** 저장한 색 [바탕, 대표색, 카드, 글자]. 고른 적이 없으면 모두 빈 글 */
export const readTheme = (): [bg: string, ac: string, card: string, ink: string] => { try { const v = JSON.parse(localStorage.getItem('kkb-theme') ?? 'null') as unknown; if (Array.isArray(v) && HEX.test(String(v[0])) && HEX.test(String(v[1]))) return [String(v[0]), String(v[1]), HEX.test(String(v[2])) ? String(v[2]) : '', HEX.test(String(v[3])) ? String(v[3]) : '']; } catch { /* 기본 */ } return ['', '', '', '']; };
export function useTheme() { const el = document.documentElement; paintTheme(el, ...readTheme()); const [sh, dp] = readSkin(); paintSkin(el, sh, dp); try { if (el.style.cssText) localStorage.setItem('kkb-css', el.style.cssText); else localStorage.removeItem('kkb-css'); } catch { /* 다음에 열 때 잠깐 기본색이 보인다 */ } } // main.ts가 앱을 열자마자 이 글을 그대로 칠한다
/**
 * 스킨: 색 말고 모양(모서리 둥글기)과 깊이감(그림자). daisyUI 테마의 색과 모양을 한 묶음으로 두는 방식만 빌렸다(코드·값은 옮기지 않음).
 * 정해진 목록에서만 고른다. 기본(round, basic)은 아무것도 칠하지 않는다
 */
export const SHAPES: Record<string, [string, Record<string, string> | null]> = { round: ['둥근', null], square: ['반듯한', { '--r-ctl': '6px', '--r-card': '8px', '--r-sheet': '12px', '--r-field': '6px' }], soft: ['더 둥근', { '--r-ctl': '20px', '--r-card': '24px', '--r-sheet': '30px', '--r-field': '18px' }] };
export const DEPTHS: Record<string, [string, string | null]> = { basic: ['기본', null], flat: ['평평한', 'none'], deep: ['입체', '0 2px 4px rgb(16 16 16 / .08), 0 14px 30px -10px rgb(16 16 16 / .3)'] };
/** 테마마다 어울리는 모양(고른 뒤 바꿀 수 있다) */
export const THEME_SHAPE: Record<string, string> = { mono: 'square', paper: 'square', coal: 'square', rosenight: 'soft', cocoa: 'soft', white: 'square', ink: 'square', wine: 'square', choco: 'square', candy: 'soft', baby: 'soft', butter: 'soft', lilac: 'soft', peach: 'soft', mint: 'soft' };
export const readSkin = (): [string, string] => { try { const v = JSON.parse(localStorage.getItem('kkb-skin') ?? 'null') as unknown; if (Array.isArray(v) && Object.hasOwn(SHAPES, String(v[0])) && Object.hasOwn(DEPTHS, String(v[1]))) return [String(v[0]), String(v[1])]; } catch { /* 기본 */ } return ['round', 'basic']; };
export const setSkin = (shape: string, depth: string) => { if (!Object.hasOwn(SHAPES, shape) || !Object.hasOwn(DEPTHS, depth)) return; if (shape === 'round' && depth === 'basic') localStorage.removeItem('kkb-skin'); else localStorage.setItem('kkb-skin', JSON.stringify([shape, depth])); useTheme(); };
export function paintSkin(el: HTMLElement, shape: string, depth: string) {
  const s = el.style; for (const k of ['--r-ctl', '--r-card', '--r-sheet', '--r-field', '--shadow-1']) s.removeProperty(k);
  for (const [k, v] of Object.entries(SHAPES[shape]?.[1] ?? {})) s.setProperty(k, v);
  const d = DEPTHS[depth]?.[1]; if (d) s.setProperty('--shadow-1', d);
}
/** 한 요소에 테마 색을 칠한다. bg가 비면 기본색으로(칠한 것을 지운다). 견본 화면도 이것으로 칠해 앱 전체와 같게 보인다. 카드나 글자색을 읽히게 고쳤으면 true */
export function paintTheme(el: HTMLElement, bg: string, ac: string, card = '', ink = ''): boolean {
  const s = el.style; VARS.forEach((k) => s.removeProperty(k)); s.removeProperty('color-scheme');
  if (!bg) return false;
  const p = palette(bg, ac, card, ink); for (const [k, v] of Object.entries(p.vars)) s.setProperty(k, v);
  if (p.dark) s.setProperty('color-scheme', 'dark');
  return p.fixed;
}
/** 저장하고 바로 칠한다 */
export const setTheme = (bg: string, ac: string, card = '', ink = '') => { if (![bg, ac].every((x) => HEX.test(x)) || ![card, ink].every((x) => !x || HEX.test(x))) throw new Error('색을 다시 골라 주세요.'); localStorage.setItem('kkb-theme', JSON.stringify([bg, ac, card, ink])); useTheme(); };
export const resetTheme = () => { localStorage.removeItem('kkb-theme'); localStorage.removeItem('kkb-skin'); useTheme(); };
