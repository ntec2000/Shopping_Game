// 주간 경품 응모 규칙. 응모권은 활동으로만 받고(포인트·돈으로 살 수 없음), 매주 일요일 21시(한국 시간)에 추첨.
// 추첨은 공개 시드로 누구나 다시 계산할 수 있게 한다 (같은 시드·같은 명단 → 같은 결과).

export const WEEK_CAP = 7; // 한 주 최대 응모권 (하루 1장)
export interface Prize { rank: number; name: string; points: number; count: number }
/** 경품 (포인트). 서버 config fun.raffle 과 같아야 한다 */
export const PRIZES: Prize[] = [
  { rank: 1, name: '5,000P', points: 5000, count: 1 },
  { rank: 2, name: '1,000P', points: 1000, count: 5 },
  { rank: 3, name: '500P', points: 500, count: 20 },
];
export interface Entry { id: string; tickets: number }
export interface Win { id: string; rank: number; prize: string }

const KST = 9 * 3600_000;
/** 한국 시간 기준 ISO 주 (월요일 시작) 예: 2026-W50 */
export function weekKey(now = Date.now()): string {
  const d = new Date(now + KST); d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)); // 그 주의 목요일
  const y = d.getUTCFullYear(), jan4 = new Date(Date.UTC(y, 0, 4));
  const w = 1 + Math.round(((d.getTime() - jan4.getTime()) / 86400_000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}
/** 이번 주 추첨 시각 (일요일 21:00 KST)의 epoch ms */
export function drawAt(now = Date.now()): number {
  const d = new Date(now + KST); const dow = (d.getUTCDay() + 6) % 7; // 월=0 … 일=6
  const sun = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (6 - dow), 21) - KST;
  return sun;
}

function fnv1a(s: string): number { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
/** 시드 난수 (mulberry32) */
export function rng(seed: string) { let a = fnv1a(seed); return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 응모권 수만큼 확률을 주고, 한 사람은 한 번만 당첨(높은 등수부터 뽑음) */
export function drawWinners(seed: string, entries: Entry[], prizes: Prize[] = PRIZES): Win[] {
  const r = rng(seed);
  const pool = entries.filter((e) => e.tickets > 0).map((e) => ({ id: e.id, t: Math.min(WEEK_CAP, Math.floor(e.tickets)) })).sort((a, b) => (a.id < b.id ? -1 : 1));
  const wins: Win[] = [];
  for (const p of [...prizes].sort((a, b) => a.rank - b.rank)) {
    for (let k = 0; k < p.count && pool.length; k++) {
      const total = pool.reduce((s, e) => s + e.t, 0);
      let x = r() * total, i = 0;
      while (x >= pool[i]!.t) { x -= pool[i]!.t; i++; }
      wins.push({ id: pool[i]!.id, rank: p.rank, prize: p.name });
      pool.splice(i, 1);
    }
  }
  return wins;
}
