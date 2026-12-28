/**
 * 내 현재 위치로 동네와 거리를 센다. 위치는 단추를 누른 때만 기기에서 받고, 셈도 이 기기 안에서만 한다. 어디에도 보내거나 저장하지 않는다.
 * 자료(places/spots.json): 통계청 통계지리정보서비스(SGIS) 행정동 경계(공공누리 제1유형)를 가공한 vuski/admdongkor(CC BY 4.0)에서 동마다 가운데 자리만 뽑음
 */
import { regions, shortSido, type Spot } from './region-sheet.ts';

export type At = readonly [number, number];
/** 동마다 가운데 자리. 순서는 regions.json과 같다 */
export interface Dong extends Spot { sgg: string; sido: string; at: At }
export const CREDIT = '동네 자리: 통계청 통계지리정보서비스(SGIS) 행정동 경계(공공누리 제1유형)를 가공한 vuski/admdongkor(CC BY 4.0)';
let all: Promise<Dong[]> | null = null, last: { at: At; t: number } | null = null;
export const readDongs = (R: { p: string[]; g: [number, string, string[]][] }, S: string[]): Dong[] => R.g.flatMap(([p, sgg, names], i) => { const l = (S[i] ?? '').split(';'), sido = shortSido(R.p[p]!); return names.flatMap((name, j): Dong[] => { const [a, b] = (l[j] ?? '').split(',').map(Number); return a && b ? [{ name, wide: `${sido} ${sgg}`, sgg, sido, at: [a / 1000, b / 1000] }] : []; }); });
export const dongs = () => (all ??= Promise.all([regions(), fetch('./places/spots.json').then((r) => { if (!r.ok) throw new Error('spots'); return r.json() as Promise<string[]>; })]).then(([R, S]) => readDongs(R, S)).catch((e) => { all = null; throw e; }));

/** 두 자리 사이의 거리(m) */
export function meters(a: At, b: At): number { const r = Math.PI / 180, x = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12_742_000 * Math.asin(Math.sqrt(x)); }
/** 가장 가까운 동. 나라 밖처럼 30km 안에 동이 없으면 없음 */
export function nearest(list: readonly Dong[], at: At): Dong | null { let best: Dong | null = null, m = 30_000; for (const d of list) { const n = meters(at, d.at); if (n < m) { m = n; best = d; } } return best; }
const cut = (s: string) => s.replace(/제?[\d·]+(?=동$)/, '');
/** 가게가 적은 동네나 주소에서 동을 찾는다. 같은 이름의 동이 여러 시·군·구에 있는데 어디인지 적지 않았으면 모르는 것으로 둔다 */
export function spotsIn(list: readonly Dong[], text: string): Dong[] {
  const words = new Set(text.split(/[\s,()·/]+/).filter(Boolean)), cuts = new Set([...words].map(cut)), has = (d: Dong) => words.has(d.name) || cuts.has(cut(d.name));
  const by = new Map<string, Dong[]>(); for (const d of list) if (has(d)) { const k = cut(d.name); by.set(k, [...(by.get(k) ?? []), d]); }
  return [...by.values()].flatMap((l) => { const named = l.filter((d) => text.includes(d.sgg)), wide = named.length ? named : l.filter((d) => words.has(d.sido)), use = wide.length ? wide : l; return new Set(use.map((d) => d.wide)).size === 1 ? use : []; });
}
/** 내 자리에서 가게가 적은 동네까지. same: 내가 있는 동과 같은 동네 */
export function howFar(list: readonly Dong[], at: At, text: string): { m: number; same: boolean } | null {
  const l = spotsIn(list, text); if (!l.length) return null; const mine = nearest(list, at);
  return { m: Math.min(...l.map((d) => meters(at, d.at))), same: !!mine && l.some((d) => d.wide === mine.wide && cut(d.name) === cut(mine.name)) };
}
export const farText = (m: number) => m < 950 ? `${Math.max(1, Math.round(m / 100)) * 100}m` : `${(m / 1000).toFixed(m < 9950 ? 1 : 0)}km`;

/** 기기에 지금 자리를 묻는다. 5분 안에 물었으면 그 값을 쓴다(앱을 닫으면 사라진다) */
export async function locate(): Promise<At> {
  if (last && Date.now() - last.t < 300_000) return last.at;
  if (!('geolocation' in navigator)) throw new Error('이 기기에서는 현재 위치를 쓸 수 없어요. 지역을 직접 골라 주세요.');
  const p = await new Promise<GeolocationPosition>((ok, no) => navigator.geolocation.getCurrentPosition(ok, (e) => no(new Error(e.code === 1 ? '위치 권한이 꺼져 있어요. 휴대폰 설정에서 켜거나 지역을 직접 골라 주세요.' : '지금 위치를 찾지 못했어요. 잠시 뒤 다시 누르거나 지역을 직접 골라 주세요.')), { enableHighAccuracy: false, timeout: 15_000, maximumAge: 300_000 }));
  last = { at: [p.coords.latitude, p.coords.longitude], t: Date.now() }; return last.at;
}
/** 지금 자리와 그 동네 */
export async function hereNow(): Promise<{ at: At; spot: Dong; list: Dong[] }> {
  const at = await locate(), list = await dongs().catch(() => { throw new Error('지역 목록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.'); }), spot = nearest(list, at);
  if (!spot) throw new Error('지금 있는 곳 가까이에 우리나라 동네가 없어요. 지역을 직접 골라 주세요.'); return { at, spot, list };
}
