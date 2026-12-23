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

/** 앱 색 테마: 바탕색과 강조색(단추, 연두 자리). 글자색은 바탕에 맞춰 검정이나 흰색으로 저절로 정한다 */
export const THEMES: Record<string, [string, string, string]> = {
  basic: ['기본', '#f4f4f1', '#d8f34e'], white: ['하양과 검정', '#ffffff', '#1b1b1e'], lemon: ['레몬', '#fffbe6', '#ffd43b'], orange: ['오렌지', '#fff6ee', '#ff9f43'], rose: ['장미', '#fff1f4', '#f0547a'], sky: ['하늘', '#eef6ff', '#7cc4ff'],
  ink: ['먹색', '#f4f4f1', '#101010'], forest: ['짙은 숲', '#f3f6f1', '#1f6f43'], wine: ['와인', '#fbf4f4', '#7a1f2b'], choco: ['초콜릿', '#f8f4f0', '#5a3a22'], teal: ['청록', '#f0f7f7', '#0f6e6e'], plum: ['자두', '#f7f2f7', '#6b2a5e'],
  mint: ['민트', '#effbf6', '#6fe0b8'], peach: ['복숭아', '#fff4ee', '#ffb38a'], lilac: ['라벤더', '#f6f3ff', '#b9a6ff'], candy: ['솜사탕', '#fff3f8', '#ffb3d1'], baby: ['아기 하늘', '#f1f8ff', '#a7d3ff'], butter: ['버터', '#fffbea', '#ffe08a'],
  spring: ['봄 벚꽃', '#fff5f7', '#ff8fab'], summer: ['여름 바다', '#effaff', '#25b4e8'], autumn: ['가을 단풍', '#fff6ef', '#e8742a'], winter: ['겨울 눈', '#f5f8fb', '#7a9cc6'], xmas: ['크리스마스', '#f7faf5', '#d63a3a'], newyear: ['설날', '#fdf8f1', '#c8102e'],
  woods: ['숲속', '#f2f7f0', '#5bb36a'], sand: ['모래', '#faf6ef', '#d6a65c'], moss: ['이끼', '#f4f6ee', '#8aa83b'], ocean: ['바다', '#eef8fa', '#3aa6b9'], sunset: ['노을', '#fff4ee', '#ff7a59'], grape: ['포도', '#f5f1ff', '#7c5ce6'],
};
/** 테마 묶음(화면에서 이 순서로 보인다) */
export const THEME_GROUPS: [string, string[]][] = [['밝은', ['basic', 'white', 'lemon', 'orange', 'rose', 'sky']], ['진한', ['ink', 'forest', 'wine', 'choco', 'teal', 'plum']], ['파스텔', ['mint', 'peach', 'lilac', 'candy', 'baby', 'butter']],
  ['계절', ['spring', 'summer', 'autumn', 'winter', 'xmas', 'newyear']], ['자연', ['woods', 'sand', 'moss', 'ocean', 'sunset', 'grape']]];
const HEX = /^#[0-9a-f]{6}$/i;
/** 밝기 0~1 (WCAG 상대 휘도) */
export const lum = (hex: string) => { const c = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!; };
/** 이 바탕 위에서 더 잘 보이는 글자색 */
export const inkOn = (hex: string) => ((lum(hex) + 0.05) / 0.05 >= 1.05 / (lum(hex) + 0.05) ? '#101010' : '#ffffff');
/** 흰 바탕 위 글자로 써도 되는지(대비 4.5 이상). 안 되면 강조색 글자 대신 검정을 쓴다 */
export const readableOnWhite = (hex: string) => 1.05 / (lum(hex) + 0.05) >= 4.5;
export const readTheme = (): [string, string] => { try { const v = JSON.parse(localStorage.getItem('kkb-theme') ?? 'null') as unknown; if (Array.isArray(v) && HEX.test(String(v[0])) && HEX.test(String(v[1])) && lum(String(v[0])) >= 0.6) return [String(v[0]), String(v[1])]; } catch { /* 기본 */ } return ['', '']; };
export function useTheme() { const [bg, ac] = readTheme(); paintTheme(document.documentElement, bg, ac); const [sh, dp] = readSkin(); paintSkin(document.documentElement, sh, dp); }
/**
 * 스킨: 색 말고 모양(모서리 둥글기)과 깊이감(그림자). daisyUI 테마의 색과 모양을 한 묶음으로 두는 방식만 빌렸다(코드·값은 옮기지 않음).
 * 정해진 목록에서만 고른다. 기본(round, basic)은 아무것도 칠하지 않는다
 */
