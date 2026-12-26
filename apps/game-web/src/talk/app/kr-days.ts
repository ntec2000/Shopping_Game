/** 우리나라 달력의 날: 공휴일(대체공휴일까지), 국경일, 24절기, 명절과 삼복, 기념일. 모두 기기 안에서 계산한다.
 *  규칙: 관공서의 공휴일에 관한 규정(2026년부터 노동절·제헌절 포함), 각종 기념일 등에 관한 규정 별표. 음력은 브라우저의 단기력(dangi) 달력.
 *  shortcut: 임시공휴일은 정부가 정할 때마다 EXTRA에 더한다 */
export type DayKind = 'off' | 'term' | 'day';
/** off 쉬는 날(빨강), term 절기, day 기념일·명절 */
export interface KrDay { name: string; kind: DayKind }
export const keyOf = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
const DAY = 86_400_000, at = (k: string) => Date.parse(`${k}T00:00:00Z`), add = (k: string, n: number) => new Date(at(k) + n * DAY).toISOString().slice(0, 10), dow = (k: string) => new Date(at(k)).getUTCDay();
/** 정해진 선거일과 임시공휴일 */
const EXTRA: Record<string, string> = { '2022-03-09': '대통령 선거일', '2022-06-01': '지방선거일', '2023-10-02': '임시공휴일', '2024-04-10': '국회의원 선거일', '2024-10-01': '임시공휴일', '2025-01-27': '임시공휴일', '2025-06-03': '대통령 선거일', '2026-06-03': '지방선거일', '2028-04-12': '국회의원 선거일' };

