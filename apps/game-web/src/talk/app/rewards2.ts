/**
 * 해외 포인트 앱 기능·트렌드 (우리 디자인·이름으로). 실제 적립·지급은 모두 서버가 계산한다(화면 값은 믿지 않음, Codex).
 * Fetch 그룹 목표·주간 특별 상품 · Mistplay 게임 레벨 · Shopback/Rakuten 연속 출석·할인 시간 알림
 * Swagbucks 오늘의 목표 보너스 · Ibotta 상품 미리 담기(매장 QR 때 자동 적용) · Sweatcoin 걸음 수·걸음 대결
 * Starbucks/Nike 등급 특권(먼저 사기·생일 선물·회원 전용 상품) · AI 맞춤 미션
 * 빼는 것: 영수증 적립, 현금 캐시백, 포인트 걸기·무작위 보상(확률형). 모든 적립은 하루 50,000P 상한 안에서.
 */
import { kitError } from '../kit/errors.ts';

const DAY = 86_400_000, KST = 9 * 3600_000;
const kstDay = (ms: number) => Math.floor((ms + KST) / DAY);
export const DAILY_CAP = 50_000;

/* ── 함께 모으기 (Fetch 그룹 목표) ── 친구·가족 2~10명이 활동(게임 판 수·출석·걸음)을 합쳐 주간 목표를 채우면 각자 같은 보너스.
 * 포인트를 서로 넘기지 않는다(넘기기는 선물 한도 규칙). 보너스는 고정값이고 무작위가 아님. */
export const TEAM_GOAL = { min: 2, max: 10, bonus: 500, metrics: ['games', 'checkins', 'steps'] as const };
export type TeamMetric = (typeof TEAM_GOAL.metrics)[number];
export function teamGoal(members: readonly string[], metric: TeamMetric, target: number) {
  const m = [...new Set(members)];
  if (m.length < TEAM_GOAL.min || m.length > TEAM_GOAL.max) throw kitError('limit', `함께 모으기는 ${TEAM_GOAL.min}~${TEAM_GOAL.max}명이에요`, { n: TEAM_GOAL.max });
  const per = { games: 30, checkins: 7, steps: 70_000 }[metric];
  const t = Math.round(Math.min(Math.max(target, per * m.length * 0.5), per * m.length * 2));
  return { members: m, metric, target: t, bonus: TEAM_GOAL.bonus };
}
export function teamProgress(goal: { members: readonly string[]; target: number }, records: readonly { user: string; value: number }[]) {
  const set = new Set(goal.members), per = new Map<string, number>();
  for (const r of records) if (set.has(r.user) && r.value > 0) per.set(r.user, (per.get(r.user) ?? 0) + r.value);
  const sum = [...per.values()].reduce((s, n) => s + n, 0);
  return { sum, pct: Math.min(100, Math.round((sum / goal.target) * 100)), done: sum >= goal.target, top: [...per].sort((a, b) => b[1] - a[1]).slice(0, 3) };
}

/* ── 오늘의 목표 보너스 (Swagbucks Daily Goal) ── 오늘 할 일 3~5개를 모두 하면 고정 보너스. 매일 KST 0시에 바뀐다 */
export const DAILY_TASKS = ['checkin', 'game3', 'quiz', 'video', 'auctionVisit', 'storeVisit', 'steps5k'] as const;
export type DailyTask = (typeof DAILY_TASKS)[number];
export const DAILY_BONUS = 300;
/** 날짜로 정해지는 오늘의 할 일 4개(누구나 같음). AI 맞춤 미션이 있으면 그것으로 바꾼다 */
export function todayTasks(now: number, n = 4): DailyTask[] {
  let x = (kstDay(now) * 2654435761) >>> 0;
  const pool = [...DAILY_TASKS], out: DailyTask[] = [];
  while (out.length < n && pool.length) { x = (Math.imul(x ^ (x >>> 15), 2246822507) >>> 0); out.push(pool.splice(x % pool.length, 1)[0]!); }
  return out;
}
export const dailyGoal = (tasks: readonly DailyTask[], done: readonly DailyTask[]) => {
  const d = new Set(done), n = tasks.filter((t) => d.has(t)).length;
  return { done: n, total: tasks.length, complete: n === tasks.length, bonus: n === tasks.length ? DAILY_BONUS : 0 };
};

