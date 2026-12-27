/** 저장소를 읽지 못하면 자동 팝업을 띄우지 않고 홈 이용을 계속한다. */
export function shouldShowDailyPopup(read: () => string | null, day: string): boolean {
  try { return read() !== day; } catch { return false; }
}
