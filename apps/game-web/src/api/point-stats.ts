/** 포인트 누적 현황 (서버 Rewards::stats와 같은 계산). mock과 시험에서 쓴다. */
import type { LedgerEntry, PointStats } from './types.ts';

const KST = 9 * 3600_000;
const dayOf = (ms: number) => new Date(ms + KST).toISOString().slice(0, 10);

export function pointStats(ledger: readonly LedgerEntry[], balance: number, now: number, days: number): PointStats {
  if (![7, 30, 90].includes(days)) days = 7;
  const by = new Map<string, { earned: number; spent: number; net: number }>();
  let life = 0;
  for (const e of ledger) {
    const merge = e.id.startsWith('merge:') || (e.amount > 0 && e.id.startsWith('pgift:')); // 합치기·받은 선물은 모은 포인트가 아님
    if (e.amount > 0 && !merge) life += e.amount;
    const d = dayOf(Date.parse(e.at));
    const r = by.get(d) ?? { earned: 0, spent: 0, net: 0 };
    if (!merge) { if (e.amount > 0) r.earned += e.amount; else r.spent -= e.amount; }
    r.net += e.amount;
    by.set(d, r);
  }
  const out: PointStats['days'] = [];
  let run = balance, total = 0, best: PointStats['best'] = null;
  for (let i = 0; i < days; i++) {
    const d = dayOf(now - i * 86_400_000), r = by.get(d);
    const earned = r?.earned ?? 0;
    out.push({ date: d, earned, spent: r?.spent ?? 0, balance: run });
    run -= r?.net ?? 0; total += earned;
    if (earned > 0 && (!best || earned > best.earned)) best = { date: d, earned };
  }
  out.reverse();
  const from = out[0]!.date, spentBy = { coupon: 0, item: 0, other: 0 };
  for (const e of ledger) {
    if (e.amount >= 0 || e.id.startsWith('merge:') || dayOf(Date.parse(e.at)) < from) continue;
    const k = e.id.startsWith('decor:') ? 'item' : !e.id.startsWith('exchange:') ? 'other' : e.reason.includes('아이템') ? 'item' : 'coupon';
    spentBy[k] -= e.amount;
  }
  return { range: { from: out[0]!.date, to: out.at(-1)!.date, days }, days: out, balance, periodEarned: total, todayEarned: out.at(-1)!.earned,
    avgEarned: Math.floor(total / days), best, lifetimeEarned: life,
    periodSpent: spentBy.coupon + spentBy.item + spentBy.other, spentBy };
}

const GROUP: [string, RegExp][] = [['talk', /^(talkmsg|invite|invited|referral|referred):/], ['game', /^(game|mini|live|bid|jackpot|roulette|quiz|lounge|farm|perk):/], ['video', /^(video|ad|ctxad):/], ['daily', /^(attendance|attendance-week|timer|mission3|goals|reserve|raffle|health|gift|fortune|welcome):/], ['post', /^evt:/]];
/** 내 활동 포인트 (서버 Rewards::earned의 연습판) */
export function earnedOf(ledger: readonly LedgerEntry[], now: number) {
  const today = dayOf(now), from = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 6, 1)).toISOString().slice(0, 10);
  const sum = new Map<string, number>(), mon = new Map<string, { plus: number; minus: number }>();
  for (const e of ledger) {
    const date = dayOf(Date.parse(e.at)), m = mon.get(date.slice(0, 7)) ?? { plus: 0, minus: 0 }; if (date < from) continue;
    if (e.amount > 0) m.plus += e.amount; else m.minus += e.amount; mon.set(date.slice(0, 7), m);
    if (e.amount <= 0 || /^(merge|pgift|appret|admin):/.test(e.id)) continue;
    const k = `${date} ${GROUP.find(([, re]) => re.test(e.id))?.[0] ?? 'etc'}`; sum.set(k, (sum.get(k) ?? 0) + e.amount);
  }
  return { today, from, rows: [...sum].map(([k, points]) => ({ date: k.slice(0, 10), group: k.slice(11), points })), months: [...mon].sort((a, b) => a[0] < b[0] ? 1 : -1).map(([month, v]) => ({ month, ...v })) };
}
