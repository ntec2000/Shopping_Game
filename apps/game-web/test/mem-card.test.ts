import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contrast } from '../src/talk/palette.ts';

const src = readFileSync(new URL('../src/ui/mem-card.ts', import.meta.url), 'utf8');
const hex = (hsl: string) => { const [h, s, l] = hsl.match(/[\d.]+/g)!.map(Number) as [number, number, number], a = s / 100 * Math.min(l / 100, 1 - l / 100); return '#' + [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join(''); };
test('멤버십 카드는 어느 모양에서나 글자가 읽힌다', () => {
  const rows = [...src.matchAll(/^ {2}(\w+): \['[^']+', '([^']+)', '([^']+)', '\w+', '[^']+', '([^']+)', '([^']+)'\]/gm)]; assert.equal(rows.length, 9);
  for (const [, k, a, b, ink, accent] of rows) for (const bg of [a!, b!]) for (const fg of [ink!, accent!]) assert.ok(contrast(hex(bg), hex(fg)) >= 4.5, `${k} ${bg} ${fg} ${contrast(hex(bg), hex(fg)).toFixed(2)}`);
});
