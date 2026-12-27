// 화면 전환(docs/화면_전환.md): 사진이 커지는 자리 셈, 그리고 짧은 시간과 '쓰지 않음'으로 정한 전환을 지키는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ load: (url, ctx, next) => url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx) });
Object.assign(globalThis, { document: { documentElement: { classList: { toggle() {}, contains: () => false } } } });
const { contain, tuck } = await import('../src/ui/turn.ts');

test('큰 사진은 비율을 지키며 화면 안에 들어간다', () => {
  assert.deepEqual(contain(600, 400, { left: 0, top: 50, width: 360, height: 640 }), { left: 0, top: 250, width: 360, height: 240 });
  assert.deepEqual(contain(300, 600, { left: 0, top: 0, width: 360, height: 640 }), { left: 20, top: 0, width: 320, height: 640 });
});
test('누른 작은 사진과 똑같이 겹친 모양에서 시작한다', () => {
  const to = { left: 0, top: 250, width: 360, height: 240 };
  // 정사각형 칸에 가로 사진: 높이를 맞추고 옆을 똑같이 가린다. 모서리도 줄어든 만큼 키워 화면에서는 16px로 보인다
  assert.deepEqual(tuck({ left: 200, top: 480, width: 120, height: 120 }, to, 16), { transform: 'translate(80px, 170px) scale(0.5)', clipPath: 'inset(0px 60px round 32px)' });
  assert.deepEqual(tuck(to, to), { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px round 0px)' });
});
test('전환은 0.3초를 넘지 않고, 뒤집기와 큐브는 화면 전환에 쓰지 않는다', () => {
  const code = readFileSync(new URL('../src/ui/turn.ts', import.meta.url), 'utf8'), css = readFileSync(new URL('../src/ui/turn.css', import.meta.url), 'utf8');
  const times = [...code.matchAll(/duration: (?:back \? (\d+) : )?(\d+)/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean).map(Number);
  assert.ok(times.length >= 5); for (const t of times) assert.ok(t >= 200 && t <= 300, `${t}ms`);
  assert.doesNotMatch(code + css, /rotate[XY3]|perspective|infinite/);
});
