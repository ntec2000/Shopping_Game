import { test } from 'node:test';
import assert from 'node:assert/strict';
Object.assign(globalThis, { addEventListener: () => {} }); // install.ts가 불러올 때 창 이벤트를 듣는다
const { plainTap } = await import('../src/ui/fullscreen.ts');
const el = (tag: string, href?: string) => ({ closest: () => (tag ? { tagName: tag, getAttribute: () => href ?? null } : null) }) as unknown as Element;
test('전체 화면은 앱 안 메뉴나 빈 곳을 눌렀을 때만 켠다', () => {
  assert.equal(plainTap(el('A', '#/me')), true); assert.equal(plainTap(el('')), true);
  for (const x of [el('BUTTON'), el('INPUT'), el('LABEL'), el('A', 'https://a.b'), el('A', 'intent://x')]) assert.equal(plainTap(x), false);
});
