// 만들기 화면에서 고르는 작은 그림 122칸을 한 장(public/avatar3d/pick.webp)으로 그린다. 인물·머리·옷을 바꾼 뒤 다시 돌린다.
// 쓰는 법: npx vite --port 5199 를 켠 뒤 node scripts/avatar3d-pick.mjs
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage();
p.on('pageerror', (e) => console.log(e.message)); await p.goto('http://localhost:5199/manifest.webmanifest');
const url = await p.evaluate(async () => {
  const [{ Stage }, R, M] = await Promise.all([import('/src/talk/avatar3d/stage.ts'), import('/src/talk/avatar3d/recipe.ts'), import('/src/talk/avatar3d/motion.ts')]);
  const C = 144, s = new Stage(C * 2), cv = document.createElement('canvas'), { PICK, make } = R; cv.width = C * PICK.cols; cv.height = C * PICK.rows; const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; let n = 0;
  const put = async (a, shot = 'bust', m = 'calm') => { s.turn = m === 'calm' ? -.12 : 0; await s.set(a); s.pose(M.poseAt(m, .35, 1, false), m === 'calm'); s.frame(shot); s.draw(); g.drawImage(s.renderer.domElement, n % PICK.cols * C, Math.floor(n / PICK.cols) * C, C, C); n++; };
  const she = { hair: 'bob', hairC: 1, top: 'knit', topA: 1, back: 8 }, he = { ...she, man: true, hair: 'dandy' };
  for (const a of R.SAMPLES) await put(a);
  for (const [man, base] of R.BASES) await put(make({ ...(man ? he : she), man, base, hair: man ? 'part' : 'bun' }), 'face');
  for (const [hair, , who] of R.HAIRS) await put(make({ ...(who === 'm' || hair === 'wolf' ? he : she), hair }));
  for (const [i, [top]] of R.TOPS.entries()) await put(make({ ...(i % 2 ? he : she), hair: i % 2 ? 'dandy' : 'low', top, topA: [12, 0, 0, 12, 18, 9, 16, 5, 15, 6, 13, 14, 1][i], topB: [6, 14, 10, 8, 6, 6, 6, 6, 1, 6, 18, 0, 17][i], inner: top === 'jacket' || top === 'vest' ? 'shirt' : '' }));
  for (const [glasses] of R.GLASSES) await put(make({ ...she, hair: 'low', glasses }), 'face');
  for (const [hat] of R.HATS) await put(make({ ...she, hat, hatC: hat === 'phones' ? 0 : hat === 'beret' ? 17 : 14 }));
  for (const [ear] of R.EARS) await put(make({ ...she, hair: 'bun', ear }), 'face');
  for (const mood of Object.keys(R.MOODS)) await put(make({ ...she, hair: 'low', mood }), 'face');
  for (const m of M.MOTION_KEYS) await put(make({ ...she, top: 'hoodie', topA: 9 }), 'act', m);
  console.log(n); return [n, cv.toDataURL('image/webp', .84)];
});
writeFileSync(new URL('../public/avatar3d/pick.webp', import.meta.url), Buffer.from(url[1].split(',')[1], 'base64')); console.log(url[0], '칸'); await b.close();
