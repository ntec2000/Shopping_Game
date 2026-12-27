/**
 * 흥정 경매 (테스트용, 실제 돈 없음) — 혼자 하는 '가격 깎기 경매' 규칙을 여러 명 실시간으로.
 * 회차: 5분마다. 처음 60초는 목표가 정하기, 그다음 3초마다 가격이 무작위로 0.5~3% 내려간다(최저 30%).
 * 낙찰: 가격 C가 누군가의 범위 [B−T, B+T] 안에 들어오면, 그 순간 범위 안 참가자 중 |C−B|가 가장 작은 사람이 낙찰.
 *       C < B−T 가 되면 그 참가자는 탈락. T = B × 0.5% (범위 확장 아이템을 쓰면 2%).
 * 아이템(하루 3개 무료, 테스트용): 범위 확장 · 목표 바꾸기(가격이 내려가는 중 1번).
 * 서버(Codex)는 같은 규칙으로 /v1/haggle/* 를 만든다. 여기서는 다른 참가자를 시험용으로 흉내 낸다.
 */
export const HG = { periodMs: 300_000, aimMs: 60_000, tickMs: 3000, floorPermille: 300, tPermille: 5, tWidePermille: 20, itemsPerDay: 3, minPlayers: 20 } as const;
const ITEMS = [
  { name: '한우 불고기 600g', emoji: '🥩', start: 36000 }, { name: '제철 과일 바구니', emoji: '🧺', start: 28000 },
  { name: '수제 케이크 1호', emoji: '🎂', start: 32000 }, { name: '프리미엄 커피 원두 1kg', emoji: '☕', start: 30000 },
];
const NICKS = ['행운여우', '알뜰곰', '번개토끼', '시장왕', '달빛고래', '반값요정', '흥정고수', '동네단골', '깎기장인', '새벽시장'];
export interface HgEntry { nick: string; target: number; wide: boolean; at: number; me: boolean; out: boolean }
export interface HgState {
  id: number; item: { name: string; emoji: string }; startPrice: number; floor: number; phase: 'aim' | 'drop' | 'done';
  startsAt: number; dropAt: number; endsAt: number; price: number; history: [number, number][];
  players: number; alive: number; me: HgEntry | null; winner: { nick: string; price: number; me: boolean } | null; itemsLeft: number; changed: boolean;
  /** dropAt(모집 마감)까지 minPlayers명이 안 모이면 phase='done', cancelled=true */
  cancelled?: boolean; minPlayers?: number;
}
/** 모집 마감(dropAt)에 모인 사람이 최소 인원보다 적으면 그 회차는 취소 */
export const hgCancelled = (entries: HgEntry[], dropAt: number, now: number) => now >= dropAt && entries.filter((e) => e.at < dropAt).length < HG.minPlayers;

const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const KEY = 'kkb-haggle-v1';
interface Saved { round: number; target: number; wide: boolean; at: number; changed: boolean; day: string; used: number }
const day = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const load = (): Saved | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
const store = (s: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 무시 */ } };
const usedToday = () => { const s = load(); return s && s.day === day() ? s.used : 0; };

export const tOf = (b: number, wide: boolean) => Math.floor((b * (wide ? HG.tWidePermille : HG.tPermille)) / 1000);

/** 순수 계산: 회차·시각·참가자 → 가격 흐름과 결과 (테스트 가능) */
export function simulate(id: number, now: number, entries: HgEntry[]) {
  const r = rng(id), it = ITEMS[id % ITEMS.length]!, startsAt = id * HG.periodMs, dropAt = startsAt + HG.aimMs, endsAt = startsAt + HG.periodMs;
  const floor = Math.floor((it.start * HG.floorPermille) / 1000 / 100) * 100;
  const history: [number, number][] = [[dropAt, it.start]];
  let price = it.start, winner: HgState['winner'] = null;
  const out = new Set<HgEntry>();
  for (let t = dropAt + HG.tickMs; t <= Math.min(now, endsAt - HG.tickMs) && !winner; t += HG.tickMs) {
    price = Math.max(floor, Math.floor((price - (price * (5 + Math.floor(r() * 26))) / 1000) / 100) * 100);
    history.push([t, price]);
    const live = entries.filter((e) => !out.has(e) && e.at <= t);
    const hit = live.filter((e) => Math.abs(price - e.target) <= tOf(e.target, e.wide)).sort((a, b) => Math.abs(price - a.target) - Math.abs(price - b.target) || a.at - b.at)[0];
    if (hit) { winner = { nick: hit.nick, price, me: hit.me }; break; }
    live.forEach((e) => { if (price < e.target - tOf(e.target, e.wide)) out.add(e); });
    if (price <= floor) break;
  }
  if (now < dropAt) history.length = 1;
  entries.forEach((e) => (e.out = out.has(e)));
  return { it, startsAt, dropAt, endsAt, floor, price: now < dropAt ? it.start : price, history, winner };
}

