/** 내 아바타 스티커의 종류와 움직이는 PNG(APNG) 묶기. 화면이 없어 시험하기 쉽다 */
import type { MotionKey } from './avatar3d/motion.ts';
import type { Person2 } from './avatar2d.ts';

export type Mark = 'heart' | 'drop' | 'zzz' | 'anger' | 'bang' | 'spark' | 'dots';
/** 몸짓, 글, 옆에 그릴 표시, 한 바퀴 도는 시간(초), 2D 얼굴, 2D 움직임 */
export interface Sticker { key: MotionKey; text: string; mark?: Mark; loop: number; face: Partial<Pick<Person2, 'eyes' | 'brow'>> & { lips: string }; move: 'sway' | 'hop' | 'shake' | 'pop' }
export const STICKERS: readonly Sticker[] = [
  { key: 'hello', text: '안녕!', loop: 1.25, face: { lips: 'happy05' }, move: 'sway' }, { key: 'laugh', text: 'ㅋㅋㅋ', loop: 1, face: { eyes: 19, lips: 'happy16' }, move: 'hop' },
  { key: 'best', text: '최고!', mark: 'spark', loop: 2 / 3, face: { eyes: 18, lips: 'happy03' }, move: 'pop' }, { key: 'heart', text: '사랑해', mark: 'heart', loop: 1.25, face: { eyes: 19, lips: 'happy02' }, move: 'pop' },
  { key: 'thanks', text: '고마워요', loop: 2, face: { eyes: 19, lips: 'happy04' }, move: 'sway' }, { key: 'cheer', text: '파이팅!', mark: 'spark', loop: .5, face: { lips: 'happy05' }, move: 'hop' },
  { key: 'clap', text: '짝짝짝', loop: 4 / 3, face: { eyes: 19, lips: 'happy05' }, move: 'hop' }, { key: 'finger', text: '좋아해', mark: 'heart', loop: 2 / 3, face: { eyes: 18, lips: 'happy02' }, move: 'sway' },
  { key: 'wow', text: '헉!', mark: 'bang', loop: 1 / 3, face: { eyes: 9, lips: 'sad01' }, move: 'shake' }, { key: 'think', text: '음…', mark: 'dots', loop: 2, face: { eyes: 5, lips: 'sad03' }, move: 'sway' },
  { key: 'sad', text: '힝…', mark: 'drop', loop: 1, face: { eyes: 1, brow: 4, lips: 'sad04' }, move: 'sway' }, { key: 'angry', text: '흥!', mark: 'anger', loop: .5, face: { eyes: 8, brow: 13, lips: 'sad06' }, move: 'shake' },
  { key: 'sleepy', text: '잘 자요', mark: 'zzz', loop: 2.5, face: { eyes: 19, lips: 'sad03' }, move: 'sway' }, { key: 'no', text: '안 돼요', loop: 1 / 1.4, face: { eyes: 3, lips: 'sad05' }, move: 'shake' },
  { key: 'shy', text: '부끄러워', mark: 'heart', loop: 1 / .7, face: { eyes: 19, lips: 'happy13' }, move: 'sway' },
];
/** 한 바퀴를 몇 장으로 나눌까. 1초에 8장쯤, 파일이 커지지 않게 14장까지 */
export const framesOf = (s: Sticker) => Math.min(14, Math.max(4, Math.round(s.loop * 8)));

let table: Uint32Array | null = null;
function crc(b: Uint8Array): number { table ??= Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }); let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(name: string, body: Uint8Array): Uint8Array<ArrayBuffer> { const o = new Uint8Array(body.length + 12), v = new DataView(o.buffer); v.setUint32(0, body.length); for (let i = 0; i < 4; i++) o[4 + i] = name.charCodeAt(i); o.set(body, 8); v.setUint32(body.length + 8, crc(o.subarray(4, body.length + 8))); return o; }
/** PNG를 조각으로 나눈다 */
export function chunks(png: Uint8Array): [string, Uint8Array][] { const v = new DataView(png.buffer, png.byteOffset, png.byteLength), o: [string, Uint8Array][] = []; for (let i = 8; i + 12 <= png.length;) { const n = v.getUint32(i); if (i + 12 + n > png.length) break; o.push([String.fromCharCode(...png.subarray(i + 4, i + 8)), png.subarray(i + 8, i + 8 + n)]); i += n + 12; } return o; }
/** 크기가 같은 PNG 여러 장을 끝없이 도는 한 장으로 묶는다. 움직임을 모르는 곳에서는 첫 장이 보인다 */
export function apng(frames: readonly Uint8Array[], ms: number): Blob {
  const all = frames.map(chunks), head = all[0]?.find((c) => c[0] === 'IHDR')?.[1]; if (!head) throw new Error('png');
  const same = (h?: Uint8Array) => !!h && h.length === head.length && h.every((x, i) => x === head[i]); if (!all.every((f) => same(f.find((c) => c[0] === 'IHDR')?.[1]))) throw new Error('png size');
  const w = new DataView(head.buffer, head.byteOffset).getUint32(0), h = new DataView(head.buffer, head.byteOffset).getUint32(4), num = (...x: number[]) => { const o = new Uint8Array(x.length * 4), v = new DataView(o.buffer); x.forEach((n, i) => v.setUint32(i * 4, n)); return o; };
  const out: Uint8Array<ArrayBuffer>[] = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('acTL', num(frames.length, 0))]; let seq = 0;
  all.forEach((f, i) => { const c = new Uint8Array(26), v = new DataView(c.buffer); [seq++, w, h, 0, 0].forEach((n, k) => v.setUint32(k * 4, n)); v.setUint16(20, Math.round(ms)); v.setUint16(22, 1000); out.push(chunk('fcTL', c)); // 앞 장을 남기지 않고 통째로 바꾼다
    for (const [name, d] of f) if (name === 'IDAT') { if (!i) out.push(chunk('IDAT', d)); else { const b = new Uint8Array(d.length + 4); b.set(num(seq++)); b.set(d, 4); out.push(chunk('fdAT', b)); } } });
  out.push(chunk('IEND', new Uint8Array())); return new Blob(out, { type: 'image/png' });
}
