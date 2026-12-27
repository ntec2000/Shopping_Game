/**
 * 모임 운영 도구: 모임 정보, 글에 붙이는 도구(투표·설문·신청서·할 일·나눠 내기·미션·같이해요), 읽음 확인, 파일, 회원 정렬.
 * 다른 회원이 보낸 이벤트는 믿지 않고 여기서 모양을 확인해 읽는다. 답은 사람마다 마지막 것만 센다.
 * 돈은 앱이 받지 않는다. 나눠 내기는 계산과 표시만 한다.
 */
import { kitError } from '../kit/errors.ts';
import { relOf, type TEvent } from '../kit/event.ts';
import { WAGER, bannedWord, maskPii } from './safety.ts';

const DAY = 86_400_000, KST = 9 * 3_600_000;
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim() : '').slice(0, max);
const lines = (v: unknown, max: number, len: number) => [...new Set((Array.isArray(v) ? v : []).map((x) => line(x, len)).filter(Boolean))].slice(0, max);
const int = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : 0;
const when = (v: unknown) => int(v, 1, 8e15);
const MXC = /^mxc:\/\/[\w.:-]+\/[\w-]+$/;
/** 올리기 전 확인: 금지 낱말과 내기를 막고 전화번호 같은 개인정보를 가린다 */
const safe = (s: string) => { if (bannedWord(s) || WAGER.test(s)) throw kitError('invalid', '쓸 수 없는 말이 있어요.'); return maskPii(s).text; };
export const dayOf = (ms: number) => Math.floor((ms + KST) / DAY);

/* ── 모임 정보 ── */
export const CLUB = 'com.kkakkabatalk.club'; // 모임 공간의 상태
export const TOPICS = ['동네친구', '운동', '자기계발', '취미', '음악', '공부', '가족·육아', '반려동물', '봉사', '음식', '문화·예술', '책', '게임', '공예', '기타'] as const;
export interface ClubInfo { topic: string; intro: string; area: string; ageMin: number; ageMax: number; cap: number; spots: string[]; welcome: string }
export function readClub(v: unknown): ClubInfo {
  const x = obj(v);
  return { topic: (TOPICS as readonly string[]).includes(String(x.topic)) ? String(x.topic) : '', intro: line(x.intro, 300), area: line(x.area, 40), ageMin: int(x.ageMin, 14, 99), ageMax: int(x.ageMax, 14, 99), cap: int(x.cap, 2, 1000), spots: lines(x.spots, 10, 60), welcome: line(x.welcome, 200) };
}
/** 모임 찾기에 보이는 소개 글. 자주 모이는 곳과 환영 인사는 회원에게만 보인다 */
export const listText = (i: ClubInfo) => [[i.topic, i.area, i.ageMin && i.ageMax ? `${i.ageMin}~${i.ageMax}세` : i.ageMin ? `${i.ageMin}세 이상` : i.ageMax ? `${i.ageMax}세 이하` : ''].filter(Boolean).join(', '), i.intro].filter(Boolean).join('\n');
export function clubInfo(x: ClubInfo): ClubInfo {
  const n = [x.ageMin, x.ageMax, x.cap]; if (n.some((v) => !Number.isInteger(v) || v < 0)) throw kitError('invalid', '나이와 정원은 숫자로 넣어 주세요.');
  if ((x.ageMin && (x.ageMin < 14 || x.ageMin > 99)) || (x.ageMax && (x.ageMax < 14 || x.ageMax > 99)) || (x.ageMin && x.ageMax && x.ageMin > x.ageMax)) throw kitError('invalid', '나이는 14세부터 99세 사이로 넣어 주세요.');
  if ((x.ageMin || x.ageMax) && (x.ageMin || 14) < 19 && (x.ageMax || 99) > 18) throw kitError('invalid', '나이를 정할 때는 14~18세 모임과 19세 이상 모임을 나눠 주세요.');
  if (x.cap && (x.cap < 2 || x.cap > 1000)) throw kitError('invalid', '정원은 2명부터 1000명까지예요.');
  const r = readClub(x); return { ...r, intro: safe(r.intro), area: safe(r.area), spots: r.spots.map(safe), welcome: safe(r.welcome) };
}
/** 나이 제한이 있으면 생년월일을 적은 사람만 들어온다 (본인 인증은 아니다) */
export const ageFits = (i: ClubInfo, age: number | null) => !i.ageMin && !i.ageMax || age !== null && age >= (i.ageMin || 0) && age <= (i.ageMax || 200);
export const isFull = (i: ClubInfo, joined: number) => i.cap > 0 && joined >= i.cap;

