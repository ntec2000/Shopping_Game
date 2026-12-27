/**
 * 업무 공간 규칙. 사람마다 자기 칸에만 적으므로(서버가 막아 준다) 남의 할 일·결재·예약을 고칠 수 없다.
 * 출퇴근만은 시각을 서버가 찍는 글로 남긴다.
 */
export const W = { task: 'com.kkakkabatalk.worktask', done: 'com.kkakkabatalk.workdone', doc: 'com.kkakkabatalk.workdoc', sign: 'com.kkakkabatalk.worksign', book: 'com.kkakkabatalk.workbook', note: 'com.kkakkabatalk.worknote', file: 'com.kkakkabatalk.workfile' } as const;
export const W_SET = 'com.kkakkabatalk.workset', W_PAGE = 'com.kkakkabatalk.workpage', W_CLOCK = 'com.kkakkabatalk.workclock', W_QUIET = 'com.kkakkabatalk.workquiet', W_BOT = 'com.kkakkabatalk.workbot';
export const PARTS = { task: '할 일', doc: '결재', clock: '근태', book: '일정·회의실', talk: '대화·회의', file: '파일·문서', people: '사람' } as const;
export type Part = keyof typeof PARTS;
export type SpaceKind = 'me' | 'club' | 'company';
export const SPACE: Record<SpaceKind, [string, Part[]]> = { me: ['나 혼자', ['task', 'book', 'file']], club: ['모임', ['task', 'book', 'talk', 'file', 'people']], company: ['회사·매장', ['task', 'doc', 'clock', 'book', 'talk', 'file', 'people']] };
export interface Entry { id: string; by: string; at: number; v: Record<string, unknown> }
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const s = (v: unknown, n: number) => typeof v === 'string' ? v.slice(0, n) : '', num = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0;
const list = (v: unknown, n: number, len = 401) => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= len))].slice(0, n) : [];
export const key = (e: Pick<Entry, 'id' | 'by'>) => `${e.by}|${e.id}`;
const KST = 9 * 3_600_000, DAY = 86_400_000;
export const dayOf = (t: number) => Math.floor((t + KST) / DAY);

export interface Dept { name: string; up: string }
/** 매일 오늘 업무를 올리는 봇. at은 하루의 몇 분째 */
export interface Bot { by: string; at: number; room: string; weekday: boolean }
export const KEEP = [0, 30, 90, 365] as const;
export interface WorkSet { keep: number; bot: Bot | null; kind: SpaceKind; on: Part[]; depts: Dept[]; rooms: string[]; links: string[]; people: Record<string, { dept: string; title: string; /** 한 해 연차 일수 */ off?: number }>; /** 출퇴근을 매장 QR로 확인 */ qr: boolean; /** 쉬는 시간을 빼고 셈하기 */ rest: boolean; /** 마감한 달(YYYY-MM): 고치기·추가 근무 요청과 승인을 받지 않는다 */ closed: string[] }
/** 한국 시각으로 그 순간이 마감한 달인지 */
export const closedAt = (set: Pick<WorkSet, 'closed'>, ms: number) => set.closed.includes(new Date(ms + 9 * 3600_000).toISOString().slice(0, 7));
export function readSet(v: Record<string, unknown>): WorkSet {
  const kind: SpaceKind = v.kind === 'me' || v.kind === 'club' ? v.kind : 'company', names = new Set<string>();
  const depts = (Array.isArray(v.depts) ? v.depts : []).slice(0, 50).map(obj).map((d) => ({ name: s(d.name, 30).trim(), up: s(d.up, 30).trim() })).filter((d) => d.name && !names.has(d.name) && names.add(d.name));
  const b = obj(v.bot), links = list(v.links, 50), bot = typeof b.by === 'string' && typeof b.at === 'number' && Number.isInteger(b.at) && b.at >= 0 && b.at < 1440 && typeof b.room === 'string' && links.includes(b.room) ? { by: b.by, at: b.at, room: b.room, weekday: b.weekday === true } : null;
  return { closed: list(v.closed, 60).filter((m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m)), qr: v.qr === true, rest: v.rest !== false, keep: KEEP.find((x) => x === v.keep) ?? 0, bot, kind, on: Array.isArray(v.on) ? list(v.on, 10).filter((x): x is Part => Object.hasOwn(PARTS, x)) : SPACE[kind][1], depts, rooms: list(v.rooms, 20, 30), links,
    people: Object.fromEntries(Object.entries(obj(v.people)).slice(0, 500).map(([u, p]) => [u, { dept: s(obj(p).dept, 30), title: s(obj(p).title, 30), ...(typeof obj(p).off === 'number' && (obj(p).off as number) > 0 && (obj(p).off as number) <= 100 ? { off: obj(p).off as number } : {}) }])) };
}
/** 조직도를 위에서 아래로. 서로 위라고 적힌 부서가 있어도 멈춘다 */
export function tree(depts: readonly Dept[]): { name: string; depth: number }[] {
  const out: { name: string; depth: number }[] = [], seen = new Set<string>();
  const walk = (d: Dept, depth: number) => { if (seen.has(d.name)) return; seen.add(d.name); out.push({ name: d.name, depth }); for (const k of depts) if (k.up === d.name) walk(k, depth + 1); };
  for (const d of depts) if (!d.up || !depts.some((x) => x.name === d.up)) walk(d, 0);
  for (const d of depts) walk(d, 0);
  return out;
}

