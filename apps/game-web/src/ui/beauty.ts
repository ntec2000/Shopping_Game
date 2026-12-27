/** 얼굴 보정 값. 사진과 영상 통화가 함께 쓴다 (그리는 일은 beauty-gl.ts) */
export interface Beauty { smooth: number; bright: number; warm: number; blush: number; eyes: number; slim: number; under: number; lip: number; lipColor: string } // 0~1
export type BeautyKey = Exclude<keyof Beauty, 'lipColor'>;
export const LIPS: readonly [color: string, name: string][] = [['#c43c4e', '체리'], ['#e0707a', '로즈'], ['#b5523b', '코랄 브라운'], ['#d8437f', '핑크'], ['#8f2f3f', '말린 장미']];
export const NONE: Beauty = { smooth: 0, bright: 0, warm: 0, blush: 0, eyes: 0, slim: 0, under: 0, lip: 0, lipColor: LIPS[0]![0] };
/** 세기 100일 때의 값. 본인으로 보이게 약하게 정했다 */
export const PRESETS = {
  soft: ['자연스럽게', { ...NONE, smooth: .45, bright: .22, warm: .1, blush: .12, eyes: .05, slim: .05, under: .3, lip: .1, lipColor: '#e0707a' }],
  young: ['젊게', { ...NONE, smooth: .75, bright: .3, warm: .12, blush: .16, eyes: .15, slim: .18, under: .6, lip: .14, lipColor: '#e0707a' }],
  pretty: ['예쁘게', { ...NONE, smooth: .6, bright: .32, warm: .12, blush: .35, eyes: .3, slim: .32, under: .4, lip: .32 }],
  fresh: ['환하게', { ...NONE, smooth: .4, bright: .55, warm: .04, blush: .1, under: .4, lip: .1, lipColor: '#e0707a' }],
} as const satisfies Record<string, readonly [string, Beauty]>;
export type PresetKey = keyof typeof PRESETS;
/** 항목별 막대. 끝값은 본인으로 보이는 데까지만(과한 보정 막기) */
export const KNOBS: readonly [BeautyKey, string, number][] = [['smooth', '피부 결', .8], ['bright', '밝기', .6], ['warm', '따뜻한 색', .5], ['under', '눈 밑 밝게', .7], ['eyes', '눈 크기', .4], ['slim', '턱선', .4], ['blush', '볼 색', .6], ['lip', '입술 색', .6]];

export function scaleBeauty(b: Beauty, k: number): Beauty { const o = { ...b }; for (const [key] of KNOBS) o[key] = b[key] * k; return o; }
/** 저장한 값을 읽는다. 이상한 값은 버리고 한계를 넘지 않게 한다 */
export function readBeauty(v: unknown): Beauty | null {
  if (!v || typeof v !== 'object') return null; const x = v as Record<string, unknown>, o = { ...NONE }; if (typeof x.smooth !== 'number') return null;
  for (const [key, , max] of KNOBS) { const n = x[key]; if (typeof n === 'number' && Number.isFinite(n)) o[key] = Math.min(max, Math.max(0, n)); }
  if (LIPS.some(([c]) => c === x.lipColor)) o.lipColor = x.lipColor as string; return o;
}
const KEY = 'kkb-beauty-mine';
let mine: Beauty | null | undefined; // 영상은 장면마다 읽으므로 한 번만 연다
export function myBeauty(): Beauty | null { if (mine === undefined) try { mine = readBeauty(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { mine = null; } return mine; }
export function saveMyBeauty(b: Beauty) { mine = readBeauty(b); try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { /* 이번에만 쓴다 */ } }
