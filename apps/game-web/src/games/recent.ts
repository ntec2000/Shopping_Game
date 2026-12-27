/** 잘못된 최근 게임 저장값은 원본을 보존하고 기록을 추가하지 않는다. */
export function recentIds(raw: string | null): string[] | null {
  if (raw === null) return [];
  try {
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data) && data.every((id) => typeof id === 'string') ? data : null;
  } catch { return null; }
}

export function addRecent(ids: readonly string[], id: string): string[] {
  return [id, ...ids.filter((item) => item !== id)].slice(0, 5);
}