export const SHAPES: Record<string, [string, Record<string, string> | null]> = { round: ['둥근', null], square: ['반듯한', { '--r-ctl': '6px', '--r-card': '8px', '--r-sheet': '12px', '--r-field': '6px' }], soft: ['더 둥근', { '--r-ctl': '20px', '--r-card': '24px', '--r-sheet': '30px', '--r-field': '18px' }] };
export const DEPTHS: Record<string, [string, string | null]> = { basic: ['기본', null], flat: ['평평한', 'none'], deep: ['입체', '0 2px 4px rgb(16 16 16 / .08), 0 14px 30px -10px rgb(16 16 16 / .3)'] };
/** 테마마다 어울리는 모양(고른 뒤 바꿀 수 있다) */
export const THEME_SHAPE: Record<string, string> = { white: 'square', ink: 'square', wine: 'square', choco: 'square', candy: 'soft', baby: 'soft', butter: 'soft', lilac: 'soft', peach: 'soft', mint: 'soft' };
export const readSkin = (): [string, string] => { try { const v = JSON.parse(localStorage.getItem('kkb-skin') ?? 'null') as unknown; if (Array.isArray(v) && Object.hasOwn(SHAPES, String(v[0])) && Object.hasOwn(DEPTHS, String(v[1]))) return [String(v[0]), String(v[1])]; } catch { /* 기본 */ } return ['round', 'basic']; };
export const setSkin = (shape: string, depth: string) => { if (!Object.hasOwn(SHAPES, shape) || !Object.hasOwn(DEPTHS, depth)) return; if (shape === 'round' && depth === 'basic') localStorage.removeItem('kkb-skin'); else localStorage.setItem('kkb-skin', JSON.stringify([shape, depth])); useTheme(); };
export function paintSkin(el: HTMLElement, shape: string, depth: string) {
  const s = el.style; for (const k of ['--r-ctl', '--r-card', '--r-sheet', '--r-field', '--shadow-1']) s.removeProperty(k);
  for (const [k, v] of Object.entries(SHAPES[shape]?.[1] ?? {})) s.setProperty(k, v);
  const d = DEPTHS[depth]?.[1]; if (d) s.setProperty('--shadow-1', d);
}
/** 한 요소에 테마 색을 칠한다. bg가 비면 기본색으로(칠한 것을 지운다). 견본 화면도 이것으로 칠해 앱 전체와 같게 보인다 */
export function paintTheme(el: HTMLElement, bg: string, ac: string) {
  const s = el.style, keys = ['--theme-bg', '--lime', '--lime-press', '--on-lime', '--lime-ink', '--lime-wash'];
  if (!bg) { keys.forEach((k) => s.removeProperty(k)); return; }
  s.setProperty('--theme-bg', bg); s.setProperty('--lime', ac); s.setProperty('--lime-press', `color-mix(in srgb, ${ac} 85%, #000)`); s.setProperty('--on-lime', inkOn(ac));
  s.setProperty('--lime-ink', readableOnWhite(ac) ? ac : '#101010'); s.setProperty('--lime-wash', `color-mix(in srgb, ${ac} 22%, #fff)`);
}
/** 바탕은 밝은 색만 (카드와 글자가 흰 바탕 기준이라 어두우면 안 보인다) */
/** 바탕이 어두우면 흰색을 섞어 밝게 한다(카드와 글자가 흰 바탕 기준이라). 바꿨으면 true */
export function brighten(hex: string): [string, boolean] {
  if (!HEX.test(hex) || lum(hex) >= 0.6) return [hex, false];
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let k = 0.1; k <= 1; k += 0.05) { const m = '#' + c.map((v) => Math.round(v + (255 - v) * k).toString(16).padStart(2, '0')).join(''); if (lum(m) >= 0.6) return [m, true]; }
  return ['#ffffff', true];
}
/** 저장하고 바로 칠한다. 어두운 바탕은 저절로 밝게 고쳐 저장하고, 고친 바탕을 돌려준다 */
export const setTheme = (bg: string, ac: string): string => { if (!HEX.test(bg) || !HEX.test(ac)) throw new Error('색을 다시 골라 주세요.'); const [b] = brighten(bg); localStorage.setItem('kkb-theme', JSON.stringify([b, ac])); useTheme(); return b; };
export const resetTheme = () => { localStorage.removeItem('kkb-theme'); localStorage.removeItem('kkb-skin'); useTheme(); };