/* ── 걸음 수 적립 (Sweatcoin) ── 1,000걸음 = 10P, 하루 100P(10,000걸음)까지. 휴대폰 걸음 센서 값만, 1분에 250걸음 넘으면 버림(흔들기 막기) */
export const STEP = { per: 1_000, points: 10, maxPoints: 100, maxPerMinute: 250 } as const;
export function stepPoints(samples: readonly { at: number; steps: number }[], now: number) {
  const today = kstDay(now);
  let ok = 0;
  for (const s of samples) if (kstDay(s.at) === today && s.steps > 0) ok += Math.min(s.steps, STEP.maxPerMinute);
  return { steps: ok, points: Math.min(STEP.maxPoints, Math.floor(ok / STEP.per) * STEP.points) };
}
/** 걸음 대결: 친구와 1~7일, 걸음 수만 비교. 포인트를 걸지 않음 */
export function stepDuel(a: { user: string; steps: number }, b: { user: string; steps: number }, days: number, start: number, now: number) {
  if (!Number.isInteger(days) || days < 1 || days > 7) throw kitError('invalid', '대결은 1~7일이에요');
  const end = start + days * DAY;
  return { over: now >= end, leader: a.steps === b.steps ? null : a.steps > b.steps ? a.user : b.user, gap: Math.abs(a.steps - b.steps), end };
}

/* ── 게임 레벨 (Mistplay) ── 플레이 시간으로 레벨이 오르고 레벨마다 게임 보상이 조금 커진다(최대 1.5배). 하루 상한은 그대로 */
export const GAME_LEVELS = [0, 60, 300, 900, 2_400, 6_000, 12_000] as const; // 누적 분
export function gameLevel(totalMinutes: number) {
  let lv = 0;
  GAME_LEVELS.forEach((m, k) => { if (totalMinutes >= m) lv = k; });
  const next = GAME_LEVELS[lv + 1];
  return { lv: lv + 1, mult: Math.min(1.5, 1 + lv * 0.08), next: next ?? null, toNext: next ? next - totalMinutes : 0 };
}
export const boosted = (base: number, mult: number, earnedToday: number) => Math.max(0, Math.min(Math.floor(base * mult), DAILY_CAP - earnedToday));

/* ── 연속 출석 (Shopback·Rakuten) ── 이미 출석(7일 보너스)이 있으니, 끊김 1번 막기(한 달 1번)만 더한다 */
export function streakWithFreeze(days: readonly number[], freezes: readonly number[], now: number) {
  const d = new Set([...days, ...freezes]), today = kstDay(now);
  let k = d.has(today) ? today : today - 1, n = 0;
  while (d.has(k)) { n++; k--; }
  const usedThisMonth = freezes.some((f) => new Date(f * DAY).getUTCMonth() === new Date(today * DAY).getUTCMonth());
  return { days: n, canFreeze: !d.has(today - 1) && d.has(today - 2) && !usedThisMonth };
}

/* ── 할인 시간 알림 (Rakuten) ── 관심 매장 할인 시작 10분 전 알림. calendar.ts 일정으로 넣는다 */
export function saleAlerts(sales: readonly { storeId: string; title: string; start: number }[], fav: readonly string[], now: number) {
  const f = new Set(fav);
  return sales.filter((s) => f.has(s.storeId) && s.start > now).map((s) => ({ at: s.start - 10 * 60_000, title: `⏰ ${s.title} 10분 뒤 시작`, link: `#/stores?store=${encodeURIComponent(s.storeId)}` }))
    .sort((a, b) => a.at - b.at).slice(0, 50);
}

/* ── 상품 미리 담기 (Ibotta) ── 매장 할인 상품을 미리 담아 두면 매장 QR(사장님 화면)에서 자동으로 할인권이 적용된다. 20개, 7일 */
export const CLIP = { max: 20, days: 7 } as const;
export function clipOffer(list: readonly { offerId: string; at: number }[], offerId: string, now: number) {
  const live = list.filter((x) => now - x.at < CLIP.days * DAY && x.offerId !== offerId);
  if (live.length >= CLIP.max) throw kitError('limit', `미리 담기는 ${CLIP.max}개까지예요`, { n: CLIP.max });
  return [...live, { offerId, at: now }];
}

/* ── 주간 특별 상품 (Fetch) ── 매주 월요일 바뀌는 매장 상품 몇 개를 더 적은 포인트로(할인권 교환). 서버가 목록을 준다 */
export const weeklyKey = (now: number) => { const d = kstDay(now), dow = (new Date(d * DAY).getUTCDay() + 6) % 7; return d - dow; };

