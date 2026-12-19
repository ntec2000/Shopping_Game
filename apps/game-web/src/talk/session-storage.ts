import type { Session } from './matrix.ts';

const KEY = 'kkb-talk';
/** 저장소가 차단되면 현재 탭의 메모리 세션으로만 동작한다. */
export function saveTalkSession(storage: () => Storage, session: Session): boolean {
  try { storage().setItem(KEY, JSON.stringify(session)); return true; }
  catch { try { storage().removeItem(KEY); } catch { /* 차단된 저장소 */ } return false; }
}

export function loadTalkSession(storage: () => Storage): Session | null {
  try {
    const value = JSON.parse(storage().getItem(KEY) ?? 'null') as Session | null;
    return value?.token && value.userId ? value : null;
  } catch { try { storage().removeItem(KEY); } catch { /* 차단된 저장소 */ } return null; }
}
