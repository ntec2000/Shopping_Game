import { DEV_POLICY } from '../config.ts';
import type { LiveRound } from './types.ts';

/**
 * 실시간 경매 계산 (서버 Live.php와 같은 식). mock API와 테스트가 쓴다.
 * 회차 번호(KST YYYYMMDDHHmm)로 상품·AI 참가자 수·AI 낙찰 단계가 정해진다.
 */
const L = DEV_POLICY.live;
export const periodMs = L.periodMin * 60_000;

export function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
export function liveId(startMs: number): string {
  const d = new Date(startMs + 9 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}
export function liveStart(id: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(id);
  if (!m) return null;
  const ms = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!) - 9 * 3600_000;
  return liveId(ms) === id && ms % periodMs === 0 ? ms : null;
}

export interface LiveItem { id: string; name: string; category?: string; emoji?: string; img?: string; detail?: string; startPrice: number }
export function livePlan(id: string, items: LiveItem[]) {
  const item = items[fnv(`item:${id}`) % items.length]!;
  const steps = Math.floor(L.durationSec / L.tickSec);
  const ai = L.aiMin + (fnv(`ai:${id}`) % (L.aiMax - L.aiMin + 1));
  const from = Math.floor((steps * L.aiWinFromPermille) / 1000), to = Math.floor((steps * L.aiWinToPermille) / 1000);
  const aiStep = from + (fnv(`win:${id}`) % Math.max(1, to - from + 1));
  const start = item.startPrice, floor = Math.floor((start * L.floorPermille) / 1000);
  return { item, steps, ai, aiStep, start, floor };
}
type Plan = ReturnType<typeof livePlan>;
export const livePrice = (p: Plan, step: number) => Math.floor((p.start - Math.floor(((p.start - p.floor) * step) / p.steps)) / 100) * 100;
/** 5초 칸 k의 입찰자 수 (Live::crowd와 같은 정수 계산) */
export function crowd(id: string, base: number, k: number, ramp = 1000): number {
  const tri = Math.abs(((k + (fnv(`ph:${id}`) % 40)) % 40) - 20);
  const f = 850 + tri * 8 + (fnv(`n${k}:${id}`) % 101) - 50;
  return Math.max(1, Math.floor((Math.floor((base * f) / 1000) * ramp) / 1000));
}
export const viewers = (id: string, total: number, k: number) => total + Math.floor((total * (400 + (fnv(`v${k}:${id}`) % 600))) / 1000) + 3;
const aiName = (id: string, salt: string, _ai: number) => `입찰자 ${(fnv(`${salt}:${id}`) % 9000) + 1000}`;
const won = (n: number) => n.toLocaleString('ko-KR');

export interface LiveStored { winner?: { kind: 'USER' | 'AI'; mine: boolean; price: number; at: number }; entries: number[]; registered: boolean }

export function liveView(startMs: number, now: number, items: LiveItem[], st: LiveStored | undefined): LiveRound {
  const id = liveId(startMs), p = livePlan(id, items);
  const tick = L.tickSec * 1000, end = startMs + L.durationSec * 1000, pre = startMs - L.preMin * 60_000;
  let step = now < startMs ? 0 : Math.min(p.steps, Math.floor((now - startMs) / tick));
  let winner: LiveRound['winner'] = null;
  if (st?.winner) {
    const w = st.winner;
    winner = { kind: w.kind === 'AI' ? 'AI' : w.mine ? 'ME' : 'USER', label: w.kind === 'AI' ? aiName(id, 'winner', p.ai) : w.mine ? '나' : '다른 입찰자', price: w.price, at: new Date(w.at).toISOString() };
    step = Math.min(step, Math.floor((w.at - startMs) / tick));
  } else if (now >= startMs + p.aiStep * tick) {
    winner = { kind: 'AI', label: aiName(id, 'winner', p.ai), price: livePrice(p, p.aiStep), at: new Date(startMs + p.aiStep * tick).toISOString() };
    step = p.aiStep;
  }
  const status: LiveRound['status'] = now < pre ? 'soon' : now < startMs ? 'open' : winner || now >= end ? 'ended' : 'live';
  const k = Math.floor(Math.max(0, now - pre) / 5000);
  const ramp = status === 'open' ? 100 + Math.floor((900 * (now - pre)) / Math.max(1, startMs - pre)) : 1000;
  const ai = status === 'soon' ? 0 : crowd(id, p.ai, status === 'ended' ? Math.floor((Math.min(now, end) - pre) / 5000) : k, ramp);

  const ev: [number, LiveRound['log'][number]['kind'], string][] = [];
  if (status === 'open') {
    const kk = Math.floor((now - pre) / 10_000);
    for (let i = Math.max(0, kk - 7); i <= kk; i++) ev.push([pre + i * 10_000, 'ai', `${aiName(id, `reg${i}`, p.ai)}${fnv(`rl${i}:${id}`) % 5 === 0 ? ' 신청 취소' : ' 사전 신청'}`]);
  } else if (status !== 'soon') {
    ev.push([startMs, 'sys', `경매 시작 · ${won(p.start)}원`]);
    for (let i = Math.max(1, step - 7); i <= step; i++) {
      const who = aiName(id, `ev${i}`, p.ai), r = fnv(`act${i}:${id}`) % 10;
      const want = livePrice(p, Math.min(p.steps, i + 1 + (fnv(`w${i}:${id}`) % 12)));
      ev.push([startMs + i * tick, 'ai', r < 6 ? `${who} 희망가 ${won(want)}원 입찰` : r < 8 ? `${who} 입장` : `${who} 입찰 포기 · 퇴장`]);
    }
    if (winner) ev.push([Date.parse(winner.at) + 1, winner.kind === 'AI' ? 'ai' : 'win', `${winner.label} 낙찰 · ${won(winner.price)}원`]);
  }
  for (const at of (st?.entries ?? []).slice(-3)) ev.push([at, 'user', '실제 참가자 입장']);
  ev.sort((a, b) => b[0] - a[0]);
  const { startPrice: _s, ...item } = p.item;
  return {
    id, opensAt: new Date(pre).toISOString(), startsAt: new Date(startMs).toISOString(), endsAt: new Date(end).toISOString(), status, item,
    startPrice: p.start, floorPrice: p.floor, price: livePrice(p, step), nextPrice: livePrice(p, Math.min(p.steps, step + 1)), step, steps: p.steps, tickMs: tick,
    real: st?.entries.length ?? 0, ai, viewers: status === 'soon' ? 0 : viewers(id, (st?.entries.length ?? 0) + ai, k), registered: !!st?.registered, winner,
    log: ev.slice(0, 8).map(([at, kind, text]) => ({ at: new Date(at).toISOString(), kind, text })),
  };
}
