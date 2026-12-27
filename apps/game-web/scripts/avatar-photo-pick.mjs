// 몽타주에서 고르는 작은 그림(public/avatar-mix나 avatar-toon의 pick-*.webp, 가로 8칸)을 그린다. 그림이나 목록을 바꾼 뒤 다시 돌린다.
// 쓰는 법: npx vite --port 5199 를 켠 뒤 node scripts/avatar-photo-pick.mjs       (3D 카툰은 끝에 toon)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch(), p = await b.newPage(); p.on('pageerror', (e) => console.log(e.message)); await p.goto('http://localhost:5199/manifest.webmanifest');
const toon = process.argv[2] === 'toon', all = await p.evaluate(async (toon) => {
  const [{ drawMix, drawFull }, P, { FACES }] = await Promise.all([import('/src/talk/face-mix.ts'), import('/src/talk/avatar-photo.ts'), toon ? import('/src/talk/face-toon-data.ts').then((x) => ({ FACES: x.TOON_FACES })) : import('/src/talk/face-mix-data.ts')]), out = {};
  /** 얼굴에서 보여 줄 곳: 가운데와 너비(그림 720칸 기준) */
  const sheet = async (name, list, w, h) => {
    const cv = document.createElement('canvas'); cv.width = w * 8; cv.height = h * Math.ceil(list.length / 8); const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high';
    for (const [i, [m, [cx, cy, cw] = [360, 344, 672]]] of list.entries()) { const c = await drawMix(m, 672, '#eef0ec'), ch = cw * h / w; g.drawImage(c, cx - 24 - cw / 2, cy - 8 - ch / 2, cw, ch, i % 8 * w, Math.floor(i / 8) * h, w, h); }
    out[name] = cv.toDataURL('image/webp', .8);
  };
  /** 전신은 세로로 긴 칸 */
  const tall = async (name, list) => { const w = 144, h = 256, cv = document.createElement('canvas'); cv.width = w * 8; cv.height = h * Math.ceil(list.length / 8); const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; for (const [i, m] of list.entries()) g.drawImage(await drawFull(m, 576, '#eef0ec'), i % 8 * w, Math.floor(i / 8) * h, w, h); out[name] = cv.toDataURL('image/webp', .8); };
  for (const man of [false, true]) {
    const g = man ? 'm' : 'w', F = FACES[g], base = { ...P.people(toon, man)[0], hair: 0, hairC: 0, top: 0, lash: 0, hat: 0, glasses: 0 }, each = (f) => F.map((x, i) => f({ ...base, face: i, eyes: i, brows: i, nose: i, mouth: i }, x));
    const pair = (a, z, w) => [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2, w];
    await sheet(`${g}-face`, each((m) => [{ ...m, eyes: -1, brows: -1, nose: -1, mouth: -1 }, [360, 300, 430]]), 144, 144);
    await sheet(`${g}-brows`, each((m, x) => [m, pair(x.browR, x.browL, 230)]), 176, 88); await sheet(`${g}-eyes`, each((m, x) => [m, pair(x.eyeR, x.eyeL, 220)]), 176, 88);
    await sheet(`${g}-nose`, each((m, x) => [m, [x.nose[0], x.nose[1] + 8, 130]]), 144, 144); await sheet(`${g}-mouth`, each((m, x) => [m, [x.mouth[0], x.mouth[1], 170]]), 176, 88);
    await sheet(`${g}-hair`, P.PHOTO_HAIR[g].map((_, hair) => [{ ...base, hair, hairC: 1 }, [360, 320, 560]]), 144, 144); await sheet(`${g}-top`, P.PHOTO_TOP.map((_, top) => [{ ...base, top, hair: man ? 1 : 0 }]), 144, 144);
    await sheet(`${g}-hat`, P.PHOTO_HAT[g].map((_, hat) => [{ ...base, hat }, [360, 290, 560]]), 144, 144); await sheet(`${g}-people`, P.people(toon, man).map((m) => [m]), 208, 208);
    if (!toon) await tall(`${g}-body`, P.PHOTO_BODY[g].map((_, body) => ({ ...base, hair: man ? 1 : 4, body })));
  }
  const she = { ...P.people(toon, false)[0], hair: 0, top: 0, lash: 0 }, e = FACES.w[0]; await sheet('glasses', P.PHOTO_GLASSES.map((_, glasses) => [{ ...she, glasses }, [360, e.eyeR[1] + 20, 330]]), 144, 144); await sheet('lash', P.LASHES.map((_, lash) => [{ ...she, lash }, [e.eyeR[0], e.eyeR[1], 96]]), 144, 144);
  const ear = [e.mid + e.half, e.eyeL[1] + 40, 130]; await sheet('lug', P.EAR_SHAPES.map((_, lug) => [{ ...she, lug }, ear]), 144, 144); await sheet('ring', P.PHOTO_EAR.map((_, ring) => [{ ...she, ring }, [ear[0], ear[1] + 24, 110]]), 144, 144); await sheet('neck', P.PHOTO_NECK.map((_, neck) => [{ ...she, neck }, [360, 520, 310]]), 144, 144);
  return out;
}, toon);
for (const [k, u] of Object.entries(all)) writeFileSync(new URL(`../public/avatar-${toon ? 'toon' : 'mix'}/pick-${k}.webp`, import.meta.url), Buffer.from(u.split(',')[1], 'base64')); console.log(Object.keys(all).length, '장'); await b.close();