/* 할 일: 맡은 사람이 자기 칸에 진행을 적는다 */
export interface Task { key: string; by: string; title: string; note: string; to: string[]; due: number; state: 'todo' | 'doing' | 'done' }
export function tasksOf(tasks: readonly Entry[], marks: readonly Entry[]): Task[] {
  const by = new Map(marks.map((m) => [`${m.by}>${m.id}`, m.v.s]));
  return tasks.filter((e) => s(e.v.title, 100)).map((e) => {
    const to = list(e.v.to, 30), who = to.length ? to : [e.by], st = who.map((u) => by.get(`${u}>${key(e)}`));
    return { key: key(e), by: e.by, title: s(e.v.title, 100), note: s(e.v.note, 1000), to: who, due: num(e.v.due), state: st.every((x) => x === 'done') ? 'done' as const : st.some((x) => x === 'done' || x === 'doing') ? 'doing' as const : 'todo' as const };
  }).sort((a, b) => Number(a.state === 'done') - Number(b.state === 'done') || (a.due || 9e15) - (b.due || 9e15));
}

/* 결재: 차례대로. 결재한 뒤 내용이 바뀌면 봉인 값이 달라져 앞의 결재가 무효가 된다 */
export const DOCS = { leave: '휴가', over: '추가 근무', fix: '출퇴근 고치기', spend: '지출', buy: '구매', plain: '일반' } as const;
export interface Doc { key: string; by: string; at: number; kind: keyof typeof DOCS; title: string; body: string; line: string[]; from: number; to: number; amount: number; /** 오전 반차, 오후 반차, 연차에서 빼지 않는 휴가. 없으면 하루 이상 연차 */ how?: 'am' | 'pm' | 'off' }
export const docOf = (e: Entry): Doc => ({ key: key(e), by: e.by, at: e.at, kind: typeof e.v.kind === 'string' && Object.hasOwn(DOCS, e.v.kind) ? e.v.kind as Doc['kind'] : 'plain', title: s(e.v.title, 80), body: s(e.v.body, 3000), line: list(e.v.line, 10).filter((u) => u !== e.by), from: num(e.v.from), to: num(e.v.to), amount: num(e.v.amount), ...(e.v.how === 'am' || e.v.how === 'pm' || e.v.how === 'off' ? { how: e.v.how } : {}) });
export async function sealOf(d: Doc): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([d.key, d.kind, d.title, d.body, d.line, d.from, d.to, d.amount, ...(d.how ? [d.how] : [])])));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export interface Sign { user: string; ok: boolean; note: string; at: number }
export function docState(d: Doc, seal: string, signs: readonly Entry[]): { state: 'wait' | 'ok' | 'no'; next: string; done: Sign[]; stale: boolean } {
  const done: Sign[] = [];
  for (const u of d.line) {
    const x = signs.find((e) => e.by === u && e.id === d.key);
    if (!x || x.v.seal !== seal) return { state: 'wait', next: u, done, stale: !!x };
    done.push({ user: u, ok: x.v.ok === true, note: s(x.v.note, 100), at: x.at });
    if (x.v.ok !== true) return { state: 'no', next: '', done, stale: false };
  }
  return { state: d.line.length ? 'ok' : 'wait', next: '', done, stale: false };
}

