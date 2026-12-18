/**
 * 동네: 인증·매장 지도·소식판.
 * - 위치는 인증하는 순간에만 한 번 쓰고 저장하지 않는다. 저장은 동네 이름과 인증 시각뿐(30일 지나면 다시 인증).
 * - 매장 지도는 동네 중심에서 가까운 순. 거리는 대략(km 소수 1자리)만 보여 준다.
 * - 소식판 글은 개인정보를 가리고, 금지 낱말은 올리지 못한다.
 */
import { kitError } from '../kit/errors.ts';
import { bannedWord, maskPii } from './safety.ts';

export interface Dong { code: string; name: string; lat: number; lon: number; radiusKm: number }
export interface DongAuth { code: string; name: string; verifiedAt: number }
export const DONG_TTL_MS = 30 * 86_400_000;

export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** 동네 인증: 지금 위치가 동네 안(반경+오차 여유 0.5km)이면 인증. 정확도가 1km보다 나쁘면 다시 */
export function verifyDong(d: Dong, pos: { lat: number; lon: number; accuracy: number }, now: number): DongAuth {
  if (!Number.isFinite(pos.lat) || Math.abs(pos.lat) > 90 || Math.abs(pos.lon) > 180) throw kitError('invalid', '위치가 올바르지 않아요');
  if (pos.accuracy > 1000) throw kitError('wait', '위치가 정확하지 않아요. 밖에서 다시 해 주세요');
  if (distanceKm(d, pos) > d.radiusKm + 0.5) throw kitError('invalid', '지금 위치가 이 동네가 아니에요');
  return { code: d.code, name: d.name, verifiedAt: now };
}
export const dongValid = (a: DongAuth | null | undefined, now: number) => !!a && now - a.verifiedAt < DONG_TTL_MS;

export interface Store { id: string; name: string; lat: number; lon: number; category: string; open?: boolean }
export function nearbyStores(center: { lat: number; lon: number }, stores: readonly Store[], maxKm = 3, category?: string) {
  return stores.filter((s) => !category || s.category === category)
    .map((s) => ({ ...s, km: Math.round(distanceKm(center, s) * 10) / 10 }))
    .filter((s) => s.km <= maxKm).sort((a, b) => a.km - b.km || a.name.localeCompare(b.name, 'ko'));
}

export type PostKind = 'news' | 'ask' | 'lost' | 'meet' | 'store';
export interface LocalPost { kind: PostKind; title: string; body: string; photos: string[]; dong: string }
export function localPost(p: LocalPost, auth: DongAuth | null, now: number): LocalPost & { masked: boolean } {
  if (!dongValid(auth, now) || auth!.code !== p.dong) throw kitError('invalid', '동네 인증을 먼저 해 주세요');
  const title = p.title.replace(/\s+/g, ' ').trim().slice(0, 40), body = p.body.trim().slice(0, 2000);
  if (!title || !body) throw kitError('required', '제목과 내용을 넣어 주세요');
  if (p.photos.length > 10 || p.photos.some((u) => !u.startsWith('mxc://'))) throw kitError('uploadOnly', '올린 사진만 붙일 수 있어요');
  const bad = bannedWord(title + ' ' + body);
  if (bad) throw kitError('invalid', `올릴 수 없는 내용이 있어요: ${bad}`);
  const t = maskPii(title), b = maskPii(body);
  return { ...p, title: t.text, body: b.text, masked: t.found || b.found };
}
