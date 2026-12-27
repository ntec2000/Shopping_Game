/** 기념일과 축하 카드 규칙. 날짜는 기기 시간대의 달력 날짜로 센다 */
import { kitError } from '../kit/errors.ts';
import { quiet, readLook, readTpl, type Look, type Tpl } from './greet.ts';

export const ANNIV = 'com.kkakkabatalk.anniv', CARD = 'com.kkakkabatalk.card', WISH = 'com.kkakkabatalk.wish';
export const KINDS = { couple: '연애', wedding: '결혼', baby: '아기', birthday: '생일', join: '입사·입학', club: '모임 창립', home: '이사·개업', friend: '우정', memorial: '추모', etc: '그 밖의 날' } as const;
export type AnnivKind = keyof typeof KINDS;
export interface Anniv { id: string; title: string; kind: AnnivKind; y: number; m: number; d: number; /** 누구의 날인지(친구 아이디). 그 친구 이름 옆에 디데이로 보인다 */ who?: string }
/** 처음 날을 1일로 세는 날들 */
const HUNDREDS: Partial<Record<AnnivKind, readonly number[]>> = { couple: [22, 50, 100, 200, 300, 500, 1000, 1500, 2000, 3000, 5000, 10000], baby: [100, 200, 500, 1000], wedding: [100, 1000, 5000, 10000], friend: [100, 1000], join: [100, 1000], club: [100, 1000], home: [100, 1000] };
const WEDDING: Record<number, string> = { 1: '지혼식', 5: '목혼식', 10: '석혼식', 15: '동혼식', 20: '도혼식', 25: '은혼식', 30: '진주혼식', 40: '녹옥혼식', 50: '금혼식', 60: '회혼식' };
const real = (y: number, m: number, d: number) => { const x = new Date(y, m - 1, d); return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d; };
export function cleanAnniv(v: unknown): Anniv | null {
  const o = v as Record<string, unknown> | null; if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !o.id || o.id.length > 80 || typeof o.title !== 'string') return null;
  const title = o.title.replace(/[\r\n]+/g, ' ').trim().slice(0, 40), [y, m, d] = [o.y, o.m, o.d] as number[];
  return title && [y, m, d].every(Number.isInteger) && y! >= 1900 && y! <= 2200 && real(y!, m!, d!) ? { id: o.id, title, kind: Object.hasOwn(KINDS, String(o.kind)) ? o.kind as AnnivKind : 'etc', y: y!, m: m!, d: d!, ...(typeof o.who === 'string' && /^@[^\s:]{1,200}:[^\s]{1,200}$/.test(o.who) && { who: o.who }) } : null;
}
export const readAnnivs = (v: unknown): Anniv[] => Array.isArray(v) ? v.slice(0, 100).flatMap((x) => cleanAnniv(x) ?? []) : [];
export function putAnniv(list: readonly Anniv[], v: unknown): Anniv[] {
  const a = cleanAnniv(v); if (!a) throw kitError('invalid', '이름과 날짜를 다시 확인해 주세요.');
  const rest = list.filter((x) => x.id !== a.id); if (rest.length >= 100) throw kitError('limit', '기념일은 100개까지예요.', { n: 100 }); return [...rest, a];
}
const day = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / 86_400_000;
export const dayNo = (ms: number) => { const t = new Date(ms); return day(t.getFullYear(), t.getMonth() + 1, t.getDate()); };
/** 처음 날을 1일로 센 오늘의 날수. 아직 오지 않았으면 0 이하 */
export const dayCount = (a: Anniv, now: number) => dayNo(now) - day(a.y, a.m, a.d) + 1;
export interface Moment { a: Anniv; left: number; label: string; years: number }
/** 해마다 돌아오는 날 (2월 29일은 평년에 28일) */
const yearly = (a: Anniv, y: number) => real(y, a.m, a.d) ? day(y, a.m, a.d) : day(y, a.m, a.d - 1);
/** 오늘부터 앞으로 올 가장 가까운 날 */
export function nextMoment(a: Anniv, now: number): Moment {
  const today = dayNo(now), y0 = new Date(now).getFullYear(), list: Moment[] = [], first = day(a.y, a.m, a.d);
  if (first >= today) list.push({ a, left: first - today, label: first === today ? '바로 오늘' : '그날', years: 0 });
  for (let y = Math.max(a.y + 1, y0); y <= Math.max(a.y + 1, y0 + 1); y++) { const at = yearly(a, y), n = y - a.y; if (at >= today) { list.push({ a, left: at - today, label: a.kind === 'birthday' ? '생일' : a.kind === 'baby' && n === 1 ? '첫돌' : a.kind === 'wedding' && WEDDING[n] ? `${n}주년 · ${WEDDING[n]}` : a.kind === 'memorial' ? `${n}주기` : `${n}주년`, years: n }); break; } }
  for (const n of HUNDREDS[a.kind] ?? []) if (first + n - 1 >= today) { list.push({ a, left: first + n - 1 - today, label: a.kind === 'baby' && n === 100 ? '백일' : `${n}일`, years: 0 }); break; }
  return list.sort((p, q) => p.left - q.left || q.years - p.years)[0]!;
}
export const upcoming = (list: readonly Anniv[], now: number) => list.map((a) => nextMoment(a, now)).sort((p, q) => p.left - q.left);
/** 미리 알릴 날: 당일, 하루 전, 일주일 전 */
export const dueMoments = (list: readonly Anniv[], now: number) => upcoming(list, now).filter((x) => [0, 1, 7].includes(x.left));

/* ── 축하 카드 ── */
export const DESIGNS = { cake: ['생일 케이크', '🎂'], balloon: ['풍선', '🎈'], flower: ['꽃다발', '💐'], star: ['별밤', '🌟'], heart: ['하트', '💖'], ring: ['결혼', '💍'], baby: ['아기', '🍼'], trophy: ['트로피', '🏆'], clover: ['행운', '🍀'], candle: ['추모', '🕯️'] } as const;
export type Design = keyof typeof DESIGNS;
export interface Card { id: string; design: Design; to: string; text: string; open: boolean; tpl: Tpl; st: Look; /** 별을 눌러야 열리는 깜짝 카드 */ gift: boolean }
const line = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f]/g, '').trim().slice(0, n) : '';
export function readCard(v: unknown): Card | null {
  const o = v as Record<string, unknown> | null; if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !/^[\w.-]{6,64}$/.test(o.id)) return null;
  const text = line(o.text, 300), design = Object.hasOwn(DESIGNS, String(o.design)) ? o.design as Design : 'balloon', tpl = readTpl(o.tpl, design);
  return text ? { id: o.id, design, to: line(o.to, 30), text, open: o.open === true, tpl, st: readLook(o.st, tpl), gift: o.gift === true && !quiet(tpl) } : null;
}
/** 여럿이 함께 쓴 한마디. 한 사람당 마지막 것 하나 */
export function wishesOf(events: readonly { type: string; sender: string; origin_server_ts: number; redacted?: boolean; content: Record<string, unknown> }[], card: string) {
  const last = new Map<string, { user: string; text: string; at: number }>();
  for (const e of events) { if (e.type !== WISH || e.redacted) continue; const v = e.content[WISH] as Record<string, unknown> | undefined, text = line(v?.text, 100); if (v?.card === card && text) last.set(e.sender, { user: e.sender, text, at: e.origin_server_ts }); }
  return [...last.values()].sort((a, b) => a.at - b.at);
}
