/** 식물 일지와 하루 기록의 규칙. 화면과 저장소는 모른다 */
import { isDay, photoOf, str } from '../talk/app/own.ts';

type Raw = Record<string, unknown>;
const id = (v: unknown) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : crypto.randomUUID();
const every = (v: unknown, label: string) => { const n = Number(v || 0); if (!Number.isInteger(n) || n < 0 || n > 365) throw new Error(`${label} 간격은 1일부터 365일까지 적어 주세요.`); return n; };

/* ── 식물 일지 ── */
export const PLOGS = { water: '물 주기', feed: '비료', repot: '분갈이', prune: '가지치기', bug: '병해충', grow: '키 재기', harvest: '수확', diary: '일기' } as const;
export type PlantLogKind = keyof typeof PLOGS;
/** water, feed: 며칠마다 줄지(0이면 알리지 않음) */
export interface Plant { id: string; t: 'plant'; name: string; kind: string; place: string; from: string; water: number; feed: number; photo: string }
export interface PlantLog { id: string; t: 'log'; plant: string; kind: PlantLogKind; date: string; value: number; note: string; photo: string }
export function cleanPlant(v: Raw): Plant {
  const name = str(v.name, 20); if (!name) throw new Error('식물 이름을 적어 주세요.');
  return { id: id(v.id), t: 'plant', name, kind: str(v.kind, 30), place: str(v.place, 20), from: isDay(v.from) ? v.from : '', water: every(v.water, '물 주는'), feed: every(v.feed, '비료 주는'), photo: photoOf(v.photo) };
}
export function cleanPlantLog(v: Raw): PlantLog {
  if (!isDay(v.date)) throw new Error('날짜를 골라 주세요.');
  const kind = Object.hasOwn(PLOGS, String(v.kind)) ? v.kind as PlantLogKind : 'diary', value = Number(v.value || 0);
  if (!(value >= 0 && value <= 100_000)) throw new Error('숫자를 확인해 주세요.');
  if (kind === 'grow' && !value) throw new Error('키를 숫자로 적어 주세요.');
  return { id: id(v.id), t: 'log', plant: id(v.plant), kind, date: v.date, value, note: str(v.note, 1000), photo: photoOf(v.photo) };
}
export interface Due { plant: Plant; kind: 'water' | 'feed'; left: number }
const num = (d: string) => Date.parse(`${d}T00:00:00Z`) / 864e5;
/** 언제 줄 차례인지. left가 0 이하면 오늘 할 일. 한 번도 안 적었으면 오늘 할 일로 본다 */
export function dueOf(plants: readonly Plant[], logs: readonly PlantLog[], today: string): Due[] {
  return plants.flatMap((p) => (['water', 'feed'] as const).flatMap((kind): Due[] => {
    if (!p[kind]) return [];
    const last = logs.reduce((m, x) => x.plant === p.id && x.kind === kind && x.date > m ? x.date : m, '');
    return [{ plant: p, kind, left: last ? num(last) + p[kind] - num(today) : 0 }];
  })).sort((a, b) => a.left - b.left);
}

/* ── 하루 기록: 날마다 한 장 ── */
export const MOODS = ['힘든 날', '처진 날', '보통인 날', '좋은 날', '신난 날'] as const;
/** id가 곧 날짜라 하루에 한 장만 있다 */
export interface DayNote { id: string; mood: number; text: string; thanks: string; photo: string }
export function cleanDay(v: Raw, today: string): DayNote {
  if (!isDay(v.id)) throw new Error('날짜를 골라 주세요.'); if (v.id > today) throw new Error('아직 오지 않은 날은 적을 수 없어요.');
  const mood = Number(v.mood); if (!Number.isInteger(mood) || mood < 1 || mood > 5) throw new Error('오늘 기분을 골라 주세요.');
  return { id: v.id, mood, text: str(v.text, 3000), thanks: str(v.thanks, 200), photo: photoOf(v.photo) };
}
/** 달력 칸: 첫 주 앞은 빈 칸('') */
export function monthCells(ym: string): string[] {
  const [y, m] = ym.split('-').map(Number) as [number, number], first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [...Array<string>(first).fill(''), ...Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)];
}
export const shiftMonth = (ym: string, by: number) => { const [y, m] = ym.split('-').map(Number) as [number, number]; return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7); };
export const ASKS = ['오늘 가장 오래 생각한 것은?', '오늘 나를 웃게 한 일은?', '오늘 새로 알게 된 것은?', '오늘 먹은 것 가운데 가장 맛있던 것은?', '오늘 고마웠던 사람은?', '오늘 잘한 일 한 가지는?', '내일의 나에게 부탁하고 싶은 것은?', '오늘 본 것 가운데 기억하고 싶은 장면은?', '오늘 미뤄 둔 일이 있다면?', '오늘 하루에 제목을 붙인다면?', '오늘 들은 말 가운데 남은 말은?', '오늘 몸은 어땠나요?', '오늘 쉬는 시간은 어떻게 보냈나요?', '요즘 기다리는 일은?'] as const;
export const askOf = (day: string) => ASKS[((num(day) % ASKS.length) + ASKS.length) % ASKS.length]!;
