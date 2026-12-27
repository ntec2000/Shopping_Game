// 그림마다 얼굴 점 478개를 찾아 WORK/marks.json에 적는다. 앱에 든 MediaPipe(public/vision)를 쓴다.
// 쓰기: node scripts/avatar-photo/marks.mjs WORK   (playwright 필요)
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const work = process.argv[2], vision = new URL('../../public/vision/', import.meta.url).pathname, TYPE = { js: 'text/javascript', wasm: 'application/wasm', png: 'image/png' };
const server = createServer((q, r) => {
  const name = basename(q.url), file = [work, vision].map((d) => join(d, name)).find((f) => name && existsSync(f));
  if (!file) return r.setHeader('content-type', 'text/html').end('<title>marks</title>');
  r.setHeader('content-type', TYPE[name.split('.').pop()] ?? 'application/octet-stream').end(readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const b = await chromium.launch(), p = await b.newPage(); await p.goto(`http://127.0.0.1:${server.address().port}/`);
const marks = await p.evaluate(async (names) => {
  const V = await import('/vision_bundle.js'), L = await V.FaceLandmarker.createFromOptions({ wasmLoaderPath: '/vision_wasm_internal.js', wasmBinaryPath: '/vision_wasm_internal.wasm' }, { baseOptions: { modelAssetPath: '/face_landmarker.task', delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 1 }), out = {};
  for (const n of names) { const i = new Image(); i.src = `/${n}.png`; await i.decode(); const f = L.detect(i).faceLandmarks[0]; if (f) out[n] = f.map((q) => [+(q.x * i.width).toFixed(1), +(q.y * i.height).toFixed(1)]); }
  return out;
}, readdirSync(work).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)));
writeFileSync(join(work, 'marks.json'), JSON.stringify(marks)); console.log(Object.keys(marks).length, '장');
await b.close(); server.close();
