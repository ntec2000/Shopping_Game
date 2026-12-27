export interface Saved { at: string; nums: number[] }

/** 손상된 저장값은 원본을 보존하고, 읽기와 변경을 중단한다. */
export function parseSaved(raw: string | null): Saved[] | null {
  if (raw === null) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return null;
    if (!data.every((entry) => entry && typeof entry === 'object' && typeof entry.at === 'string'
      && Number.isFinite(Date.parse(entry.at)) && Array.isArray(entry.nums) && entry.nums.length === 6
      && entry.nums.every((n: unknown) => Number.isInteger(n) && Number(n) >= 1 && Number(n) <= 45)
      && new Set(entry.nums).size === 6)) return null;
    return data as Saved[];
  } catch { return null; }
}