/* ── 등급 특권 (Starbucks·Nike) ── 등급(새싹~큰나무)에 따라: 먼저 사기(경매·한정 상품 미리 보기), 생일 쿠폰, 회원 전용 상품. 돈은 안 받음 */
export const PERKS = [
  { grade: '새싹', min: 0, earlyMin: 0, birthday: 0, members: false },
  { grade: '떡잎', min: 3_000, earlyMin: 0, birthday: 300, members: false },
  { grade: '꽃봉오리', min: 20_000, earlyMin: 10, birthday: 500, members: true },
  { grade: '꽃', min: 100_000, earlyMin: 30, birthday: 1_000, members: true },
  { grade: '열매', min: 300_000, earlyMin: 60, birthday: 2_000, members: true },
  { grade: '큰나무', min: 1_000_000, earlyMin: 120, birthday: 3_000, members: true },
] as const;
export function perksFor(earned: number) {
  let p: (typeof PERKS)[number] = PERKS[0];
  for (const x of PERKS) if (earned >= x.min) p = x;
  return p;
}
/** 먼저 사기: 경매·한정 상품이 모두에게 열리기 earlyMin분 전부터 볼 수 있다 */
export const canEnterEarly = (earned: number, openAt: number, now: number) => now >= openAt - perksFor(earned).earlyMin * 60_000;
/** 생일 쿠폰: 생일이 든 주(월~일)에 한 번. 실제 지급은 서버 */
export function birthdayPerk(earned: number, birthday: { m: number; d: number } | undefined, now: number, claimedYear?: number) {
  const p = perksFor(earned);
  if (!birthday || !p.birthday) return null;
  const k = new Date(now + KST), y = k.getUTCFullYear();
  if (claimedYear === y) return null;
  const bd = Date.UTC(y, birthday.m - 1, birthday.d) - KST, wk = weeklyKey(bd) * DAY - KST;
  return now >= wk && now < wk + 7 * DAY ? { points: p.birthday, year: y } : null;
}

/* ── AI 맞춤 미션 ── 앱 AI(Ollama 등, talk-api)에게 보낼 요청과, 돌아온 미션을 검사하는 규칙.
 * 보내는 건 최근 활동 요약 숫자만(대화·위치·개인정보 X). 보상은 서버 표에서만 고르고 AI가 정하지 않는다. */
export interface MissionInput { games7d: number; quizzes7d: number; storeVisits30d: number; favCategories: string[]; steps7d: number; grade: string }
export function missionRequest(x: MissionInput) {
  const cat = x.favCategories.filter((c) => /^[\p{L}\p{N} ]{1,12}$/u.test(c)).slice(0, 5);
  return { kind: 'missions', input: { games7d: Math.min(x.games7d, 999), quizzes7d: Math.min(x.quizzes7d, 999), storeVisits30d: Math.min(x.storeVisits30d, 99), steps7d: Math.min(x.steps7d, 300_000), grade: x.grade, cats: cat }, count: 3 };
}
export const MISSION_TYPES = { game: 50, quiz: 30, storeVisit: 100, steps: 50, auctionVisit: 20, review: 0 } as const;
/** AI 답을 검사: 정해진 종류만, 목표 숫자는 범위 안, 보상은 표 값으로 덮어쓴다. 잘못된 건 버린다 */
export function acceptMissions(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  const out: { type: keyof typeof MISSION_TYPES; goal: number; reward: number; text: string }[] = [];
  for (const m of raw.slice(0, 5)) {
    const t = (m as { type?: string })?.type, g = Number((m as { goal?: unknown })?.goal);
    if (!t || !(t in MISSION_TYPES) || !Number.isInteger(g) || g < 1 || g > (t === 'steps' ? 20_000 : 20)) continue;
    const text = String((m as { text?: unknown }).text ?? '').normalize('NFKC').replace(/https?:\/\/\S+/g, '').slice(0, 40).trim();
    out.push({ type: t as keyof typeof MISSION_TYPES, goal: g, reward: MISSION_TYPES[t as keyof typeof MISSION_TYPES], text: text || t });
  }
  return out.slice(0, 3);
}
/** AI를 못 쓸 때(꺼짐·오류) 규칙으로 만든 미션 */
export function fallbackMissions(x: MissionInput) {
  const m: { type: keyof typeof MISSION_TYPES; goal: number }[] = [];
  m.push(x.games7d < 7 ? { type: 'game', goal: 3 } : { type: 'game', goal: 5 });
  m.push(x.storeVisits30d === 0 ? { type: 'storeVisit', goal: 1 } : { type: 'quiz', goal: 2 });
  m.push(x.steps7d < 20_000 ? { type: 'steps', goal: 3_000 } : { type: 'auctionVisit', goal: 1 });
  return acceptMissions(m.map((v) => ({ ...v, text: '' })));
}

/* ── 슈퍼앱: 톡 안에서 적립 현황 카드 ── 방에 "오늘 모은 포인트·목표"를 카드로 공유 */
export const progressCard = (name: string, earnedToday: number, goal: { done: number; total: number }) =>
  ({ msgtype: 'm.notice', body: `💰 ${name.slice(0, 20)}님 오늘 ${earnedToday.toLocaleString('ko-KR')}P · 오늘의 목표 ${goal.done}/${goal.total}` });
