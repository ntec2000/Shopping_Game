/** 통계 계산(화면 없음, 시험은 test/stats.test.ts). 서버 응답 모양은 docs/openapi.yaml의 /v1/stats */
export type StatKind = 'shop' | 'tshop' | 'ad' | 'story' | 'board' | 'admin';
export interface Metric { key: string; total: number; /** 바로 앞 같은 기간. 알 수 없으면 null */ before: number | null; daily: number[] }
export interface Busy { /** [요일(월=0)][시] */ grid: number[][]; days: number; total: number }
export interface Cells { cells: { cell: string; n: number }[]; hidden: boolean }
export type Dim = 'sex' | 'age' | 'region';
export interface People { month: string; min: number; groups: Record<string, Record<Dim, Cells>> }
/** 대상 광고(targeted)는 끝난 뒤 어림수만 온다. null은 아직이거나 적음 */
export interface AdRow { id: string; title: string; state: string; show: number | null; click: number | null; targeted?: boolean; ended?: boolean }
export interface Stat {
  kind: StatKind | 'room'; scope: string; days: number; from: string; to: string; now: number;
  metrics: Metric[]; hours: number[]; busy: Busy; src: { src: string; n: number }[]; top: { id: string; title: string | null; n: number }[];
  people: People | null; ads?: AdRow[]; regular?: { all: number; again: number };
}

const DAY = 86_400_000, KST = 32_400_000;
export const kstDay = (ms: number) => new Date(ms + KST).toISOString().slice(0, 10);
/** from부터 하루씩 n일 */
export const daysFrom = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * DAY).toISOString().slice(0, 10));

/** 지난 기간과 비교. 지난 기간이 0이면 몇 %인지 말할 수 없다(null) */
export function change(total: number, before: number | null): { dir: 'up' | 'down' | 'same'; pct: number } | null {
  if (!before) return null;
  const pct = Math.round((total - before) / before * 100);
  return { dir: pct > 0 ? 'up' : pct < 0 ? 'down' : 'same', pct: Math.abs(pct) };
}
export const isEmpty = (s: Stat) => s.metrics.every((m) => !m.total && !m.before) && s.hours.every((n) => !n) && !s.busy.total;

/** 백분율. 분모가 적으면(30 미만) 우연이 커서 보이지 않는다 */
export const rate = (part: number, all: number, min = 30) => (all < min ? null : Math.round(part / all * 1000) / 10);

export interface Good { day: number; hour: number; n: number }
/**
 * 올리기 좋은 시간: 사람들이 많이 보는 때 세 곳(요일 + 두 시간). 14일·100번 이상 모였을 때만.
 * 한 칸만 보면 우연히 튄 값이 뽑히므로 두 시간을 묶고, 평균의 1.3배를 넘는 때만 고른다.
 */
export function goodTimes(b: Busy): Good[] {
  if (b.days < 14 || b.total < 100) return [];
  const all: Good[] = [], mean = b.total / 84; // 7일 × 12칸
  for (let day = 0; day < 7; day++) for (let hour = 0; hour < 24; hour += 2) all.push({ day, hour, n: (b.grid[day]?.[hour] ?? 0) + (b.grid[day]?.[hour + 1] ?? 0) });
  return all.filter((x) => x.n >= 5 && x.n >= mean * 1.3).sort((x, y) => y.n - x.n || x.day - y.day || x.hour - y.hour).slice(0, 3);
}

