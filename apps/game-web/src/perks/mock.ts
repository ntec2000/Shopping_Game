/** v11 미리보기(모의) 서버. MockApi 의 원장(credit)을 그대로 써서 하루 상한도 같이 적용된다. 예시는 "[예시]" 표시 */
import { ApiFailure } from '../api/types.ts';
import { kstDay } from '../config.ts';
import { GAMES, POLL_POINTS, PUZZLE_POINTS, PUZZLE_SIZE, STEPS, percents, type Overview, type Poll } from './rules.ts';

export interface PerkCtx {
  ledger: { id: string; at: string; amount: number; reason: string }[];
  credit(amount: number, reason: string, key: string): number;
  claims: string[]; points(): number; today(): Overview['today']; save(): void;
  st: { votes?: Record<number, number>; codes?: string[]; inquiries?: Overview['inquiries'] };
}
const fail = (status: number, code: string, message: string): never => { throw new ApiFailure({ code, message, status }); };
const POLL = { id: 1, question: '[예시] 다음 경매에 보고 싶은 상품은?', options: ['제철 과일', '동네 빵집', '커피 원두'], base: [12, 7, 5] };
const CODES: Record<string, number> = { WELCOME: 100 }; // [예시] 미리보기용 코드

export function perksMock(c: PerkCtx, m: string, p: string, b: any): unknown {
  const day = kstDay(Date.now());
  const plays = (name: string) => c.ledger.filter((e) => e.id.startsWith('mini:') && e.reason.includes(name)).length;
  const pt = (credited: number) => { c.save(); return { credited, balance: c.points() }; };
  let x: RegExpExecArray | null;
  if (p === '/v1/perks/steps') return { games: Object.entries(GAMES).map(([g, [name]]) => { const n = plays(name); return { game: g, name, plays: n,
    steps: Object.entries(STEPS).map(([at, points]) => ({ at: +at, points, reached: n >= +at, claimed: c.ledger.some((e) => e.id === `perk:step:${g}:${at}`) })) }; }) };
  if ((x = /^\/v1\/perks\/steps\/(\w+)\/(\d+)$/.exec(p))) {
    const g = GAMES[x[1]!], at = +x[2]!; if (!g || !STEPS[at]) fail(404, 'NOT_FOUND', '없는 단계예요');
    if (plays(g![0]) < at) fail(409, 'NOT_REACHED', `${at}판을 마치면 받을 수 있어요`);
    if (c.ledger.some((e) => e.id === `perk:step:${x![1]}:${at}`)) fail(409, 'ALREADY_CLAIMED', '이미 받은 보너스예요');
    return pt(c.credit(STEPS[at]!, `${g![0]} ${at === 1 ? '처음 해 보는 게임 보너스' : `${at}판 달성 보너스`}`, `perk:step:${x[1]}:${at}`));
  }
  const votes = (c.st.votes ??= {});
  const poll = (): Poll => { const v = votes[POLL.id]; const cnt = POLL.base.map((n, i) => n + (v === i ? 1 : 0));
    return { id: POLL.id, question: POLL.question, options: POLL.options, points: POLL_POINTS, endsOn: day, voted: v ?? null, result: v === undefined ? null : percents(cnt) }; };
  if (p === '/v1/perks/poll') return { poll: poll() };
  if ((x = /^\/v1\/perks\/poll\/(\d+)$/.exec(p))) {
    if (!Number.isInteger(b.choice) || !POLL.options[b.choice]) fail(422, 'BAD_CHOICE', '보기를 골라 주세요');
    if (votes[POLL.id] !== undefined) fail(409, 'ALREADY_VOTED', '이미 답했어요');
    votes[POLL.id] = b.choice; return { ...pt(c.credit(POLL_POINTS, '오늘의 질문 참여', `perk:poll:${POLL.id}`)), poll: poll() };
  }
  const pieces = () => c.claims.filter((k) => k.startsWith('puzzle:')).length;
  const puzzle = () => ({ pieces: pieces() % PUZZLE_SIZE, size: PUZZLE_SIZE, completed: Math.floor(pieces() / PUZZLE_SIZE), points: PUZZLE_POINTS,
    today: c.claims.includes(`puzzle:${day}`), attendedToday: c.ledger.some((e) => e.id === `attendance:${day}`) });
  if (p === '/v1/perks/puzzle' && m === 'GET') return puzzle();
  if (p === '/v1/perks/puzzle') {
    if (!puzzle().attendedToday) fail(409, 'ATTEND_FIRST', '오늘 출석 체크를 먼저 해 주세요');
    if (c.claims.includes(`puzzle:${day}`)) fail(409, 'ALREADY_TAKEN', '오늘 조각은 이미 받았어요');
    c.claims.push(`puzzle:${day}`);
    const got = pieces() % PUZZLE_SIZE === 0 ? c.credit(PUZZLE_POINTS, '조각 9개 완성', `perk:puzzle:${pieces() / PUZZLE_SIZE}`) : 0;
    return { ...puzzle(), ...pt(got) };
  }
  if (p === '/v1/perks/code') {
    const code = String(b.code ?? '').toUpperCase().replace(/[\s-]+/g, '');
    if (!(code in CODES)) fail(404, 'NOT_FOUND', '없거나 끝난 코드예요 (미리보기: WELCOME)');
    if ((c.st.codes ??= []).includes(code)) fail(409, 'ALREADY_USED', '이미 사용한 코드예요');
    c.st.codes.push(code); return pt(c.credit(CODES[code]!, '보너스 코드', `bonuscode:${code}`));
  }
  const inq = (c.st.inquiries ??= []);
  if (p === '/v1/perks/overview') return { balance: c.points(), today: c.today(), vouchers: Math.floor(c.points() / 1000), vouchersNow: Math.floor(c.points() / 1000), voucherRate: 1000, appName: null, coupons: 0, stamps: 0, expiring: [], pointsExpire: false, inquiries: inq } satisfies Overview;
  if (p === '/v1/perks/inquiries') {
    const about = String(b.about ?? '').trim(); if (!about) fail(422, 'BAD_INPUT', '어떤 적립인지 써 주세요');
    if (inq.filter((q) => q.status === 'OPEN').length >= 3) fail(409, 'TOO_MANY', '답변을 기다리는 문의가 3개 있어요');
    inq.unshift({ id: inq.length + 1, about: about.slice(0, 40), status: 'OPEN', answer: null, at: new Date().toISOString() }); c.save(); return { ok: true };
  }
  return fail(404, 'NOT_FOUND', '없는 경로예요');
}
