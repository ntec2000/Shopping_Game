/** 24시간 동안 보이는 한 줄 메모 (내 스토리 방의 상태) */
export const NOTE = 'com.kkakkabatalk.note', NOTE_LEN = 60, DAY = 86_400_000;
export const noteContent = (text: string, now: number) => ({ text: [...text.replace(/\s+/g, ' ').trim()].slice(0, NOTE_LEN).join(''), at: now });
export function readNote(v: Record<string, unknown>, now: number): { text: string; at: number } | null {
  return typeof v.text === 'string' && v.text.trim() && typeof v.at === 'number' && Number.isSafeInteger(v.at) && v.at > now - DAY && v.at <= now + 60_000 ? { text: [...v.text.replace(/\s+/g, ' ').trim()].slice(0, NOTE_LEN).join(''), at: v.at } : null;
}