/** 해의 황경(도). 큰 섭동까지 넣은 어림식이라 절기 시각이 몇 분 안으로 맞는다(2021~2028년을 천문연구원 자료와 맞춰 봄) */
function sunAt(ms: number): number {
  const jd = ms / DAY + 2440587.5 + 69 / 86400, t = (jd - 2451545) / 36525, r = Math.PI / 180, m = (357.52911 + 35999.05029 * t - .0001537 * t * t) * r, s = (a: number, b: number) => Math.sin((a + b * t) * r);
  return 280.46646 + 36000.76983 * t + .0003032 * t * t + (1.914602 - .004817 * t) * Math.sin(m) + (.019993 - .000101 * t) * Math.sin(2 * m) + .000289 * Math.sin(3 * m)
    + .00134 * s(153.23 + 90, 22518.7541) + .00154 * s(216.57 + 90, 45037.5082) + .002 * s(312.69 + 90, 32964.3577) + .00179 * s(350.74, 445267.1142) + .00178 * s(251.39, 20.2) - .00569 - .00478 * s(125.04, -1934.136);
}
const TERMS = ['소한', '대한', '입춘', '우수', '경칩', '춘분', '청명', '곡우', '입하', '소만', '망종', '하지', '소서', '대서', '입추', '처서', '백로', '추분', '한로', '상강', '입동', '소설', '대설', '동지'];
/** 자정 몇 분 앞뒤라 어림식이 하루 어긋나는 절기 */
const FIX: Record<string, string> = { '2023소한': '2023-01-06', '2023하지': '2023-06-21' };
/** 그해 24절기의 날짜(한국 시각) */
export function termsOf(y: number): [string, string][] {
  return TERMS.map((name, i) => {
    const want = 285 + 15 * i; let t = Date.UTC(y, 0, 5.6) + i * 15.2184 * DAY;
    for (let k = 0; k < 6; k++) { const off = ((want - sunAt(t)) % 360 + 540) % 360 - 180; t += off / 360 * 365.2422 * DAY; }
    return [name, FIX[y + name] ?? new Date(t + 9 * 3_600_000).toISOString().slice(0, 10)];
  });
}
let lunarText: Intl.DateTimeFormat | null = null;
/** 그해 양력 날짜 가운데 음력 m월 d일(윤달은 뺀다). 단기력을 모르는 기기면 빈 값 */
export function lunarDays(y: number): Map<string, string> {
  const out = new Map<string, string>(); lunarText ??= new Intl.DateTimeFormat('en-u-ca-dangi', { month: 'numeric', day: 'numeric', timeZone: 'UTC' }); if (lunarText.resolvedOptions().calendar !== 'dangi') return out;
  for (let t = Date.UTC(y, 0, 1); t < Date.UTC(y + 1, 0, 1); t += DAY) { const p = lunarText.formatToParts(t), of = (k: string) => p.find((x) => x.type === k)?.value ?? '', k = `${of('month')}-${of('day')}`; if (!out.has(k) || (k[0] === '1' && t < Date.UTC(y, 5, 1))) out.set(k, new Date(t).toISOString().slice(0, 10)); }
  return out;
}
/** 정부 주관 기념일. 요일로 정한 날은 [달, 몇째(-1 마지막), 요일, 이름] */
const FIXED = '2-28 2·28민주운동 기념일|3-3 납세자의 날|3-8 3·8민주의거 기념일|3-15 3·15의거 기념일|4-3 4·3희생자 추념일|4-5 식목일|4-7 보건의 날|4-11 임시정부 수립 기념일|4-19 4·19혁명 기념일|4-20 장애인의 날|4-21 과학의 날|4-22 정보통신의 날|4-25 법의 날|4-28 충무공 이순신 탄신일|5-8 어버이날|5-11 동학농민혁명 기념일|5-15 스승의 날|5-15 세종대왕 나신 날|5-18 5·18민주화운동 기념일|5-21 부부의 날|5-27 우주항공의 날|5-31 바다의 날|6-1 의병의 날|6-5 환경의 날|6-10 6·10민주항쟁 기념일|6-10 6·10만세운동 기념일|6-25 6·25전쟁일|6-28 철도의 날|7-14 북한이탈주민의 날|9-7 푸른 하늘의 날|10-1 국군의 날|10-2 노인의 날|10-5 세계 한인의 날|10-8 재향군인의 날|10-15 스포츠의 날|10-16 부마민주항쟁 기념일|10-21 경찰의 날|10-23 재생에너지의 날|10-24 국제연합일|10-28 교정의 날|10-29 지방자치 및 균형발전의 날|11-3 학생독립운동 기념일|11-11 농업인의 날|11-17 순국선열의 날|12-3 12·3국민주권의 날|12-3 소비자의 날|12-5 무역의 날|12-27 원자력 안전 및 진흥의 날'.split('|').map((x) => { const [md, ...n] = x.split(' '), [m, d] = md!.split('-').map(Number); return [m!, d!, n.join(' ')] as const; });
const NTH = [[3, 3, 3, '상공의 날'], [3, 4, 5, '서해수호의 날'], [4, 1, 5, '예비군의 날'], [4, 4, 5, '순직의무군경의 날'], [5, 3, 1, '성년의 날'], [7, 2, 3, '정보보호의 날'], [10, 3, 6, '문화의 날'], [10, -1, 2, '금융의 날']] as const;
const nth = (y: number, m: number, n: number, w: number) => { if (n < 0) { const last = keyOf(y, m + 1, 0); return add(last, -((dow(last) - w + 7) % 7)); } const first = keyOf(y, m, 1); return add(first, (w - dow(first) + 7) % 7 + (n - 1) * 7); };

