/** 폼과 버튼을 조작하는 키는 게임 단축키로 가로채지 않는다. */
export function isGameKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return true;
  return !(target as Element).closest('button, input, textarea, select, a, [contenteditable]:not([contenteditable="false"])');
}

/** Caps Lock이나 Shift 상태에서도 WASD 입력을 동일하게 처리한다. */
export function normalizeGameKey(key: string): string { return key.length === 1 ? key.toLowerCase() : key; }
