import type { TestContext } from 'node:test';

/** 자원 수명 시험용 최소 DOM. 실제 브라우저 배치 시험을 대신하지 않는다. */
export class FakeElement extends EventTarget {
  children: unknown[] = []; style = {}; hidden = false; muted = false; srcObject: unknown = null;
  tagName: string;
  constructor(tagName: string) { super(); this.tagName = tagName; }
  setAttribute(k: string, v: string) { if (k === 'hidden') this.hidden = true; else Reflect.set(this, k, v); }
  append(...v: unknown[]) { this.children.push(...v); }
  replaceChildren(...v: unknown[]) { this.children = v; }
  play() { return Promise.resolve(); }
  pause() {}
}
export function globals(t: TestContext, values: Record<string, unknown>) {
  for (const [key, value] of Object.entries(values)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => { if (old) Object.defineProperty(globalThis, key, old); else Reflect.deleteProperty(globalThis, key); });
  }
}
export const fakeDocument = () => Object.assign(new EventTarget(), { createElement: (tag: string) => new FakeElement(tag), createElementNS: (_: string, tag: string) => new FakeElement(tag), createTextNode: (text: string) => ({ text }) });
export function deferred<T>() {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
export const flush = async () => { for (let n = 0; n < 10; n++) await Promise.resolve(); };
