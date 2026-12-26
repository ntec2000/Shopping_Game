/** 내 아바타의 고른 값. 이 기기에만 둔다. 만들기 화면과 톡방 스티커가 함께 쓴다 */
import { BACK, BASES, DYE, EARS, EYE, GLASSES, HAIRS, HAIR_C, HATS, INNERS, LIP, make, MOODS, SAMPLES, SKIN, TOPS, type Avatar3 } from './avatar3d/recipe.ts';
import { line, safeLine, safeMix, type Line, type Mix } from './avatar-photo.ts';
import { FIGURES, SHAPES } from './avatar3d/model.ts';

export interface Mine { flat: boolean; /** 몽타주(3D 카툰이나 실사)를 보여 주나. 화풍은 mix.toon */ photo: boolean; mix: Mix; /** 지금 안 보는 화풍에서 만들던 모습 */ spare?: Mix; a: Avatar3; /** 2D 그림 */ line?: Line }
const KEY = 'kkb-avatar', int = (v: unknown, n: number, or: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < n ? v as number : or), num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : or);
/** 저장된 값이 깨졌거나 옛것이어도 화면이 멈추지 않게 하나씩 확인한다 */
export function safe(x: unknown): Mine {
  const o = (x && typeof x === 'object' ? x : {}) as { flat?: unknown; photo?: unknown; mix?: unknown; spare?: unknown; a?: Partial<Avatar3>; p?: { man?: unknown }; line?: unknown }, r = (o.a ?? {}) as Record<string, unknown>, d = SAMPLES[0]!;
  const of = <T extends string>(k: string, list: readonly (readonly [T, ...unknown[]])[], or: T) => list.find((v) => v[0] === r[k])?.[0] ?? or, sh = (r.shape ?? {}) as Record<string, unknown>, bd = (r.body ?? {}) as Record<string, unknown>, man = r.man === true;
  const a = make({ man, base: man ? 0 : int(r.base, BASES.length - 1, 0), shape: Object.fromEntries(SHAPES.map((k) => [k, num(sh[k], -1, 1, 0)])), body: Object.fromEntries(FIGURES.map((k) => [k, num(bd[k], -1, 1, 0)])), skin: int(r.skin, SKIN.length, d.skin), hair: of('hair', HAIRS, man ? 'dandy' : d.hair), hairC: int(r.hairC, HAIR_C.length, 0), eye: int(r.eye, EYE.length, 0), lip: int(r.lip, LIP.length, 0), lipAmount: num(r.lipAmount, 0, 1, d.lipAmount), blush: num(r.blush, 0, 1, d.blush), stubble: num(r.stubble, 0, 1, 0),
    top: of('top', TOPS, d.top), topA: int(r.topA, DYE.length, d.topA), topB: int(r.topB, DYE.length, d.topB), inner: of('inner', INNERS, d.inner), innerC: int(r.innerC, DYE.length, 0), pants: int(r.pants, DYE.length, d.pants), shoes: int(r.shoes, DYE.length, 0), glasses: of('glasses', GLASSES, ''), hat: of('hat', HATS, ''), hatC: int(r.hatC, DYE.length, 6), ear: of('ear', EARS, ''), mood: typeof r.mood === 'string' && Object.hasOwn(MOODS, r.mood) ? r.mood as Avatar3['mood'] : 'soft', back: int(r.back, BACK.length, 0) });
  return { flat: o.flat === true, photo: o.photo === true, mix: safeMix(o.mix), ...(o.spare && typeof o.spare === 'object' ? { spare: safeMix(o.spare) } : {}), ...(o.line && typeof o.line === 'object' ? { line: safeLine(o.line) } : o.flat === true ? { line: line(o.p?.man === true, 0) } : {}), a }; // 없앤 예전 2D를 쓰던 사람은 같은 성별의 새 2D로
}
export function loadMine(): Mine | null { try { const s = localStorage.getItem(KEY); return s ? safe(JSON.parse(s)) : null; } catch { return null; } }
export function saveMine(m: Mine) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* 저장 공간이 없으면 이번만 */ } }

/** 옷장: 넣어 둔 모습들. 그림은 이 기기에서 만든 작은 사진뿐이다 */
export interface Look { look: Mine; pic: string }
export const CLOSET = 12;
const ROOM = 'kkb-avatar-closet', gone = (x: unknown) => { const o = (x ?? {}) as Record<string, unknown>; return o.flat === true && o.photo !== true && !o.line; }; // 없앤 예전 2D
export function readCloset(): Look[] { try { const l: unknown = JSON.parse(localStorage.getItem(ROOM) ?? '[]'); return (Array.isArray(l) ? l : []).filter((x): x is Look => !!x && typeof x.pic === 'string' && x.pic.startsWith('data:image/jpeg;base64,') && !gone(x.look)).slice(0, CLOSET).map((x) => ({ look: safe(x.look), pic: x.pic })); } catch { return []; } }
export function writeCloset(l: readonly Look[]): boolean { try { localStorage.setItem(ROOM, JSON.stringify(l)); return true; } catch { return false; } }
