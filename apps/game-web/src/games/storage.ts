/** 저장소 접근이 차단되어도 게임 화면이 열리도록 기본값을 사용한다. */
export function readGameNumber(read: () => string | null, fallback: number): number {
  try {
    const raw = read();
    if (raw === null || raw.trim() === '') return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
  } catch { return fallback; }
}

/** 잘못된 기록은 덮어쓰지 않고 이번 판 결과만 임시로 표시한다. */
export function updateGameRecord(read: () => string | null, write: (value: string) => void, win: boolean): [number, number] {
  const fallback: [number, number] = win ? [1, 0] : [0, 1];
  try {
    const raw = read();
    const parsed: unknown = raw === null ? [0, 0] : JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 2 || !parsed.every((n) => Number.isSafeInteger(n) && n >= 0 && n < Number.MAX_SAFE_INTEGER)) return fallback;
    const next: [number, number] = [parsed[0], parsed[1]];
    next[win ? 0 : 1]++;
    try { write(JSON.stringify(next)); } catch { /* 기록하지 못해도 게임은 계속한다 */ }
    return next;
  } catch { return fallback; }
}