/* 근태: 서버가 찍은 시각으로 들어온 때와 나간 때를 짝짓는다. 나가기를 잊으면 16시간 뒤에 끊는다 */
export const SHIFT_MAX = 16 * 3_600_000;
export interface Shift { user: string; day: number; in: number; out: number; /** 매장 화면이 출근을 확인함 */ qr?: boolean; /** 매장 화면이 퇴근을 확인함 */ qrOut?: boolean; away?: boolean }
export function shifts(evs: readonly { sender: string; at: number; v: unknown; id?: string; away?: unknown }[], ok: ReadonlySet<string> = new Set()): Shift[] {
  const out: Shift[] = [], open = new Map<string, Shift>();
  for (const e of [...evs].sort((a, b) => a.at - b.at)) {
    const o = open.get(e.sender), live = o && e.at - o.in < SHIFT_MAX;
    if (e.v === 'in' && !live) { const n = { user: e.sender, day: dayOf(e.at), in: e.at, out: 0, ...(e.id && ok.has(e.id) ? { qr: true } : {}), ...(e.away === true ? { away: true } : {}) }; out.push(n); open.set(e.sender, n); }
    else if (e.v === 'out' && live) { o.out = e.at; if (e.id && ok.has(e.id)) o.qrOut = true; open.delete(e.sender); }
  }
  return out;
}
export const hours = (all: readonly Shift[]) => all.reduce((a, x) => a + (x.out ? x.out - x.in : 0), 0);

/* 회의실: 먼저 잡은 예약만 남는다. shortcut: '먼저'는 올린 사람 기기의 시각, 다툼이 생기면 서버 시각으로 바꾼다 */
export interface Book { key: string; by: string; at: number; room: string; title: string; start: number; end: number; lost: boolean }
export function books(items: readonly Entry[]): Book[] {
  const ok: Book[] = [];
  const all = items.map((e) => ({ key: key(e), by: e.by, at: e.at, room: s(e.v.room, 30), title: s(e.v.title, 60), start: num(e.v.start), end: num(e.v.end), lost: false })).filter((b) => b.title && b.end > b.start && b.end - b.start <= 31 * DAY).sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
  for (const b of all) { if (b.room && ok.some((x) => x.room === b.room && b.start < x.end && x.start < b.end)) b.lost = true; else ok.push(b); }
  return all.sort((a, b) => a.start - b.start);
}

