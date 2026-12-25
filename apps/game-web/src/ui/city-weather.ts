/** 도시 날씨 자료: 톡 서버가 기상청 예보를 줄여 준다(talk-api/city-weather.php). 고른 도시는 이 기기에만 적고, 위치는 묻지 않는다 */
export type Sky = 'sun' | 'cloud' | 'rain' | 'snow';
export interface Hour { at: string; temp: number; sky: Sky; text: string; pop: number | null; rain: number | null; snow: number | null; hum: number | null; wind: number | null; dir: string }
export interface Day { date: string; min: number; max: number; pop: number; sky: Sky }
export interface CityWeather { city: string; at: string; hours: Hour[]; days: Day[] }
/** 서버의 Weather::CITIES와 같은 이름표 */
export const CITIES: Record<string, string> = { seoul: '서울', incheon: '인천', suwon: '수원', chuncheon: '춘천', gangneung: '강릉', cheongju: '청주', daejeon: '대전', sejong: '세종', jeonju: '전주', gwangju: '광주', mokpo: '목포', yeosu: '여수', daegu: '대구', andong: '안동', pohang: '포항', ulleung: '울릉도', ulsan: '울산', busan: '부산', changwon: '창원', jeju: '제주' };

const KEY = 'kkb-weather', kept = new Map<string, { at: number; w: Promise<CityWeather> }>();
/** 고른 도시(여덟 곳까지). 첫 도시가 위젯에 보인다 */
export function myCities(): string[] { let l: string[] = []; try { l = [...new Set((localStorage.getItem(KEY) ?? '').split(','))].filter((x) => Object.hasOwn(CITIES, x)).slice(0, 8); } catch { /* 이번만 */ } return l.length ? l : ['seoul']; }
export function setCities(l: readonly string[]) { try { localStorage.setItem(KEY, l.join(',')); } catch { /* 이번만 */ } }

/** 지난 시간은 뺀다. 지금 시간이 맨 앞 */
export const fromNow = (hours: readonly Hour[], now: number) => hours.filter((x) => Date.parse(x.at) > now - 3_600_000);
/** 5분 동안은 다시 부르지 않는다 */
export function cityWeather(city: string): Promise<CityWeather> {
  const k = kept.get(city); if (k && Date.now() - k.at < 300_000) return k.w;
  const w = fetch(`/talk-api/city-weather.php?city=${encodeURIComponent(city)}`, { credentials: 'omit', signal: AbortSignal.timeout(15_000) }).then(async (r) => {
    if (!r.ok) throw new Error('날씨를 불러오지 못했어요.');
    const v = await r.json() as CityWeather, now = fromNow(v.hours, Date.now()); if (!now.length) throw new Error('날씨를 불러오지 못했어요.');
    return { ...v, hours: now };
  });
  w.catch(() => kept.delete(city)); kept.set(city, { at: Date.now(), w }); return w;
}
/** 체감 온도(기상청 겨울 식: 10도 아래이고 바람이 초속 1.3m보다 셀 때). 그 밖에는 보이지 않는다 */
export function feels(t: number, wind: number | null): number | null { const v = (wind ?? 0) * 3.6; return t <= 10 && v >= 4.8 ? Math.round(13.12 + .6215 * t - 11.37 * v ** .16 + .3965 * v ** .16 * t) : null; }
export const seoulDay = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
/** 오늘 칸. 자정 무렵 오늘 예보가 없으면 첫 칸 */
export const todayOf = (days: readonly Day[], now: number): Day => days.find((d) => d.date === seoulDay(now)) ?? days[0]!;
/** 해가 졌는지. 우리나라 가운데(북위 36.5도, 동경 127.8도)의 해 뜨고 지는 때를 어림한다(도시마다 10분 남짓 다르다) */
export function isNight(ms: number): boolean {
  const d = new Date(ms + 9 * 3_600_000), day = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000;
  const tilt = -.409 * Math.cos(2 * Math.PI * (day + 10) / 365), half = Math.acos(-Math.tan(.637) * Math.tan(tilt)) * 12 / Math.PI, h = d.getUTCHours() + d.getUTCMinutes() / 60;
  return Math.abs(h - 12.48) > half;
}
