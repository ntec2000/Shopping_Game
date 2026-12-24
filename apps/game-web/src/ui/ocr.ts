/** 사진 속 한글과 영문을 이 기기 안에서 읽는다 (Tesseract, Apache-2.0, public/ocr). 사진은 어디에도 보내지 않는다. 도구(약 5MB)는 처음 쓸 때 한 번만 받는다 */
interface Worker { recognize(x: HTMLCanvasElement, o: object): Promise<{ data: { text: string } }>; setParameters(o: object): Promise<unknown>; reinitialize(l: string[], m: number): Promise<unknown>; terminate(): Promise<unknown> }
const HOME = new URL('./ocr/', document.baseURI).href; let tool: Promise<Worker> | null = null, idle = 0;
const open = () => tool ??= (import(/* @vite-ignore */ `${HOME}tesseract.esm.min.js`) as Promise<{ default: { createWorker(l: string[], m: number, o: object): Promise<Worker> } }>)
  .then((k) => k.default.createWorker(['kor'], 1, { workerPath: `${HOME}worker.min.js`, corePath: `${HOME}tesseract-core-simd-lstm.wasm.js`, langPath: HOME.slice(0, -1), workerBlobURL: false, cacheMethod: 'none' }))
  .catch((e) => { tool = null; throw e; });
/** 글자가 또렷하도록: 긴 변을 2000px로, 흑백으로, 밝기를 펴고, 어두운 바탕이면 뒤집는다 */
function clear(pic: ImageBitmap): HTMLCanvasElement {
  const k = Math.min(2.5, 2000 / Math.max(pic.width, pic.height)), c = document.createElement('canvas'); c.width = Math.round(pic.width * k); c.height = Math.round(pic.height * k);
  const g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = 'white'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(pic, 0, 0, c.width, c.height);
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data, hist = new Uint32Array(256), n = c.width * c.height;
  for (let i = 0; i < d.length; i += 4) { const v = Math.round(d[i]! * .3 + d[i + 1]! * .59 + d[i + 2]! * .11); d[i] = v; hist[v]!++; }
  const at = (p: number) => { let s = 0; for (let v = 0; v < 256; v++) if ((s += hist[v]!) >= n * p) return v; return 255; }, lo = at(.01), hi = Math.max(lo + 1, at(.99)), dark = at(.5) < (lo + hi) / 2;
  for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, Math.min(255, (d[i]! - lo) * 255 / (hi - lo))); d[i] = d[i + 1] = d[i + 2] = dark ? 255 - v : v; }
  g.putImageData(im, 0, 0); return c;
}
/**
 * 읽은 글. 읽지 못하면 빈 글. 한글만 켜고 읽어야 이름과 주소가 정확하고, 이메일과 누리집은 영문을 함께 켜야 읽힌다.
 * 그래서 english면 영문까지 켜고 한 번 더 읽어 뒤에 붙인다. 1분 동안 쓰지 않으면 도구를 닫아 메모리를 돌려준다
 */
export async function readText(pic: ImageBitmap, english = false): Promise<string> {
  clearTimeout(idle); const c = clear(pic), out: string[] = [];
  try {
    const w = await open();
    for (const langs of english ? [['kor'], ['kor', 'eng']] : [['kor']]) { await w.reinitialize(langs, 1); await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }); out.push((await w.recognize(c, { rotateAuto: true })).data.text); }
  } catch (e) { if (!out.length) throw e; }
  finally { idle = window.setTimeout(() => { const t = tool; tool = null; void t?.then((w) => w.terminate()).catch(() => {}); }, 60_000); }
  return out.join('\n');
}
