/**
 * 음성 메시지·위치 공유·이모티콘.
 * - 음성: m.audio + org.matrix.msc3245.voice + 파형(0~1024, 최대 100칸) (Element와 같은 모양)
 * - 위치: m.location, geo:위도,경도;u=정확도 (지도 링크는 화면에서). 실시간 위치는 하지 않는다.
 * - 이모티콘: m.sticker. 우리가 만든 이모티콘 묶음만 쓴다(다른 앱 이모티콘 그림 쓰지 않음).
 */
import { kitError } from './errors.ts';
export const VOICE_MAX_MS = 5 * 60_000;

/** 녹음 소리 크기(0~1)를 100칸 파형으로 줄인다 */
export function waveform(samples: ArrayLike<number>, bars = 100): number[] {
  if (!samples.length) return [];
  const n = Math.min(bars, samples.length), step = samples.length / n, out: number[] = [];
  for (let i = 0; i < n; i++) {
    let peak = 0;
    for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j++) peak = Math.max(peak, Math.abs(samples[j]!));
    out.push(Math.round(Math.min(1, peak) * 1024));
  }
  return out;
}
export function voiceContent(url: string, durationMs: number, size: number, wave: readonly number[], mimetype = 'audio/ogg') {
  if (!url.startsWith('mxc://')) throw kitError('uploadOnly', '올린 파일만 보낼 수 있어요');
  const d = Math.round(Math.min(VOICE_MAX_MS, Math.max(0, durationMs)));
  const sec = Math.max(1, Math.round(d / 1000));
  return { msgtype: 'm.audio', body: `음성 메시지 (${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')})`, url,
    info: { mimetype, size, duration: d }, 'org.matrix.msc1767.audio': { duration: d, waveform: wave.slice(0, 100).map((v) => Math.max(0, Math.min(1024, Math.round(v)))) },
    'org.matrix.msc3245.voice': {} };
}

export function locationContent(lat: number, lon: number, accuracy?: number, label = '보낸 위치') {
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw kitError('invalid', '위치가 올바르지 않아요');
  const r = (v: number) => Math.round(v * 1e6) / 1e6;
  const geo = `geo:${r(lat)},${r(lon)}${accuracy ? `;u=${Math.round(accuracy)}` : ''}`;
  return { msgtype: 'm.location', body: `${label.slice(0, 50)} (${r(lat)}, ${r(lon)})`, geo_uri: geo,
    'org.matrix.msc3488.location': { uri: geo, description: label.slice(0, 50) }, 'org.matrix.msc3488.asset': { type: 'm.self' } };
}
export function readLocation(content: Record<string, unknown>): { lat: number; lon: number; acc?: number } | null {
  const m = typeof content.geo_uri === 'string' ? /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:;u=(\d+(?:\.\d+)?))?$/.exec(content.geo_uri) : null;
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon, acc: m[3] ? Number(m[3]) : undefined } : null;
}

export interface Sticker { id: string; body: string; url: string; w: number; h: number }
export interface StickerPack { id: string; name: string; stickers: Sticker[] }
export function stickerContent(s: Sticker) {
  if (!s.url.startsWith('mxc://')) throw kitError('uploadOnly', '올린 이모티콘만 보낼 수 있어요');
  return { body: s.body.slice(0, 30), url: s.url, info: { w: s.w, h: s.h, mimetype: 'image/webp' } };
}
/** 최근 쓴 이모티콘 (앞으로 옮기고 24개까지) */
export const recentStickers = (list: readonly string[], used: string) => [used, ...list.filter((x) => x !== used)].slice(0, 24);
