/** 고른 색 네 개(바탕, 대표색, 카드, 글자)로 앱 전체에 쓰는 색을 모두 만든다. 어떤 색을 골라도 글자는 4.5:1 이상으로 읽히게 맞춘다 */
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** a에 b를 t만큼(0~1) 섞는다 */
export const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, '0')).join(''); };
/** 밝기 0~1 (WCAG 상대 휘도) */
export const lum = (hex: string) => { const c = rgb(hex).map((n) => { const v = n / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!; };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** 어두운 상자(design.css의 --deep) */
const DEEP = '#1b1b1e', BLACK = '#101010', WHITE = '#ffffff';
/** 이 바탕 위에서 더 잘 보이는 글자색. 중간 밝기에서는 새까만 색을 써야 4.5:1이 된다 */
export const inkOn = (hex: string) => (contrast(hex, WHITE) >= contrast(hex, '#000000') ? WHITE : contrast(hex, BLACK) >= 4.5 ? BLACK : '#000000');
/** from에서 to 쪽으로 옮겨 가며 모든 바탕에서 need 이상이 되는 첫 색 */
const until = (from: string, to: string, on: string[], need = 4.5) => { for (let t = 0; t < 1; t += 0.05) { const c = mix(from, to, t); if (on.every((b) => contrast(c, b) >= need)) return c; } return to; };
export interface Palette { vars: Record<string, string>; dark: boolean; /** 고른 카드색이나 글자색이 안 읽혀서 고쳤으면 true */ fixed: boolean }
export function palette(bg: string, ac: string, card = '', ink = ''): Palette {
  const auto = inkOn(bg), dark = auto === WHITE, far = dark ? WHITE : '#000000', soft = dark ? '#f4f4f1' : BLACK;
  // 카드: 고른 색이 바탕과 밝기가 반대면 글자색 하나로 둘 다 읽을 수 없어서 바탕 쪽으로 당긴다
  const wantCard = card || (dark ? mix(bg, WHITE, 0.08) : WHITE), surface = until(wantCard, bg, [far], Math.min(7, contrast(bg, far))), sub = until(mix(surface, far, 0.08), surface, [far], Math.min(7, contrast(surface, far)));
  const all = [bg, surface, sub], wantInk = ink || soft, one = until(wantInk, far, all, 7);
  const wash = until(mix(surface, ac, dark ? 0.2 : 0.22), surface, [one]), accentInk = until(ac, one, [...all, wash]);
  const line = mix(surface, one, 0.13), ink2 = until(mix(one, surface, 0.26), one, all, 6), ink3 = until(mix(one, surface, 0.36), one, all);
  const vars: Record<string, string> = {
    '--theme-bg': bg, '--bg': bg, '--surface': surface, '--surface-2': sub, '--line': line, '--ink': one, '--ink-2': ink2, '--ink-3': ink3,
    '--warm': wash, '--warm-ink': accentInk, '--mark': until(ac, surface, [one], 8), '--lime-up': until(ac, WHITE, [dark ? mix(surface, WHITE, 0.07) : DEEP]), // 제목 밑 형광펜: 글자가 묻히지 않게
    '--lime': ac, '--lime-press': mix(ac, '#000000', 0.15), '--on-lime': inkOn(ac), '--lime-ink': accentInk, '--lime-wash': wash,
    // 아래 막대와 회사 정보는 어두운 묶음에서 색을 되돌리는 자리라 이름을 따로 둔다
    '--t-ink': one, '--t-ink-2': ink2, '--t-ink-3': ink3, '--t-surface': surface, '--t-surface-2': sub, '--t-line': line, '--t-lime-ink': one,
  };
  if (dark) Object.assign(vars, { '--deep': mix(surface, WHITE, 0.07), '--hot': '#ff9a76', '--red': '#ff9a76', '--on-hot': BLACK, '--live': '#ff9a90', '--edge': 'rgb(255 255 255 / .06)', '--danger': '#ff9a90',
    '--chart-1': '#46c28a', '--chart-2': '#a194ff', '--chart-3': '#f7a955', '--chart-4': '#f2789f', '--chart-5': '#bcd94a', '--chart-6': '#a9a9b2' });
  return { vars, dark, fixed: (!!card && surface !== card.toLowerCase()) || (!!ink && one !== ink.toLowerCase()) };
}
export const VARS = Object.keys(palette('#000000', '#ffffff').vars); // 어두울 때만 있는 것까지 모두
