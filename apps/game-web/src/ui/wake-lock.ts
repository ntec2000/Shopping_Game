/** 화면을 떠난 뒤 도착한 잠금도 해제하고, 보임 이벤트가 겹쳐도 하나만 요청한다. */
export function holdScreen() {
  let lock: WakeLockSentinel | null = null, gone = false, pending = false;
  const release = (l: WakeLockSentinel | null) => { void l?.release().catch(() => {}); };
  const request = async () => {
    if (gone || pending || lock && !lock.released || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
    pending = true;
    try {
      const next = await navigator.wakeLock.request('screen');
      if (gone || document.visibilityState !== 'visible') release(next); else lock = next;
    } catch { /* 기기가 지원하지 않거나 절전 중이면 평소처럼 쓴다 */ }
    finally { pending = false; }
  };
  void request(); document.addEventListener('visibilitychange', request);
  return () => { if (gone) return; gone = true; document.removeEventListener('visibilitychange', request); release(lock); lock = null; };
}
