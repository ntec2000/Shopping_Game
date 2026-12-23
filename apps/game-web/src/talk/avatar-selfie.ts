/** 셀카로 닮게: 얼굴의 비율과 색만 읽고 사진은 바로 버린다. 얼굴 찾기도 기기 안에서 한다 */
import { h } from '../ui/dom.ts';
import { findFace } from '../ui/face-mesh.ts';
import { shapeOf, spots, type Ratio, type Rgb } from './app/look-alike.ts';

export interface Selfie { shape: Record<Ratio, number>; skin: Rgb; hair: Rgb }
export async function readSelfie(f: File): Promise<Selfie | null> {
  // 화면 보안 설정(img-src)이 blob: 그림을 막아 data: 주소로 연다
  const img = new Image(), r = new FileReader(); await new Promise((ok, no) => { img.onload = ok; img.onerror = r.onerror = no; r.onload = () => { img.src = String(r.result); }; r.readAsDataURL(f); });
  const k = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight)), cv = h('canvas', { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) }), g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, cv.width, cv.height); img.src = '';
  try {
    const p = await findFace(cv); if (!p) return null;
    const at = ([x, y]: readonly [number, number]): Rgb => { const d = g.getImageData(Math.max(0, Math.round(x) - 3), Math.max(0, Math.round(y) - 3), 7, 7).data, o = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let q = 0; q < 3; q++) o[q]! += d[i + q]!; const n = d.length / 4; return [o[0]! / n, o[1]! / n, o[2]! / n]; };
    const s = spots(p), a = at(s.cheeks[0]!), b = at(s.cheeks[1]!); return { shape: shapeOf(p), skin: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], hair: at(s.hair) };
  } finally { cv.width = 0; } // 캔버스를 비워 사진을 지운다
}
