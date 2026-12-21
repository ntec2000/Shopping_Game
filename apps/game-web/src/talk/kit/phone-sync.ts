/** 연락처 자동 동기화의 규칙. seen: 이미 한 번 자동으로 더한 사람(지운 친구를 다시 넣지 않게) */
export interface SyncState { on: boolean; at: number; seen: string[] }
export const DAY = 20 * 3600_000;
export function readSync(raw: string | null): SyncState | null {
  try { const x = JSON.parse(raw ?? 'null') as SyncState | null; return x && typeof x.on === 'boolean' ? { on: x.on, at: Number(x.at) || 0, seen: Array.isArray(x.seen) ? x.seen.filter((s) => typeof s === 'string') : [] } : null; } catch { return null; }
}
export const due = (s: SyncState | null, now: number) => !!s?.on && (now - s.at >= DAY || s.at > now);
/** 새로 더할 사람: 나, 이미 친구, 차단한 사람, 전에 더했던 사람은 뺀다 */
export const toAdd = <T extends { id: string }>(hits: readonly T[], me: string, friends: Record<string, unknown>, blocked: readonly string[], seen: readonly string[]): T[] => {
  const out = new Map<string, T>();
  for (const x of hits) if (x.id !== me && !friends[x.id] && !blocked.includes(x.id) && !seen.includes(x.id) && !out.has(x.id)) out.set(x.id, x);
  return [...out.values()];
};
