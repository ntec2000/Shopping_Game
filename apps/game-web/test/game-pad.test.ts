import { test } from 'node:test';
import assert from 'node:assert/strict';

test('방향 패드는 클릭 활성화로 키보드와 터치를 처리한다', async () => {
  class FakeElement {
    children: unknown[] = [];
    listeners = new Map<string, () => void>();
    setAttribute() {}
    append(...items: unknown[]) { this.children.push(...items); }
    addEventListener(type: string, listener: () => void) { this.listeners.set(type, listener); }
  }
  const previous = globalThis.document;
  const previousParser = globalThis.DOMParser;
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => new FakeElement() } });
  Object.defineProperty(globalThis, 'DOMParser', { configurable: true, value: class {} });
  try {
    const { pad } = await import('../src/games/kit.ts');
    const calls: string[] = [];
    const root = pad((direction) => calls.push(direction)) as unknown as FakeElement;
    const left = root.children[0] as FakeElement;
    assert.equal(left.listeners.has('pointerdown'), false);
    left.listeners.get('click')?.();
    assert.deepEqual(calls, ['left']);
  } finally { Object.defineProperty(globalThis, 'document', { configurable: true, value: previous }); Object.defineProperty(globalThis, 'DOMParser', { configurable: true, value: previousParser }); }
});
