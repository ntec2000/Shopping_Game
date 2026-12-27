export type Direction = 'up' | 'down' | 'left' | 'right' | 'act';

/** 보조 마우스 버튼이나 추가 손가락은 게임 입력을 시작하지 않는다. */
export function canStartSwipe(event: { button: number; isPrimary: boolean }): boolean {
  return event.button === 0 && event.isPrimary;
}

/** 눌렀던 포인터가 종료된 경우에만 게임 방향을 판정한다. */
export class SwipeInput {
  private start: { id: number; x: number; y: number } | null = null;
  down(id: number, x: number, y: number): void { if (!this.start) this.start = { id, x, y }; }
  cancel(id: number): void { if (this.start?.id === id) this.start = null; }
  up(id: number, x: number, y: number): Direction | null {
    if (!this.start || this.start.id !== id) return null;
    const dx = x - this.start.x, dy = y - this.start.y;
    this.start = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return 'act';
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  }
}