/* ── 글에 붙이는 도구 ── */
export const TOOL = 'com.kkakkabatalk.tool', ANSWER = 'com.kkakkabatalk.toolanswer', SEEN = 'com.kkakkabatalk.seen';
/** name: 회원이 직접 붙인 이름. 글 카드 맨 위에 보인다 */
export type Tool = { name?: string } & (
  | { t: 'vote'; options: string[]; multi: boolean; names: boolean; add: boolean; until: number }
  | { t: 'survey'; questions: Question[]; until: number }
  | { t: 'apply'; questions: Question[]; cap: number; until: number }
  | { t: 'dates'; slots: string[]; until: number }
  | { t: 'book'; slots: string[]; cap: number }
  | { t: 'todo'; items: string[] }
  | { t: 'split'; total: number; people: number; memo: string }
  | { t: 'mission'; title: string; days: number; start: number }
  | { t: 'gather'; kind: 'do' | 'buy'; at: number; place: string; cap: number; price: number });
/** kind가 없으면 보기에서 하나 고르기, 보기도 없으면 글로 답하기. opt: 건너뛰어도 되는 질문, ends: 점수 양 끝의 뜻, when: 앞 질문(q번째)에서 is 가운데 하나를 고른 사람에게만 묻기 */
export interface Question { q: string; options: string[]; kind?: 'multi' | 'star' | 'scale'; ends?: [string, string]; opt?: true; when?: { q: number; is: string[] } }
export const ASKS = 20;
const upTo = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1)), STARS = upTo(5);
/** 개인정보를 묻는 질문은 만들 수 없다 (서버 Surveys.php와 같은 규칙) */
const PRIVATE = /주민\s*(등록)?\s*번호|비밀\s*번호|계좌\s*번호|카드\s*번호|여권\s*번호|(전화|핸드폰|휴대폰|휴대\s*전화|연락처)\s*(번호)?.{0,6}(적|알려|남겨|입력|써)|(집|상세)\s*주소/;
export const asksPrivate = (s: string) => PRIVATE.test(s);
export function readQuestions(v: unknown): Question[] | null {
  const list = (Array.isArray(v) ? v : []).slice(0, ASKS).map(obj).map((q): Question => {
    const ends = Array.isArray(q.ends) ? [line(q.ends[0], 20), line(q.ends[1], 20)] as [string, string] : null, scale = q.kind === 'scale';
    return { q: line(q.q, 100), options: q.kind === 'star' ? STARS : scale ? upTo(Array.isArray(q.options) && q.options.length === 7 ? 7 : 5) : lines(q.options, 10, 40), ...(q.kind === 'star' || q.kind === 'multi' || q.kind === 'scale' ? { kind: q.kind } : {}), ...(scale && ends?.some(Boolean) ? { ends } : {}), ...(q.opt === true ? { opt: true as const } : {}) };
  });
  list.forEach((q, i) => { // 조건은 앞에 있는 고르기 질문의 보기만. 모양이 틀리면 모두에게 묻는다
    const w = obj(obj((v as unknown[])[i]).when), at = w.q, from = typeof at === 'number' && Number.isInteger(at) && at >= 0 && at < i ? list[at]! : null, is = from ? lines(w.is, 10, 40).filter((x) => from.options.includes(x)) : [];
    if (is.length) q.when = { q: at as number, is };
  });
  return list.length && list.every((q) => q.q && q.options.length !== 1) ? list : null;
}
/** 지금까지의 답으로 어느 질문을 묻는지. 묻지 않은 질문에 걸린 조건은 맞지 않은 것으로 본다 */
export function asked(questions: readonly Question[], said: readonly string[]): boolean[] {
  const on: boolean[] = [];
  for (const { when: w } of questions) { const a = w ? said[w.q] ?? '' : ''; on.push(!w || on[w.q]! && (questions[w.q]!.kind === 'multi' ? a.split(' / ') : [a]).some((x) => w.is.includes(x))); }
  return on;
}
/** 묻지 않은 질문의 답을 비운다 (앞의 답을 바꾸면 남아 있을 수 있다) */
export const onlyAsked = (questions: readonly Question[], said: readonly string[]) => { const on = asked(questions, said); return questions.map((_, i) => on[i] ? said[i] ?? '' : ''); };
export interface AskRow { q: string; kind?: Question['kind']; ends?: [string, string]; texts: string[]; counts: { text: string; n: number }[]; mean?: number; n: number; when?: Question['when'] }
/** 질문마다 센 결과. said는 사람마다 한 벌의 답 */
export const tallyAsks = (questions: readonly Question[], raw: readonly (readonly string[])[], all = raw.map((x) => onlyAsked(questions, x))): AskRow[] => questions.map((q, i) => {
  const said = all.map((x) => x[i] ?? '').filter(Boolean), num = q.kind === 'star' || q.kind === 'scale', ok = num ? said.filter((x) => q.options.includes(x)) : said;
  return { q: q.q, ...(q.kind ? { kind: q.kind } : {}), ...(q.ends ? { ends: q.ends } : {}), texts: q.options.length ? [] : said, counts: q.options.map((text) => ({ text, n: ok.filter((x) => q.kind === 'multi' ? x.split(' / ').includes(text) : x === text).length })), ...(num ? { mean: mean(ok.map(Number)) } : {}), ...(q.when ? { when: q.when } : {}), n: ok.length };
});
/** 날짜 맞추기 칸: 만나는 곳의 달력 날짜, 시각까지 정하면 뒤에 T와 시각 */
export const SLOTS = 20;
const SLOT = /^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/;
export const slotAt = (s: string) => new Date(s.length === 10 ? `${s}T00:00` : s);
const slotOk = (s: string) => { if (!SLOT.test(s)) return false; const d = slotAt(s); return Number.isFinite(+d) && d.getDate() === Number(s.slice(8, 10)); };
const mean = (n: number[]) => n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0;
export function readTool(v: unknown): Tool | null { const t = readKind(v), name = line(obj(v).name, 20); return t && name ? { ...t, name } : t; }
export interface MyTool { name: string; t: Tool['t'] }
export const MY_TOOLS = 'com.kkakkabatalk.my_tools', MY_TOOLS_MAX = 20, TOOL_KINDS = ['vote', 'dates', 'survey', 'apply', 'book', 'todo', 'split', 'mission', 'gather'] as const satisfies readonly Tool['t'][];
/** 회원이 이름을 지어 더한 참여 기능. 내 계정에만 저장된다 */
export const readMyTools = (v: unknown): MyTool[] => {
  const list = obj(v).list, seen = new Set<string>();
  return (Array.isArray(list) ? list : []).map(obj).map((x) => ({ name: line(x.name, 20), t: x.t as Tool['t'] })).filter((x) => x.name && TOOL_KINDS.includes(x.t) && !seen.has(x.name) && seen.add(x.name)).slice(0, MY_TOOLS_MAX);
};
function readKind(v: unknown): Tool | null {
  const x = obj(v), until = when(x.until);
  if (x.t === 'vote') { const options = lines(x.options, 10, 40); return options.length > 1 ? { t: 'vote', options, multi: x.multi === true, names: x.names === true, add: x.add === true, until } : null; }
  if (x.t === 'survey') {
    const questions = readQuestions(x.questions); return questions ? { t: 'survey', questions, until } : null;
  }
  if (x.t === 'apply') { const questions = readQuestions(x.questions); return questions ? { t: 'apply', questions, cap: int(x.cap, 1, 500), until } : null; }
  if (x.t === 'dates') { const slots = lines(x.slots, SLOTS, 16).filter(slotOk).sort(); return slots.length > 1 ? { t: 'dates', slots, until } : null; }
  if (x.t === 'book') { const slots = lines(x.slots, 40, 40), cap = int(x.cap, 1, 100); return slots.length && cap ? { t: 'book', slots, cap } : null; }
  if (x.t === 'todo') { const items = lines(x.items, 20, 60); return items.length ? { t: 'todo', items } : null; }
  if (x.t === 'split') { const total = int(x.total, 1, 1e8), people = int(x.people, 2, 500); return total && people ? { t: 'split', total, people, memo: line(x.memo, 60) } : null; }
  if (x.t === 'mission') { const title = line(x.title, 30), days = int(x.days, 3, 60), start = when(x.start); return title && days && start ? { t: 'mission', title, days, start } : null; }
  if (x.t === 'gather') { const cap = int(x.cap, 2, 50), at = when(x.at); return cap && at ? { t: 'gather', kind: x.kind === 'buy' ? 'buy' : 'do', at, place: line(x.place, 60), cap, price: int(x.price, 1, 1e8) } : null; }
  return null;
}
/** 새로 붙일 때: 모양이 틀리면 이유를 알려 주고, 글자는 올리기 전에 거른다 */
export function makeTool(x: Tool, now: number): Tool {
  if (x.t === 'vote' && (x.options.length < 2 || x.options.length > 10)) throw kitError('invalid', '투표 보기는 2개부터 10개까지 넣어 주세요.');
  if ((x.t === 'survey' || x.t === 'apply') && x.questions.some((q) => q.options.length === 1)) throw kitError('invalid', '설문 보기는 2개 이상 넣거나 비워 주세요.');
  if ((x.t === 'survey' || x.t === 'apply') && x.questions.some((q) => asksPrivate(q.q))) throw kitError('invalid', '전화번호나 주소 같은 개인정보는 물을 수 없어요.');
  if (x.t === 'apply' && (!Number.isInteger(x.cap) || x.cap < 0 || x.cap > 500)) throw kitError('invalid', '정원은 1명부터 500명까지 넣거나 비워 주세요.');
  if (x.t === 'dates' && new Set(x.slots).size < 2) throw kitError('invalid', '날짜를 2개 이상 골라 주세요.');
  if ((x.t === 'vote' || x.t === 'survey' || x.t === 'apply' || x.t === 'dates') && x.until && x.until < now + 60_000) throw kitError('invalid', '마감 시각은 지금보다 뒤로 정해 주세요.');
  if (x.t === 'gather' && x.at < now) throw kitError('invalid', '만나는 시각은 지금보다 뒤로 정해 주세요.');
  const t = readTool(x); if (!t) throw kitError('invalid', '붙일 내용을 빠짐없이 넣어 주세요.');
  return JSON.parse(JSON.stringify(t), (k, v: unknown) => typeof v === 'string' && k !== 't' && k !== 'kind' && !SLOT.test(v) ? safe(v) : v) as Tool;
}
/** 글 하나에 온 답 (오래된 순). 마감 뒤에 온 답은 세지 않는다 */
const answers = (evs: readonly TEvent[], post: string, until = 0) => evs.filter((e) => e.type === ANSWER && !e.redacted && obj(e.content[ANSWER]).post === post && (!until || e.origin_server_ts <= until))
  .sort((a, b) => a.origin_server_ts - b.origin_server_ts).map((e) => ({ user: e.sender, ts: e.origin_server_ts, id: e.event_id, v: obj(e.content[ANSWER]) }));
