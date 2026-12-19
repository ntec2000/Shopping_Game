import { formatLine } from './analyze.ts';

/** 클립보드 접근 실패는 사용자에게 안내할 수 있도록 false로 돌려준다. */
export async function copyLine(nums: readonly number[], write?: (text: string) => Promise<void>): Promise<boolean> {
  if (!write) return false;
  try { await write(formatLine(nums)); return true; } catch { return false; }
}
