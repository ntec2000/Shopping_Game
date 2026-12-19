/** 기기 안 미리보기. 실제 팀 공유·적립은 PHP만 담당한다. */
import type { GoalsDaily, GoalsTeam, GoalsClips, Store } from './types.ts';

const DAY = 86_400_000;
const TASKS = [
  ['checkin', '출석하기', '#/', 1], ['game3', '미니게임 3판 끝내기', '#/play', 3],
  ['quiz', '퀴즈 한 판 끝내기', '#/trivia', 1], ['video', '영상 보고 적립하기', '#/videos', 1],
  ['auctionVisit', '무료 경매 참여하기', '#/live', 1], ['storeVisit', '매장 방문 도장 찍기', '#/stamps', 1],
] as const;
export function goalPeriod(now: number) {
  const dayIndex = Math.floor((now + 32_400_000) / DAY), start = dayIndex * DAY - 32_400_000;
  const weekStart = start - ((new Date(start + 32_400_000).getUTCDay() + 6) % 7) * DAY;
  return { day: new Date(start + 32_400_000).toISOString().slice(0, 10), start, end: start + DAY, dayIndex,
    week: new Date(weekStart + 32_400_000).toISOString().slice(0, 10), weekStart, weekEnd: weekStart + 7 * DAY };
}
interface Team { code: string; week: string; metric: 'games' | 'checkins'; joinedAt: number; active: boolean }
export interface GoalsMockState { claims: string[]; team?: Team; clips: { itemId: string; expiresAt: number }[]; joins?: { window: number; count: number } }
export interface GoalsMockContext {
  state: GoalsMockState; enabled: boolean; now: number; stores: readonly Store[];
  // 이 미리보기는 내 기기 한 명만 보여 준다. 가짜 팀원이나 보상은 만들지 않는다.
  count: (task: string, start: number, end: number) => number;
  room: () => number; credit: (amount: number, reason: string, key: string) => number; save: () => void;
}
const no = (status: number, code: string, message: string): never => { throw Object.assign(new Error(message), { status, code }); };
export function goalsMock(c: GoalsMockContext, method: string, path: string, body: Record<string, unknown> = {}): GoalsDaily | GoalsTeam | GoalsClips | { credited: number } | { ok: boolean } {
  if (!c.enabled) return no(403, 'FEATURE_OFF', '지금은 쉬고 있는 기능이에요');
  const p = goalPeriod(c.now), s = c.state;
  const only = (keys: string[]) => { if (Object.keys(body).some((k) => !keys.includes(k))) no(422, 'UNKNOWN_FIELD', '입력 내용을 확인해 주세요'); };
  const daily = (): GoalsDaily => {
    const tasks = Array.from({ length: 4 }, (_, i) => {
      const [id, name, href, target] = TASKS[(p.dayIndex + i) % TASKS.length]!;
      const count = Math.min(target, c.count(id, p.start, p.end));
      return { id, name, href, target, count, done: count >= target };
    });
    return { day: p.day, tasks, bonus: 300, complete: tasks.every((t) => t.done), claimed: s.claims.includes(`daily:${p.day}`) };
  };
  const team = (): GoalsTeam => {
    const t = s.team, claimed = s.claims.includes(`team:${p.week}`);
    if (!t || t.week !== p.week || !t.active) return { team: null, claimed, canClaim: false };
    const cap = t.metric === 'games' ? 30 : 5;
    const value = Math.min(cap, c.count(t.metric === 'games' ? 'game3' : 'checkin', t.joinedAt, p.weekEnd));
    return { canClaim: false, team: { code: t.code, week: t.week, endsAt: new Date(p.weekEnd).toISOString(), metric: t.metric, target: cap * 2, perMemberCap: cap,
      sum: value, contributors: value > 0 ? 1 : 0, complete: false, bonus: 500, active: true, myContribution: value, members: [{ nickname: '나 (미리보기)', contribution: value }] }, claimed };
  };
  const clips = (): GoalsClips => ({ rows: s.clips.filter((x) => x.expiresAt > c.now).flatMap((x) => {
    const store = c.stores.find((s) => s.items.some((i) => i.id === x.itemId)), item = store?.items.find((i) => i.id === x.itemId);
    return store && item ? [{ itemId: item.id, name: item.name, price: item.price, storeId: store.id, storeName: store.name, expiresAt: new Date(x.expiresAt).toISOString() }] : [];
  }).sort((a, b) => b.expiresAt.localeCompare(a.expiresAt) || a.itemId.localeCompare(b.itemId)) });
  if (method === 'GET' && path === '/v1/goals/daily') return daily();
  if (method === 'GET' && path === '/v1/goals/team') return team();
  if (method === 'GET' && path === '/v1/goals/clips') return clips();
  if (method !== 'POST') return no(404, 'NOT_FOUND', '없는 경로예요');
  if (path === '/v1/goals/daily/claim') {
    only([]); const d = daily();
    if (d.claimed) return no(409, 'ALREADY_CLAIMED', '이미 받은 보상이에요');
    if (!d.complete) return no(409, 'NOT_DONE', '목표 4개를 모두 마쳐 주세요');
    if (c.room() < 300) return no(409, 'DAILY_CAP', '오늘 적립 한도가 부족해요');
    const credited = c.credit(300, '오늘의 목표 4개 완성', `goals:daily:${p.day}`);
    s.claims.push(`daily:${p.day}`); c.save(); return { credited };
  }
  if (path === '/v1/goals/team/create') {
    only(['metric']);
    if (body.metric !== 'games' && body.metric !== 'checkins') return no(422, 'BAD_METRIC', '게임 판 수나 출석 수를 골라 주세요');
    if (team().team) return no(409, 'TEAM_ACTIVE', '진행 중인 팀에서 먼저 나와 주세요');
    s.team = { code: 'DEMO2345', week: p.week, metric: body.metric, joinedAt: c.now, active: true }; c.save(); return team();
  }
  if (path === '/v1/goals/team/join') {
    const window = Math.floor(c.now / 60000); if (s.joins?.window !== window) s.joins = { window, count: 0 };
    s.joins!.count++; c.save(); if (s.joins!.count > 5) return no(429, 'RATE_LIMITED', '잠시 후 다시 시도해 주세요');
    only(['code']); return no(404, 'NOT_FOUND', '팀 초대는 서버 연결 후 이용할 수 있어요');
  }
  if (path === '/v1/goals/team/leave') { only([]); if (s.team) s.team.active = false; c.save(); return { ok: true }; }
  if (path === '/v1/goals/team/claim') { only([]); return no(409, 'NOT_DONE', '두 명 이상 힘을 모아 목표를 채워 주세요'); }
  if (path === '/v1/goals/clips' || path === '/v1/goals/clips/remove') {
    only(['itemId']);
    if (typeof body.itemId !== 'string' || !/^[A-Za-z0-9_-]{1,24}$/.test(body.itemId)) return no(422, 'BAD_ITEM', '상품을 확인해 주세요');
    const live = clips().rows.map((r) => ({ itemId: r.itemId, expiresAt: Date.parse(r.expiresAt) })).filter((x) => x.itemId !== body.itemId);
    if (path === '/v1/goals/clips') {
      if (!c.stores.some((s) => s.items.some((i) => i.id === body.itemId))) return no(404, 'NOT_FOUND', '담을 수 없는 상품이에요');
      if (live.length >= 20) return no(409, 'CLIP_LIMIT', '상품은 20개까지 담을 수 있어요');
      live.push({ itemId: body.itemId, expiresAt: c.now + 7 * DAY });
    }
    s.clips = live; c.save(); return clips();
  }
  return no(404, 'NOT_FOUND', '없는 경로예요');
}
