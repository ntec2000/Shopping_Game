// 테마를 바꿀 수 있게: 색은 변수(design.css·v13.css의 :root/html.kd)로만 쓴다. 화면마다 직접 적은 색이 늘지 않게 막는다.
// shortcut: 이미 있는 색은 숫자로만 묶어 둠. 줄일 때마다 아래 숫자도 내린다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LIMIT = { css: 1099, ts: 360 }; // +3: 얼굴 보정 입술 색(물감 값이라 변수로 뺄 화면 색이 아님). // own-data.ts(테마·말풍선 색 목록)는 색을 모아 두는 곳이라 세지 않는다. 아바타(avatar2d, avatar3d, avatar-photo, face-mix)의 살색·머리·옷감 색도 그림 물감이라 세지 않는다
function count(dir: string, ext: string, re: RegExp): number {
  let n = 0;
<<<<<<< HEAD
  for (const f of readdirSync(dir)) { const q = join(dir, f); if (statSync(q).isDirectory()) n += count(q, ext, re); else if (q.endsWith(ext) && !q.endsWith('own-data.ts') && !/avatar(3d|2d|-sticker|-photo|-flat)|face-mix|mall-skins\.css/.test(q)) n += (readFileSync(q, 'utf8').match(re) ?? []).length; }
=======
  for (const f of readdirSync(dir)) { const q = join(dir, f); if (statSync(q).isDirectory()) n += count(q, ext, re); else if (q.endsWith(ext) && !q.endsWith('own-data.ts') && !q.endsWith('palette.ts') && !q.endsWith('emoticon-data.ts') && !/avatar(3d|2d|-sticker|-photo|-flat)|face-mix|mall-skins\.css/.test(q)) n += (readFileSync(q, 'utf8').match(re) ?? []).length; }
>>>>>>> 5fb2fe54 (Add whole-app themes, shared component sizes, line icons and a world clock with every country)
  return n;
}
test('직접 적은 색이 늘지 않는다', () => {
  const src = fileURLToPath(new URL('../src', import.meta.url));
  assert.ok(count(src, '.css', /#[0-9a-fA-F]{3,8}\b/g) <= LIMIT.css, 'CSS에 색을 직접 적지 말고 변수를 쓰세요');
  assert.ok(count(src, '.ts', /#[0-9a-fA-F]{6}\b/g) <= LIMIT.ts, '화면 코드에 색을 직접 적지 말고 변수를 쓰세요');
});
