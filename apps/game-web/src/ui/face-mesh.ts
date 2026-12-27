/** 얼굴 특징점(MediaPipe Face Landmarker, public/mp). 이 화면을 열 때만 받고, 사진은 기기 밖으로 보내지 않는다 */
import { FACE, type Pt } from './face-data.ts';
interface Landmarker { detect(img: HTMLCanvasElement): { faceLandmarks: { x: number; y: number }[][] } }
interface VisionLib { FilesetResolver: { forVisionTasks(base: string): Promise<unknown> }; FaceLandmarker: { createFromOptions(f: unknown, o: object): Promise<Landmarker> } }

const BASE = () => new URL('./mp/1.5.0', document.baseURI).href;
let ready: Promise<Landmarker> | null = null;
function lib(): Promise<VisionLib> {
  const w = window as unknown as { Vision?: VisionLib };
  if (w.Vision) return Promise.resolve(w.Vision);
  return new Promise((ok, no) => { const s = document.createElement('script'); s.src = `${BASE()}/vision_bundle.js`; s.onload = () => (w.Vision ? ok(w.Vision) : no(new Error('face lib'))); s.onerror = () => no(new Error('face lib')); document.head.append(s); });
}
function model(): Promise<Landmarker> {
  return ready ??= lib().then(async (v) => v.FaceLandmarker.createFromOptions(await v.FilesetResolver.forVisionTasks(BASE()), { baseOptions: { modelAssetPath: `${BASE()}/face_landmarker.task` }, runningMode: 'IMAGE', numFaces: 1 }))
    .catch((e: unknown) => { ready = null; throw e; });
}
/** 캔버스에서 얼굴 하나의 점 478개(캔버스 픽셀 좌표). 못 찾거나 불러오지 못하면 null */
export async function findFace(cv: HTMLCanvasElement): Promise<Pt[] | null> {
  try { const f = (await model()).detect(cv).faceLandmarks[0]; return f && f.length > 400 ? f.map((p) => [p.x * cv.width, p.y * cv.height] as Pt) : null; } catch { return null; }
}
/** 피부만 255, 눈·눈썹·입술·배경은 0인 가림판(픽셀마다). 가장자리는 흐리게 */
export function skinMask(pts: Pt[], w: number, h: number): Uint8ClampedArray {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true })!;
  const poly = (ids: readonly number[]) => { x.beginPath(); ids.forEach((i, k) => { const [px, py] = pts[i]!; if (k) x.lineTo(px, py); else x.moveTo(px, py); }); x.closePath(); x.fill(); };
  const [a, b] = [pts[FACE.cheekL]!, pts[FACE.cheekR]!];
  x.filter = `blur(${Math.max(2, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 40))}px)`; // 지원 안 하는 브라우저는 그냥 딱딱한 경계
  x.fillStyle = '#fff'; poly(FACE.oval);
  x.globalCompositeOperation = 'destination-out'; for (const ids of [FACE.eyeL, FACE.eyeR, FACE.browL, FACE.browR, FACE.lips]) poly(ids);
  const d = x.getImageData(0, 0, w, h).data, m = new Uint8ClampedArray(w * h); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3]!; return m;
}
