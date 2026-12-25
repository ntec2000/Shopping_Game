/** 총괄 관리자가 정한 공지와 정책(talk-api/app-info.php). 서버에 아직 없거나 받지 못하면 아무 제한도 공지도 없는 것으로 본다 */
import { readPlan, type Plan } from '../ui/widget-data.ts';
import { setCompany } from '../company.ts';
export interface Notice { id: number; title: string; body: string; to: 'all' | 'shop'; at: number; /** news 업데이트, notice 공지, ad 광고 */ kind: 'news' | 'notice' | 'ad'; img?: string; link?: string }
export const FEES = { market: '택배·견적', offline: '픽업·예약·수강권', delivery: '배달', gift: '선물하기', travel: '여행·맛집' } as const;
export type Fee = Record<keyof typeof FEES, number>;
export const WORDS = { trip: '여행·숙소·렌터카', birthday: '생일·선물', quote: '이사·청소·견적' } as const;
export type Words = Record<keyof typeof WORDS, string[]>;
/** 상담 톡을 받는 계정. days: 글을 지우는 날수(톡 서버가 지운다), hours: 답하는 시간 안내 */
export interface Support { user: string; days: number; hours: string }
export interface Desk { /** 상담 톡. 열지 않았으면 null */ support: Support | null; /** 받은 시각. 받지 못했으면 0 */ at: number; ai: boolean; talkOnly: boolean; fee: Fee; words: Words; notices: Notice[]; review: boolean; hold: string[]; ok: string[]; /** 관리자가 만든 공개 게시판 방. 없으면 '' */ square: string; /** 화면마다 놓을 위젯. 관리자가 아직 정하지 않았으면 null */ widgets: Plan | null }

const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
const strs = (v: unknown, max: number, len: number) => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && !!x && x.length <= len).slice(0, max);
const each = <K extends string, T>(keys: Record<K, unknown>, f: (k: K) => T) => Object.fromEntries((Object.keys(keys) as K[]).map((k) => [k, f(k)])) as Record<K, T>;
export function readPolicy(v: unknown): Pick<Desk, 'ai' | 'talkOnly' | 'fee' | 'words' | 'review'> & { inviteOnly: boolean; friendJoin: boolean } {
  const o = obj(v), fee = obj(o.fee), words = obj(o.words);
  return { ai: o.ai !== false, talkOnly: o.talkOnly === true, inviteOnly: o.inviteOnly === true, friendJoin: o.friendJoin === true, review: o.review === true, fee: each(FEES, (k) => { const n = fee[k]; return typeof n === 'number' && n > 0 && n <= 30 ? n : 0; }), words: each(WORDS, (k) => strs(words[k], 8, 12)) };
}
/** 지우는 날수가 없으면 상담 톡을 열지 않는다(화면에 보관 기간을 꼭 적기 위해) */
export function readSupport(v: unknown): Support | null {
  const o = obj(v), { user, days } = o;
  return typeof user === 'string' && user.length <= 255 && /^@[^\s:]+:[^\s]+$/.test(user) && Number.isInteger(days) && (days as number) >= 1 && (days as number) <= 365 ? { user, days: days as number, hours: typeof o.hours === 'string' ? o.hours.trim().slice(0, 40) : '' } : null;
}
export function readDesk(v: unknown): Desk {
  const o = obj(v), s = obj(o.shops);
  return { ...readPolicy(o), support: readSupport(o.support), widgets: readPlan(o.widgets), square: typeof o.square === 'string' && /^![^\s]{1,330}$/.test(o.square) ? o.square : '', at: v ? Date.now() : 0, review: s.review === true, hold: strs(s.hold, 5000, 255), ok: strs(s.ok, 5000, 255), notices: (Array.isArray(o.notices) ? o.notices : []).map(obj).flatMap((n) => typeof n.id === 'number' && typeof n.title === 'string' && typeof n.body === 'string' && typeof n.at === 'number' && (n.to === 'all' || n.to === 'shop') ? [{ id: n.id, title: n.title.slice(0, 66), body: n.body.slice(0, 600), to: n.to, at: n.at * 1000, kind: n.kind === 'news' || n.kind === 'ad' ? n.kind : 'notice', ...(typeof n.img === 'string' && /^mxc:\/\/[\w.:-]+\/[\w-]+$/.test(n.img) && { img: n.img }), ...(typeof n.link === 'string' && /^(#\/|https:\/\/)[\x21-\x7e]{0,500}$/.test(n.link) && { link: n.link }) }] : []) };
}
/** 가게 찾기에 보여도 되는 가게인지 */
export const shopShown = (d: Desk, id: string) => !d.hold.includes(id) && (!d.review || d.ok.includes(id));
/** 낱말을 쉼표로 적은 글 → 목록. 틀리면 null */
export const wordsOf = (t: string) => { const l = [...new Set(t.split(',').map((x) => x.trim()).filter(Boolean))]; return l.length > 8 || l.some((x) => [...x].length > 12) ? null : l; };

let got: Promise<Desk> | null = null, at = 0;
/** 5분 캐시. 관리자가 바꾼 뒤에는 fresh로 바로 다시 받는다 */
export function deskInfo(fresh = false): Promise<Desk> {
  if (!got || fresh || Date.now() - at > 300_000) { at = Date.now(); got = fetch('/talk-api/app-info.php', { credentials: 'omit', signal: AbortSignal.timeout(10000) }).then(async (r) => { const v: unknown = r.ok ? await r.json() : null, o = obj(v); if (v) setCompany(o.company, o.signup); return readDesk(v); }).catch(() => { at = 0; return readDesk(null); }); }
  return got;
}