/** 표 프로그램이 수식으로 읽는 글자로 시작하면 앞에 '를 붙인다 */
export function csvCell(v: string | number): string {
  const s = typeof v === 'number' ? String(v) : /^[\s]*[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}
/** 엑셀이 한글을 바로 읽게 BOM을 붙인다 */
export const toCsv = (rows: (string | number)[][]) => `\ufeff${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;

/** 화면에 보이는 합계만 표로 만든다. 숨긴 칸은 여기에도 없다. t = 번역 */
export function sheetRows(s: Stat, names: { metric: (k: string) => string; src: (k: string) => string; cell: (d: Dim, c: string) => string; group: (g: string) => string; dim: (d: Dim) => string; top: (x: Stat['top'][number]) => string }, t: (x: string) => string): (string | number)[][] {
  const rows: (string | number)[][] = [[t('기간'), `${s.from} ~ ${s.to}`], []];
  rows.push([t('항목'), t('합계'), t('지난 기간')], ...s.metrics.map((m) => [names.metric(m.key), m.total, m.before ?? '']), []);
  rows.push([t('날짜'), ...s.metrics.map((m) => names.metric(m.key))], ...daysFrom(s.from, s.days).map((d, i) => [d, ...s.metrics.map((m) => m.daily[i] ?? 0)]));
  if (s.src.length) rows.push([], [t('들어온 길'), t('본 수')], ...s.src.map((x) => [names.src(x.src), x.n]));
  if (s.top.length) rows.push([], [t('많이 본 것'), t('본 수')], ...s.top.map((x) => [names.top(x), x.n]));
  if (s.ads?.length) rows.push([], [t('광고'), t('노출'), t('누름')], ...s.ads.map((a) => [a.title, a.show ?? t(a.ended ? '적음' : '끝난 뒤'), a.click ?? t(a.ended ? '적음' : '끝난 뒤')]));
  for (const [g, dims] of Object.entries(s.people?.groups ?? {})) for (const d of ['sex', 'age', 'region'] as const) if (dims[d]?.cells.length) rows.push([], [`${names.dim(d)} (${names.group(g)})`, t('본 수')], ...dims[d].cells.map((c) => [names.cell(d, c.cell), c.n]));
  return rows;
}

/**
 * 단톡방 통계: 이 기기가 이미 받은 글로만 센다(서버로 보내지 않는다).
 * 받은 글이 기간보다 짧으면 before는 null이고, since로 어디부터 센 것인지 알린다.
 */
export function roomStat(msgs: readonly { sender: string; ts: number; deleted?: boolean }[], joined: readonly number[], days: number, now: number, complete: boolean): Stat & { since: number } {
  const to = kstDay(now), start = Date.parse(`${to}T00:00:00Z`) - KST - (days - 1) * DAY, prev = start - days * DAY, end = start + days * DAY; // 오늘도 넣는다
  const list = msgs.filter((m) => !m.deleted && m.ts < end), since = complete ? 0 : list.reduce((a, m) => Math.min(a, m.ts), now), full = since <= prev;
  const at = (ts: number) => Math.floor((ts - start) / DAY), zero = () => Array.from({ length: days }, () => 0);
  const msg = zero(), who = Array.from({ length: days }, () => new Set<string>()), join = zero(), before = { msg: 0, join: 0, who: new Map<number, Set<string>>() };
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0)), seen = new Set<string>(), hours = Array.from({ length: 48 }, () => 0), h0 = Math.floor(now / 3_600_000) - 47;
  for (const m of list) {
    const i = at(m.ts), hi = Math.floor(m.ts / 3_600_000) - h0; if (hi >= 0 && hi < 48) hours[hi]!++;
    if (i >= 0) { msg[i]!++; who[i]!.add(m.sender); const d = new Date(m.ts + KST); grid[(d.getUTCDay() + 6) % 7]![d.getUTCHours()]!++; seen.add(kstDay(m.ts)); }
    else if (i >= -days) { before.msg++; (before.who.get(i) ?? before.who.set(i, new Set()).get(i)!).add(m.sender); }
  }
  for (const ts of joined) { const i = at(ts); if (i >= 0 && i < days) join[i]!++; else if (i < 0 && i >= -days) before.join++; }
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0), people = who.map((x) => x.size);
  return {
    kind: 'room', scope: '', days, from: kstDay(start), to, now, hours, busy: { grid, days: seen.size, total: sum(msg) }, src: [], top: [], people: null, since,
    metrics: [{ key: 'msg', total: sum(msg), before: full ? before.msg : null, daily: msg }, { key: 'talker', total: sum(people), before: full ? [...before.who.values()].reduce((a, x) => a + x.size, 0) : null, daily: people }, { key: 'joined', total: sum(join), before: null, daily: join }],
  };
}

/** 광고 비교에서 내 화면에 보일 쪽. 기기마다 한 번 정한 씨앗으로 나눠, 한 사람에게는 늘 같은 쪽만 보인다 */
export function pairSide(pair: string, seed: string): 0 | 1 {
  let x = 2166136261; for (const ch of `${seed}|${pair}`) x = Math.imul(x ^ ch.charCodeAt(0), 16777619);
  x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13;
  return (x >>> 0) % 2 as 0 | 1;
}
/** "<32자리>:0|1" 표시가 붙은 광고 가운데 내 쪽만 남긴다. 표시가 없으면 그대로 */
export function pairOnly<T extends { pair?: string }>(list: readonly T[], seed: string): T[] {
  return list.filter((x) => { const m = /^([0-9a-f]{32}):([01])$/.exec(x.pair ?? ''); return !m || pairSide(m[1]!, seed) === Number(m[2]); });
}

/** 이름을 찾지 못한 것(지운 글, 없는 상품)은 순위에 올리지 않고 맨 아래 한 줄로 합친다 */
export function knownTop(top: Stat['top'], known: (id: string) => boolean): Stat['top'] {
  const ok = top.filter((x) => x.title !== null || known(x.id)), rest = top.filter((x) => !ok.includes(x)).reduce((n, x) => n + x.n, 0);
  return rest ? [...ok, { id: '', title: null, n: rest }] : ok;
}

const FROM: [RegExp, string][] = [[/^#\/(talk|friends)\b/, 'chat'], [/^#\/story\/./, 'story'], [/^#\/story\b/, 'feed'], [/^#\/(club|board)\b/, 'board'], [/^#\/mall\b/, 'mall'], [/^#\/(nearby|stores)\b/, 'map'], [/^#\/menu\b/, 'search'], [/^#\/?$/, 'home']];
/** 이 화면에 들어오기 전 화면. 처음 연 화면이면 주소에 붙은 표시(f=qr 등)나 초대 표시(ref)를 본다 */
export const cameFrom = (before: string | null, now: string): string => {
  const f = /[?&]f=(qr|share|ad|map)\b/.exec(now)?.[1]; if (f) return f;
  if (before === null) return /[?&](kkb_)?ref=/.test(now) ? 'share' : '';
  return FROM.find(([re]) => re.test(before))?.[1] ?? '';
};
/** 톡 가게 상품은 번호가 없어 이름을 짧은 값으로 바꿔 센다. 이름은 주인 화면에서 다시 맞춘다 */
export function nameKey(name: string): string { let a = 2166136261, b = 5381; for (const ch of name) { const c = ch.codePointAt(0)!; a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) ^ c; } return `g${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`; }
