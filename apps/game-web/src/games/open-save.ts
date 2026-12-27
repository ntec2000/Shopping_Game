/** 공개 게임이 보내는 기록은 믿지 않는다: 글자 값만, 크기 안에서만 받아 게임마다 따로 둔다. */
export const SAVE_MAX = 200_000;
export function cleanSave(data: unknown): string | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const rows = Object.entries(data); if (rows.length > 200 || !rows.every(([, v]) => typeof v === 'string')) return null;
  const s = JSON.stringify(data); return s.length <= SAVE_MAX ? s : null;
}
export function parseSave(raw: string | null): Record<string, string> {
  try { const d: unknown = JSON.parse(raw ?? '{}'); return cleanSave(d) ? d as Record<string, string> : {}; } catch { return {}; }
}
