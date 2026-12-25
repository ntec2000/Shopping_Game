/** 지도 탐험 퀴즈 규칙. 문제는 public/quizpack/<묶음>.json이라, 파일만 바꾸면 문제가 바뀐다 */
export type Q =
  | { t: 'map'; q: string; name: string; at: [number, number]; why: string }
  | { t: 'pick'; q: string; a: string[]; why: string } // 첫째가 정답
  | { t: 'order'; q: string; a: string[]; why: string }; // 적힌 차례가 정답
export interface Pack { id: string; name: string; about: string; map: 'korea' | 'world' | null; items: Q[] }
/** 지도 그림. 화면 좌표 = (경도 - lon) * kx, (lat - 위도) * ky */
export interface GeoMap { w: number; h: number; lon: number; lat: number; kx: number; ky: number; land: string; near?: string; by: string }
export const PACKS = ['korea', 'world', 'science', 'common'] as const;
export const ROUND = 10;

/** 바깥에서 바꿔 넣은 파일이 잘못되어도 멈추지 않게, 모양이 맞는 문제만 남긴다 */
export function readPack(x: unknown): Pack {
  const p = x as Partial<Pack> | null; if (!p || typeof p !== 'object' || !Array.isArray(p.items)) throw new Error('quizpack');
  const s = (v: unknown): v is string => typeof v === 'string' && !!v.trim(), map = p.map === 'korea' || p.map === 'world' ? p.map : null;
  const items = (p.items as Partial<{ t: string; q: string; why: string; name: string; at: number[]; a: string[] }>[]).filter((i) => !!i && s(i.q) && s(i.why) && (i.t === 'map'
    ? !!map && s(i.name) && Array.isArray(i.at) && i.at.length === 2 && i.at.every(Number.isFinite)
    : (i.t === 'pick' || i.t === 'order') && Array.isArray(i.a) && i.a.length === 4 && i.a.every(s) && new Set(i.a).size === 4)) as Q[];
  if (items.length < ROUND) throw new Error('quizpack');
  return { id: String(p.id), name: String(p.name), about: String(p.about), map, items };
}
const mix = <T,>(a: T[], rng: () => number) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
/** 한 판 열 문제: 지도가 있으면 지도 여섯, 순서 둘, 고르기 둘. 없으면 순서 넷, 고르기 여섯. 모자라면 다른 종류로 채운다 */
export function draw(p: Pack, rng: () => number = Math.random): Q[] {
  const by = (t: Q['t']) => mix(p.items.filter((i) => i.t === t), rng), got = [...by('map').slice(0, 6), ...by('order').slice(0, p.map ? 2 : 4)];
  got.push(...by('pick').slice(0, ROUND - got.length)); if (got.length < ROUND) got.push(...mix(p.items.filter((i) => !got.includes(i)), rng).slice(0, ROUND - got.length));
  return mix(got, rng);
}
/** 보기를 섞는다. 순서 문제는 처음부터 정답 차례로 놓이지 않게 한다 */
export function shown(q: Q, rng: () => number = Math.random): string[] { if (q.t === 'map') return []; let a = mix([...q.a], rng); if (q.t === 'order' && a.every((x, i) => x === q.a[i])) a = [...a.slice(1), a[0]!]; return a; }
/** 두 곳 사이 거리(km) */
export function km([x1, y1]: [number, number], [x2, y2]: [number, number]) {
  const r = Math.PI / 180, a = Math.sin((y2 - y1) * r / 2) ** 2 + Math.cos(y1 * r) * Math.cos(y2 * r) * Math.sin((x2 - x1) * r / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}
/** 지도 점수: 가까우면 100점, 멀수록 줄어 0점 */
const REACH = { korea: [15, 160], world: [350, 4000] } as const;
export const mapScore = (d: number, m: 'korea' | 'world') => { const [a, b] = REACH[m]; return Math.round(100 * Math.max(0, Math.min(1, (b - d) / (b - a)))); };
export const orderScore = (mine: string[], right: string[]) => right.filter((x, i) => mine[i] === x).length * 25;
export const toXY = (m: GeoMap, [lon, lat]: [number, number]): [number, number] => [(lon - m.lon) * m.kx, (m.lat - lat) * m.ky];
export const toLonLat = (m: GeoMap, x: number, y: number): [number, number] => [x / m.kx + m.lon, m.lat - y / m.ky];
