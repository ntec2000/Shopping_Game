/** 멀티프로필: 고른 친구에게만 다른 이름과 사진을 보인다. 1:1 대화방의 내 이름표로 만든다 */
export const MULTI = 'com.kkakkabatalk.profiles', MULTI_MAX = 3;
export interface Multi { id: string; name: string; avatar?: string; to: string[] }
const MXC = /^mxc:\/\/[A-Za-z0-9.:-]{1,255}\/[A-Za-z0-9_-]{1,255}$/;
export function readMulti(raw: unknown): Multi[] {
  const l = (raw as { list?: unknown } | undefined)?.list, seen = new Set<string>(); if (!Array.isArray(l)) return [];
  return (l as Partial<Multi>[]).filter((x) => x && typeof x.id === 'string' && typeof x.name === 'string' && !!x.name.trim()).slice(0, MULTI_MAX).map((x) => ({
    id: x.id!.slice(0, 40), name: x.name!.trim().slice(0, 30), ...(typeof x.avatar === 'string' && MXC.test(x.avatar) && { avatar: x.avatar }), to: (Array.isArray(x.to) ? x.to : []).filter((u): u is string => typeof u === 'string' && u.startsWith('@') && !seen.has(u) && !!seen.add(u)), // 한 친구는 한 프로필만
  }));
}
/** 이 친구에게 보일 이름과 사진. 고르지 않은 친구에게는 기본 프로필 */
export const faceFor = (l: readonly Multi[], user: string, me: { name: string; avatar?: string }) => { const m = l.find((x) => x.to.includes(user)); return m ? { name: m.name, avatar: m.avatar } : { name: me.name, avatar: me.avatar }; };