function bots(id: number): HgEntry[] {
  const r = rng(id * 7 + 3), n = 15 + Math.floor(r() * 10), it = ITEMS[id % ITEMS.length]!; // 15~24명: 최소 인원 미달 회차도 나온다
  return Array.from({ length: n }, (_, i) => ({ nick: NICKS[(id + i) % NICKS.length]!, target: Math.floor((it.start * (0.33 + r() * 0.37)) / 100) * 100, wide: r() < 0.3, at: id * HG.periodMs + Math.floor(r() * HG.aimMs), me: false, out: false }));
}

export function haggleMock(method: string, path: string, body: Record<string, unknown>, nick: string): HgState {
  const now = Date.now(), id = Math.floor(now / HG.periodMs);
  let s = load();
  if (s && s.round !== id) s = { ...s, round: -1 };
  const it = ITEMS[id % ITEMS.length]!, floor = Math.floor((it.start * HG.floorPermille) / 1000 / 100) * 100;
  const err = (code: string, message: string) => { throw { code, status: 422, message }; };
  const dropAt = id * HG.periodMs + HG.aimMs, joined = () => [...bots(id), ...(s && s.round === id ? [{ at: s.at } as HgEntry] : [])];
  if (method === 'POST') {
    if (hgCancelled(joined(), dropAt, now)) err('HG_CANCELLED', `참가자가 ${HG.minPlayers}명보다 적어 이번 회차는 취소됐어요`);
    const before = simulate(id, now, [...bots(id)]);
    if (before.winner) err('HG_DONE', '이번 회차는 끝났어요');
    const used = usedToday();
    if (path === '/v1/haggle/aim') {
      const target = Math.floor(Number(body.target) / 100) * 100;
      if (!(target >= floor && target < it.start)) err('HG_RANGE', `목표가는 ${floor.toLocaleString('ko-KR')}~${(it.start - 100).toLocaleString('ko-KR')}P 사이로 정해요`);
      const isChange = !!s && s.round === id;
      if (isChange && now >= id * HG.periodMs + HG.aimMs) { if (s!.changed) err('HG_CHANGED', '목표 바꾸기는 한 번만 돼요'); if (used >= HG.itemsPerDay) err('HG_NO_ITEM', '오늘 아이템을 다 썼어요'); if (target >= before.price) err('HG_LOW', '지금 가격보다 낮게 정해요'); }
      const changing = isChange && now >= id * HG.periodMs + HG.aimMs;
      s = { round: id, target, wide: s?.round === id ? s.wide : false, at: s?.round === id && !changing ? s.at : now, changed: changing || (s?.round === id && s.changed), day: day(), used: used + (changing ? 1 : 0) };
      store(s);
    } else if (path === '/v1/haggle/wide') {
      if (!s || s.round !== id) err('HG_JOIN', '먼저 목표가를 정해요');
      if (s!.wide) err('HG_USED', '이미 범위를 넓혔어요');
      if (used >= HG.itemsPerDay) err('HG_NO_ITEM', '오늘 아이템을 다 썼어요');
      s = { ...s!, wide: true, day: day(), used: used + 1 }; store(s);
    }
  }
  const mine: HgEntry | null = s && s.round === id ? { nick, target: s.target, wide: s.wide, at: s.at, me: true, out: false } : null;
  const all = [...bots(id), ...(mine ? [mine] : [])];
  const base = { id, item: { name: it.name, emoji: it.emoji }, startPrice: it.start, floor, startsAt: id * HG.periodMs, dropAt, endsAt: (id + 1) * HG.periodMs, me: mine, itemsLeft: Math.max(0, HG.itemsPerDay - usedToday()), changed: !!(s && s.round === id && s.changed), minPlayers: HG.minPlayers };
  if (hgCancelled(all, dropAt, now)) {
    const n = all.filter((e) => e.at < dropAt).length;
    return { ...base, phase: 'done', cancelled: true, price: it.start, history: [[dropAt, it.start]], players: n, alive: n, winner: null };
  }
  const sim = simulate(id, now, all);
  const phase: HgState['phase'] = sim.winner || now >= sim.endsAt - HG.tickMs || sim.price <= floor && now > sim.dropAt ? 'done' : now < sim.dropAt ? 'aim' : 'drop';
  return { ...base, phase, price: sim.price, history: sim.history,
    players: all.filter((e) => e.at <= now).length, alive: all.filter((e) => e.at <= now && !e.out).length, winner: sim.winner };
}