const kept = new Map<number, ReadonlyMap<string, readonly KrDay[]>>();
/** 그해의 날들: 'YYYY-MM-DD' → 이름들(쉬는 날, 절기, 기념일 순) */
export function krDays(y: number): ReadonlyMap<string, readonly KrDay[]> {
  const was = kept.get(y); if (was) return was;
  const all: [string, KrDay][] = [], put = (k: string | undefined, name: string, kind: DayKind) => { if (k?.startsWith(`${y}-`)) all.push([k, { name, kind }]); }, moon = lunarDays(y), terms = termsOf(y), term = (n: string) => terms.find(([x]) => x === n)![1];
  // 쉬는 날: [첫날, 며칠, 이름, 대체공휴일이 생기는 해(0이면 없음)]. 설·추석은 일요일만, 나머지는 토·일요일에 대체공휴일이 생긴다
  const seol = moon.get('1-1'), chu = moon.get('8-15'), buddha = moon.get('4-8');
  const off = ([[keyOf(y, 1, 1), 1, '새해 첫날', 0], [seol && add(seol, -1), 3, '설날', 2014], [keyOf(y, 3, 1), 1, '삼일절', 2021], [y >= 2026 ? keyOf(y, 5, 1) : undefined, 1, '노동절', 2026], [keyOf(y, 5, 5), 1, '어린이날', 2014], [buddha, 1, '부처님 오신 날', 2023], [keyOf(y, 6, 6), 1, '현충일', 0],
    [y >= 2026 ? keyOf(y, 7, 17) : undefined, 1, '제헌절', 2026], [keyOf(y, 8, 15), 1, '광복절', 2021], [chu && add(chu, -1), 3, '추석', 2014], [keyOf(y, 10, 3), 1, '개천절', 2021], [keyOf(y, 10, 9), 1, '한글날', 2021], [keyOf(y, 12, 25), 1, '성탄절', 2023]] as [string | undefined, number, string, number][]).filter((x): x is [string, number, string, number] => !!x[0]).sort((a, b) => a[0] < b[0] ? -1 : 1);
  const days = (x: readonly [string, number, ...unknown[]]) => Array.from({ length: x[1] }, (_, i) => add(x[0], i)), rest = new Set(off.flatMap(days)), seen = new Set<string>();
  for (const x of off) {
    const own = days(x), [, n, name, since] = x; own.forEach((k, i) => put(k, n > 1 && i !== 1 ? `${name} 연휴` : name, 'off'));
    const hit = own.some((k) => seen.has(k) || dow(k) === 0 || (n === 1 && dow(k) === 6)); own.forEach((k) => seen.add(k));
    if (!since || y < since || !hit) continue; let k = add(own.at(-1)!, 1); while (rest.has(k) || dow(k) === 0 || dow(k) === 6) k = add(k, 1); rest.add(k); put(k, '대체공휴일', 'off');
  }
  for (const [k, name] of Object.entries(EXTRA)) put(k, name, 'off'); if (y < 2026) put(keyOf(y, 7, 17), '제헌절', 'day'); if (y < 2026) put(keyOf(y, 5, 1), '근로자의 날', 'day');
  for (const [name, k] of terms) put(k, name, 'term');
  // 삼복: 하지 뒤 셋째·넷째 경일, 입추 뒤 첫 경일. 한식: 앞 동지에서 105일째
  const gyeong = (k: string) => { while ((at(k) / DAY + 17) % 10 !== 6) k = add(k, 1); return k; }, cho = add(gyeong(term('하지')), 20);
  for (const [k, name] of [[moon.get('1-15'), '정월 대보름'], [moon.get('5-5'), '단오'], [moon.get('7-7'), '칠석'], [cho, '초복'], [add(cho, 10), '중복'], [gyeong(term('입추')), '말복'], [add(termsOf(y - 1)[23]![1], 105), '한식']] as const) put(k, name, 'day');
  for (const [m, d, name] of FIXED) put(keyOf(y, m, d), name, 'day'); for (const [m, n, w, name] of NTH) put(nth(y, m, n, w), name, 'day');
  const rank = { off: 0, term: 1, day: 2 }, out = new Map<string, KrDay[]>(); for (const [k, d] of all.sort((a, b) => rank[a[1].kind] - rank[b[1].kind])) out.set(k, [...(out.get(k) ?? []), d]);
  kept.set(y, out); return out;
}