export const answer = (post: string, v: Record<string, unknown>) => ({ [ANSWER]: { ...v, post } });

export function voteState(evs: readonly TEvent[], post: string, v: Tool & { t: 'vote' }, me: string, now: number) {
  const list = answers(evs, post, v.until), options = [...v.options], last = new Map<string, string[]>();
  if (v.add) for (const a of list) { const o = line(a.v.add, 40); if (o && !options.includes(o) && options.length < 10) options.push(o); }
  for (const a of list) if (Array.isArray(a.v.picks)) last.set(a.user, lines(a.v.picks, v.multi ? 10 : 1, 40).filter((o) => options.includes(o)));
  const rows = options.map((text) => ({ text, users: [...last].filter(([, p]) => p.includes(text)).map(([u]) => u) }));
  return { rows, total: [...last.values()].filter((p) => p.length).length, mine: last.get(me) ?? [], closed: v.until > 0 && now > v.until };
}
export function surveyState(evs: readonly TEvent[], post: string, s: Tool & { t: 'survey' }, me: string, now: number) {
  const last = new Map<string, string[]>();
  for (const a of answers(evs, post, s.until)) if (Array.isArray(a.v.answers)) last.set(a.user, s.questions.map((_, i) => line((a.v.answers as unknown[])[i], 450)));
  return { rows: tallyAsks(s.questions, [...last.values()]), total: last.size, mine: last.get(me) ?? null, closed: s.until > 0 && now > s.until };
}
export interface Applied { user: string; ts: number; said: string[]; ok: 'yes' | 'no' | '' }
/** 신청서: 낸 순서대로. 확정과 거절은 글쓴이만 하고(마감 뒤에도), 고쳐서 다시 내면 처음부터 다시 확인받는다. 정원이 차면 더 확정되지 않는다 */
export function applyState(evs: readonly TEvent[], post: string, host: string, t: Tool & { t: 'apply' }, me: string, now: number) {
  const list = new Map<string, Applied>(), yes = () => [...list.values()].filter((x) => x.ok === 'yes').length;
  for (const a of answers(evs, post)) {
    const pick = obj(a.v.pick), to = a.user === host && typeof pick.user === 'string' ? list.get(pick.user) : undefined;
    if (to) { if (pick.ok === 'no' || pick.ok === '' || pick.ok === 'yes' && (!t.cap || to.ok === 'yes' || yes() < t.cap)) to.ok = pick.ok; continue; }
    if (a.v.cancel === true) { list.delete(a.user); continue; }
    if (!Array.isArray(a.v.answers) || t.until && a.ts > t.until) continue;
    const v = a.v.answers as unknown[]; list.delete(a.user); list.set(a.user, { user: a.user, ts: a.ts, said: onlyAsked(t.questions, t.questions.map((_, i) => line(v[i], 450))), ok: '' });
  }
  return { rows: [...list.values()], mine: list.get(me) ?? null, yes: yes(), full: t.cap > 0 && yes() >= t.cap, closed: t.until > 0 && now > t.until };
}
export const MARKS = ['yes', 'maybe', 'no'] as const;
export type Mark = (typeof MARKS)[number];
/** 날짜마다 되는 사람. best는 되는 사람이 가장 많은 날(같으면 애매한 사람까지), fixed는 글쓴이가 정한 날 */
export function datesState(evs: readonly TEvent[], post: string, t: Tool & { t: 'dates' }, me: string, author: string, now: number) {
  const last = new Map<string, (Mark | '')[]>(); let fixed = '';
  for (const a of answers(evs, post, t.until)) if (Array.isArray(a.v.marks)) { const m = a.v.marks as unknown[]; last.set(a.user, t.slots.map((_, i) => MARKS.find((x) => x === m[i]) ?? '')); }
  for (const a of answers(evs, post)) if (a.user === author && typeof a.v.fix === 'string') fixed = t.slots.includes(a.v.fix) ? a.v.fix : '';
  const people = [...last].filter(([, m]) => m.some(Boolean)), rows = t.slots.map((slot, i) => { const of = (k: Mark) => people.filter(([, m]) => m[i] === k).map(([u]) => u); return { slot, yes: of('yes'), maybe: of('maybe'), no: of('no') }; });
  const score = (r: { yes: string[]; maybe: string[] }) => r.yes.length * 1000 + r.maybe.length, top = Math.max(...rows.map(score));
  return { rows, people: people.map(([user, marks]) => ({ user, marks })), best: rows.filter((r) => r.yes.length && score(r) === top).map((r) => r.slot), mine: last.get(me) ?? null, fixed, closed: !!fixed || t.until > 0 && now > t.until };
}
export function todoState(evs: readonly TEvent[], post: string, t: Tool & { t: 'todo' }, me: string) {
  const last = new Map<string, boolean>();
  for (const a of answers(evs, post)) if (int(a.v.item, 0, t.items.length - 1) === a.v.item) last.set(`${a.v.item as number}|${a.user}`, a.v.on === true);
  return t.items.map((text, i) => { const users = [...last].filter(([k, on]) => on && k.startsWith(`${i}|`)).map(([k]) => k.slice(k.indexOf('|') + 1)); return { text, users, mine: users.includes(me) }; });
}
/** 예약: 먼저 누른 순서대로 자리를 받고, 취소하면 기다리던 사람이 올라온다 */
export function bookState(evs: readonly TEvent[], post: string, t: Tool & { t: 'book' }, me: string) {
  const on = new Map(t.slots.map((s) => [s, new Set<string>()]));
  for (const a of answers(evs, post)) { const s = on.get(line(a.v.slot, 40)); if (a.v.on === true) s?.add(a.user); else s?.delete(a.user); }
  return t.slots.map((slot) => { const all = [...on.get(slot)!]; return { slot, users: all.slice(0, t.cap), waiting: all.slice(t.cap), mine: all.indexOf(me) }; });
}
/** 한 사람 몫은 원 단위로 올린다 */
export const perPerson = (total: number, people: number) => Math.ceil(total / people);
export function splitState(evs: readonly TEvent[], post: string, me: string) {
  const last = new Map<string, boolean>(); for (const a of answers(evs, post)) last.set(a.user, a.v.paid === true);
  const users = [...last].filter(([, on]) => on).map(([u]) => u); return { users, mine: users.includes(me) };
}
export function missionState(evs: readonly TEvent[], post: string, m: Tool & { t: 'mission' }, me: string, now: number) {
  const d0 = dayOf(m.start), today = dayOf(now) - d0, by = new Map<string, Set<number>>(), proofs: { id: string; user: string; ts: number; text: string; photo: string }[] = [];
  for (const a of answers(evs, post)) {
    const d = dayOf(a.ts) - d0; if (d < 0 || d >= m.days || a.v.check !== true) continue; // 인증한 날은 서버가 적은 시각으로만 센다
    (by.get(a.user) ?? by.set(a.user, new Set()).get(a.user)!).add(d);
    proofs.push({ id: a.id, user: a.user, ts: a.ts, text: line(a.v.text, 200), photo: MXC.test(String(a.v.photo)) ? String(a.v.photo) : '' });
  }
  const rows = [...by].map(([user, s]) => { let run = 0, d = s.has(today) ? today : today - 1; if (today >= m.days) d = m.days - 1; while (s.has(d)) { run++; d--; } return { user, done: s.size, run, rate: Math.round((s.size / m.days) * 100) }; }).sort((a, b) => b.done - a.done || b.run - a.run || a.user.localeCompare(b.user));
  return { rows, proofs: proofs.reverse(), today, mine: rows.find((r) => r.user === me), doneToday: by.get(me)?.has(today) === true, over: today >= m.days, before: today < 0 };
}
/** 모집: 글쓴이가 첫 사람이고, 나머지는 신청한 순서대로 정원까지. 취소했다 다시 오면 맨 뒤로 간다 */
export function gatherState(evs: readonly TEvent[], post: string, author: string, g: Tool & { t: 'gather' }, now: number) {
  const on = new Map<string, number>(); let closed = now > g.at, room = '';
  for (const a of answers(evs, post)) {
    if (a.user === author) { if (a.v.close === true) closed = true; if (typeof a.v.room === 'string' && /^![^\s/#?:]{1,200}(:[^\s/#?]{1,200})?$/.test(a.v.room)) room = a.v.room; continue; }
    if (a.v.join === true) { if (!on.has(a.user)) on.set(a.user, a.ts); } else if (a.v.join === false) on.delete(a.user);
  }
  const all = [author, ...[...on].sort((a, b) => a[1] - b[1]).map(([u]) => u)];
  return { going: all.slice(0, g.cap), waiting: all.slice(g.cap), full: all.length >= g.cap, closed, room };
}
/** 글을 연 회원 (공지에서만 남긴다). must면 확인 단추를 누른 사람만 */
export const seenBy = (evs: readonly TEvent[], post: string, must = false) => [...new Set(evs.filter((e) => e.type === SEEN && !e.redacted && obj(e.content[SEEN]).post === post && (!must || obj(e.content[SEEN]).ok === true)).map((e) => e.sender))];
export const NOTICE = 'com.kkakkabatalk.notice', NOTICE_OFF = 'com.kkakkabatalk.noticeoff', NUDGE = 'com.kkakkabatalk.nudge';
export interface Notice { must: boolean; until: number; to: string[]; later: boolean }
export function readNotice(content: Record<string, unknown>): Notice {
  const v = obj(content[NOTICE]);
  return { must: v.must === true, later: v.later === true, until: typeof v.until === 'number' && Number.isSafeInteger(v.until) && v.until > 0 ? v.until : 0, to: (Array.isArray(v.to) ? v.to : []).filter((x): x is string => typeof x === 'string' && x.startsWith('@') && x.length < 401).slice(0, 300) };
}
/** 지금 걸려 있는 공지. 고정한 글과, 운영진이 예약해 올린 공지(서버가 올린 뒤에는 고정할 사람이 없다). 기간이 지나면 빠진다 */
export function activeNotices(evs: readonly TEvent[], pinned: readonly string[], boss: (user: string) => boolean, now: number): string[] {
  const off = new Set(evs.filter((e) => e.type === NOTICE_OFF && !e.redacted && boss(e.sender)).map((e) => e.content.post));
  return evs.filter((e) => { if (e.redacted || e.type !== 'm.room.message') return false; const n = readNotice(e.content); return (pinned.includes(e.event_id) || (n.later && boss(e.sender) && !off.has(e.event_id))) && (!n.until || now < n.until); }).map((e) => e.event_id);
}
/** 안 읽은 사람 다시 부르기는 공지마다 하루 한 번 */
export const canNudge = (evs: readonly TEvent[], post: string, now: number) => !evs.some((e) => !e.redacted && e.content[NUDGE] === post && now - e.origin_server_ts < 86_400_000);

/* ── 사진 앨범 · 파일 ── */
export const CLUB_ALBUM = 'com.kkakkabatalk.clubalbum', FILES = 'com.kkakkabatalk.files';
export interface ClubFile { url: string; name: string; size: number; type: string; thumb?: string } // thumb: 영상 표지(mxc)
export const readFiles = (v: unknown): ClubFile[] => (Array.isArray(v) ? v : []).slice(0, 10).map(obj).filter((f) => MXC.test(String(f.url)) && line(f.name, 120)).map((f) => ({ url: String(f.url), name: line(f.name, 120).replace(/[\\/:*?"<>|]/g, '_'), size: int(f.size, 0, 1e9), type: line(f.type, 80), ...(MXC.test(String(f.thumb)) && { thumb: String(f.thumb) }) }));
export const albumPhotos = (evs: readonly TEvent[]) => evs.filter((e) => e.type === CLUB_ALBUM && !e.redacted).map((e) => { const a = obj(e.content[CLUB_ALBUM]); return { id: e.event_id, user: e.sender, ts: e.origin_server_ts, name: line(a.name, 30), photos: (Array.isArray(a.photos) ? a.photos : []).filter((x): x is string => typeof x === 'string' && MXC.test(x)).slice(0, 30) }; }).filter((a) => a.name && a.photos.length);

/* ── 회원 정렬 ── */
export const SORTS = { role: '운영진 먼저', new: '최근 가입순', old: '오래된 가입순', active: '글 많은 순', last: '최근 활동순', quiet: '활동 없는 순' } as const;
export type Sort = keyof typeof SORTS;
export function sortMembers<T extends { power: number; joined: number; posts: number; last: number; name: string }>(list: readonly T[], by: Sort): T[] {
  const f: Record<Sort, (a: T, b: T) => number> = { role: (a, b) => b.power - a.power, new: (a, b) => b.joined - a.joined, old: (a, b) => a.joined - b.joined, active: (a, b) => b.posts - a.posts, last: (a, b) => b.last - a.last, quiet: (a, b) => a.last - b.last };
  return [...list].sort((a, b) => f[by](a, b) || a.name.localeCompare(b.name));
}
/** 새 회원이 해 볼 일 (가입 14일 안) */
export const starter = (x: { photo: boolean; intro: boolean; post: boolean }) => [['프로필 사진 넣기', x.photo], ['내 소개 쓰기', x.intro], ['첫 글 남기기', x.post]] as const;
export const isPost = (e: TEvent) => e.type === 'm.room.message' && !e.redacted && !relOf(e).rel_type;
