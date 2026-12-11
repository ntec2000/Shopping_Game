import { DEV_POLICY } from '../config.ts';
import type { LiveRound } from './types.ts';

/**
 * 실시간 경매 계산 (서버 Live.php와 같은 식). mock API와 테스트가 쓴다.
 * 회차 번호(KST YYYYMMDDHHmm)로 상품·AI 참가자 수·AI 낙찰 단계가 정해진다.
 */
const L = DEV_POLICY.live;
const ACTIONS = ['지켜보는 중', '관심 표시', '입찰 준비', '가격 확인'];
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
const aiName = (id: string, salt: string, ai: number) => `AI-${String((fnv(`${salt}:${id}`) % ai) + 1).padStart(3, '0')}`;
const won = (n: number) => n.toLocaleString('ko-KR');

export interface LiveStored { winner?: { kind: 'USER' | 'AI'; mine: boolean; price: number; at: number }; entries: number[]; registered: boolean }

export function liveView(startMs: number, now: number, items: LiveItem[], st: LiveStored | undefined): LiveRound {
  const id = liveId(startMs), p = livePlan(id, items);
  const tick = L.tickSec * 1000, end = startMs + L.durationSec * 1000, pre = startMs - L.preMin * 60_000;
  let step = now < startMs ? 0 : Math.min(p.steps, Math.floor((now - startMs) / tick));
  let winner: LiveRound['winner'] = null;
  if (st?.winner) {
    const w = st.winner;
    winner = { kind: w.kind === 'AI' ? 'AI' : w.mine ? 'ME' : 'USER', label: w.kind === 'AI' ? aiName(id, 'winner', p.ai) : w.mine ? '나' : '실제 참가자', price: w.price, at: new Date(w.at).toISOString() };
    step = Math.min(step, Math.floor((w.at - startMs) / tick));
  } else if (now >= startMs + p.aiStep * tick) {
    winner = { kind: 'AI', label: aiName(id, 'winner', p.ai), price: livePrice(p, p.aiStep), at: new Date(startMs + p.aiStep * tick).toISOString() };
    step = p.aiStep;
  }
  const status: LiveRound['status'] = now < pre ? 'soon' : now < startMs ? 'open' : winner || now >= end ? 'ended' : 'live';
  const ai = status === 'soon' ? 0 : status === 'open' ? Math.round(p.ai * (0.1 + (0.9 * (now - pre)) / (startMs - pre))) : p.ai;

  const ev: [number, LiveRound['log'][number]['kind'], string][] = [];
  if (status === 'open') {
    const k = Math.floor((now - pre) / 30_000);
    for (let i = Math.max(0, k - 5); i <= k; i++) ev.push([pre + i * 30_000, 'ai', `${aiName(id, `reg${i}`, p.ai)} 사전 신청`]);
  } else if (status !== 'soon') {
    ev.push([startMs, 'sys', `경매 시작 · ${won(p.start)}원`]);
    for (let i = Math.max(1, step - 6); i <= step; i++) ev.push([startMs + i * tick, 'ai', `${won(livePrice(p, i))}원 · ${aiName(id, `ev${i}`, p.ai)} ${ACTIONS[fnv(`act${i}:${id}`) % 4]}`]);
    if (winner) ev.push([Date.parse(winner.at) + 1, winner.kind === 'AI' ? 'ai' : 'win', `${winner.label} 낙찰 · ${won(winner.price)}원`]);
  }
  for (const at of (st?.entries ?? []).slice(-3)) ev.push([at, 'user', '실제 참가자 입장']);
  ev.sort((a, b) => b[0] - a[0]);
  const { startPrice: _s, ...item } = p.item;
  return {
    id, opensAt: new Date(pre).toISOString(), startsAt: new Date(startMs).toISOString(), endsAt: new Date(end).toISOString(), status, item,
    startPrice: p.start, floorPrice: p.floor, price: livePrice(p, step), nextPrice: livePrice(p, Math.min(p.steps, step + 1)), step, steps: p.steps, tickMs: tick,
    real: st?.entries.length ?? 0, ai, registered: !!st?.registered, winner,
    log: ev.slice(0, 8).map(([at, kind, text]) => ({ at: new Date(at).toISOString(), kind, text })),
  };
}