/* 퇴근 뒤 조용히: 하루의 몇 분째인지로 적는다. 자정을 넘는 때도 센다 */
export interface Quiet { on: boolean; from: number; to: number; weekend: boolean }
export const readQuiet = (v: Record<string, unknown> | undefined): Quiet => ({ on: v?.on === true, from: Math.min(1439, num(v?.from ?? 1080)), to: Math.min(1439, num(v?.to ?? 540)), weekend: v?.weekend !== false });
/** 한국 시각으로 하루의 몇 분째인지, 주말인지 */
const clockOf = (now: number) => { const d = new Date(now + KST); return { min: d.getUTCHours() * 60 + d.getUTCMinutes(), off: d.getUTCDay() === 0 || d.getUTCDay() === 6 }; };
/** 봇이 지금 올릴 차례인지: 정한 시각 뒤에 하루 한 번. mark는 내 계정에만 적힌 허락이라, 다른 관리자가 내 이름으로 다른 방에 글을 올리게 할 수 없다 */
export const botDue = (b: Bot, mark: Record<string, unknown> | undefined, me: string, now: number) => { const t = clockOf(now); return b.by === me && mark?.room === b.room && mark.day !== dayOf(now) && t.min >= b.at && !(b.weekday && t.off); };
/** 다음에 올릴 시각(ms). 서버가 맡아 주는 24시간 안에 없으면 0 */
export function botNext(b: Bot, doneDay: unknown, now: number): number {
  for (const day of [dayOf(now), dayOf(now) + 1]) {
    const t = day * DAY - KST + b.at * 60_000, left = t - now;
    if (left >= 60_000 && left <= DAY && day !== doneDay && !(b.weekday && clockOf(t).off)) return t;
  }
  return 0;
}
/** 보관 기간(일)이 지난 내 것: 끝난 할 일, 지난 일정, 할 일이 사라진 진행 표시. 결재, 출퇴근, 회의록, 문서는 지우지 않는다 */
export function staleWork(now: number, keep: number, me: string, tasks: readonly Entry[], marks: readonly Entry[], plan: readonly Entry[]): [type: string, id: string][] {
  if (!keep) return [];
  const old = now - keep * DAY, live = new Set(tasks.map(key)), done = new Set(tasksOf(tasks, marks).filter((t) => t.state === 'done').map((t) => t.key));
  const doneAt = (e: Entry) => Math.max(e.at, ...marks.filter((m) => m.id === key(e)).map((m) => m.at));
  return [...tasks.filter((e) => e.by === me && done.has(key(e)) && doneAt(e) < old).map((e): [string, string] => [W.task, e.id]),
    ...marks.filter((m) => m.by === me && !live.has(m.id) && m.at < old).map((m): [string, string] => [W.done, m.id]),
    ...plan.filter((e) => e.by === me && num(e.v.end) > 0 && num(e.v.end) < old).map((e): [string, string] => [W.book, e.id])];
}
export function isQuiet(q: Quiet, now: number): boolean {
  if (!q.on) return false;
  const { min: m, off } = clockOf(now);
  return (q.weekend && off) || (q.from <= q.to ? m >= q.from && m < q.to : m >= q.from || m < q.to);
}

/** 업무 봇이 대화방에 올리는 오늘 업무 (기한이 지난 일도 함께) */
export function digest(now: number, tasks: readonly Task[], plan: readonly Book[], away: readonly string[], name: (u: string) => string): string {
  const today = dayOf(now), hm = (t: number) => new Date(t + KST).toISOString().slice(11, 16), part = (title: string, l: string[]) => l.length ? [`${title} ${l.length}`, ...l.slice(0, 10).map((x) => `- ${x}`)] : [];
  const due = tasks.filter((t) => t.state !== 'done' && t.due && dayOf(t.due) <= today).map((t) => `${t.title} (${t.to.map(name).join(', ')}${dayOf(t.due) < today ? ', 기한 지남' : ''})`);
  const meet = plan.filter((b) => !b.lost && dayOf(b.start) <= today && b.end > now).map((b) => `${dayOf(b.start) < today ? '진행 중' : hm(b.start)} ${b.title}${b.room ? ` (${b.room})` : ''}`);
  return ['🤖 오늘의 업무', ...part('할 일', due), ...part('일정', meet), ...part('쉬는 사람', [...away]), ...(due.length + meet.length + away.length ? [] : ['오늘 챙길 업무가 없어요.'])].join('\n');
}
