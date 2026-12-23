// 아바타 만들기의 고르기 그림(public/avatar3d/pick.webp)을 다시 그린다. 자료를 바꿨을 때만 쓴다.
// 쓰는 법: npx vite --port 5199 를 켠 뒤 node scripts/avatar3d-pick.mjs [playwright 경로]
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.argv[2] ?? 'playwright');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage();
await p.goto('http://localhost:5199/manifest.webmanifest');
const url = await p.evaluate(async () => {
  const [{ Stage }, R, { poseAt }] = await Promise.all(['stage', 'recipe', 'motion'].map((x) => import(`/src/talk/avatar3d/${x}.ts`)));
  const S = 160, N = 10, s = new Stage(S * 2), list = R.PICKS, cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = S * N; cv.height = S * Math.ceil(list.length / N); g.imageSmoothingQuality = 'high';
  for (const [i, [kind, id]] of list.entries()) {
    const face = ['brow', 'beard', 'glasses', 'face'].includes(kind), worn = kind === 'top' || kind === 'bottom' || kind === 'shoes', a = { ...R.BASE, age: 26, back: 8, hair: kind === 'hair' ? id : kind === 'hat' ? 'short01' : worn ? 'short02' : '', hairColor: 2, topColor: kind === 'top' ? 12 : 3, bottomColor: 13, gender: kind === 'beard' ? 1 : .35 };
    if (kind === 'sample') Object.assign(a, R.sample(+id)); else a[kind] = id; await s.set(R.readAvatar(a)); s.turn = kind === 'sample' ? .15 : worn ? .3 : face ? 0 : .35; s.pose(poseAt('calm', 0, 1, false));
    s.frame(kind === 'sample' || kind === 'hair' || kind === 'hat' ? 'bust' : face ? 'face' : kind === 'top' ? 'act' : 'full'); s.draw();
    const [x, y, w] = kind === 'bottom' ? [.25, .45, .5] : kind === 'shoes' ? [.34, .74, .32] : kind === 'top' ? [.12, .22, .76] : [0, 0, 1]; g.drawImage(s.renderer.domElement, x * S * 2, y * S * 2, w * S * 2, Math.min(w, 1 - y) * S * 2, (i % N) * S, Math.floor(i / N) * S, S, S * Math.min(w, 1 - y) / w);
  }
  return cv.toDataURL('image/webp', .8);
});
writeFileSync(new URL('../public/avatar3d/pick.webp', import.meta.url), Buffer.from(url.split(',')[1], 'base64')); await b.close();
