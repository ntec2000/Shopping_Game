import { readDays, type DDay } from './ddays.ts';
/** 프로필 꾸미기 자료: 배경, 스티커, 디데이, 음악, 효과, 지난 사진. 남이 쓴 값이므로 모양을 모두 확인하고 읽는다 */
import { isScene, type SceneId } from './avatar-art.ts';
import { SONGS } from '../ui/songs.ts';

export const FX = { snow: ['눈', '❄️'], petal: ['꽃잎', '🌸'], heart: ['하트', '💕'], spark: ['반짝', '✨'] } as const;
export type FxId = keyof typeof FX;
export const STICKERS = ['😀', '😎', '🥰', '🤩', '😺', '🐶', '🐰', '🐻', '🌸', '🌻', '🍀', '🌈', '⭐', '🌙', '☀️', '❄️', '❤️', '💜', '💯', '🔥', '🎉', '🎂', '🎁', '🎈', '☕', '🍰', '🍜', '🍺', '⚽', '🎮', '🎧', '📷', '✈️', '🚗', '🏠', '💪'] as const;
export interface Sticker { e: string; /** 화면의 어디 (0~100) */ x: number; y: number }
export interface Look { /** 배경 사진 주소(mxc) 또는 배경 색 */ bg?: string; /** 배경 어둡게 0~60, 흐리게 0~10 */ dim?: number; blur?: number; stickers: Sticker[]; day?: { t: string; on: string }; /** D-Day 여러 개(공개본: 나만 보기 없음, 매년 반복은 해 없음) */ days?: DDay[]; music?: string; fx?: FxId; /** 움직이는 프로필. of: 어느 사진과 짝인지. 사진이 바뀌면 쓰지 않는다 */ move?: { of: string; url: string }; /** 이 프로필 사진(mxc)은 가상 인물이다. 사진이 바뀌면 쓰지 않는다 */ virtual?: string; /** 지난 프로필 사진, 새것부터 */ photos: string[] }
export const MXC = /^mxc:\/\/[A-Za-z0-9.:-]{1,255}\/[A-Za-z0-9_-]{1,255}$/, PHOTOS = 12, STICKER_MAX = 8;
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const at = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 100;
export const isDay = (v: unknown): v is string => { if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v)) return false; const t = Date.parse(`${v}T00:00:00Z`); return !Number.isNaN(t) && new Date(t).toISOString().startsWith(v); };
export const isBg = (v: unknown): v is string => isScene(v) || typeof v === 'string' && MXC.test(v);
export function readLook(raw: unknown): Look {
  const v = obj(raw), d = obj(v.day), t = typeof d.t === 'string' ? d.t.trim().slice(0, 20) : '';
  const mv = obj(v.move);
  return {
    ...(typeof mv.of === 'string' && typeof mv.url === 'string' && MXC.test(mv.of) && MXC.test(mv.url) && { move: { of: mv.of, url: mv.url } }),
    ...(typeof v.virtual === 'string' && MXC.test(v.virtual) && { virtual: v.virtual }),
    ...(isBg(v.bg) && { bg: v.bg }), ...(Number.isInteger(v.dim) && (v.dim as number) > 0 && (v.dim as number) <= 60 && { dim: v.dim as number }), ...(Number.isInteger(v.blur) && (v.blur as number) > 0 && (v.blur as number) <= 10 && { blur: v.blur as number }), ...(t && isDay(d.on) && { day: { t, on: d.on } }), ...(readDays(v.days).length && { days: readDays(v.days).filter((x) => !x.me) }), ...(typeof v.music === 'string' && Object.hasOwn(SONGS, v.music) && { music: v.music }), ...(typeof v.fx === 'string' && Object.hasOwn(FX, v.fx) && { fx: v.fx as FxId }),
    stickers: (Array.isArray(v.stickers) ? v.stickers : []).map(obj).filter((s) => (STICKERS as readonly unknown[]).includes(s.e) && at(s.x) && at(s.y)).slice(0, STICKER_MAX).map((s) => ({ e: s.e as string, x: Math.round(s.x as number), y: Math.round(s.y as number) })),
    photos: [...new Set((Array.isArray(v.photos) ? v.photos : []).filter((x): x is string => typeof x === 'string' && MXC.test(x)))].slice(0, PHOTOS),
  };
}
/** 오늘까지 며칠. 지난 날은 첫날을 1일로 센다 (D+), 남은 날은 D- */
export function dday(on: string, now = Date.now()): string {
  const n = Math.round((Date.parse(`${on}T00:00:00Z`) - Date.parse(`${new Date(now + 9 * 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`)) / 86_400_000);
  return n > 0 ? `D-${n}` : n ? `D+${1 - n}` : 'D-Day';
}
/** 사진을 바꿀 때 앞의 사진을 지난 사진에 넣는다 */
export const pastPhotos = (l: Look, old: string | undefined, now?: string): string[] => [...new Set([...(old && MXC.test(old) ? [old] : []), ...l.photos])].filter((x) => x !== now).slice(0, PHOTOS);
export const sceneOf = (l: Look): SceneId => isScene(l.bg) ? l.bg : 'sky';
