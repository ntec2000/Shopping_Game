import { emptyProfile, setLinks, setBirthday, birthdaysToday, statusNow, type Profile2 } from './kit/profile2.ts';
import { readLook } from './look-data.ts';
import { isT16 } from './app/type16.ts';
import type { MatrixClient } from './matrix.ts';

export const PUBLIC_PROFILE = 'com.kkakkabatalk.profile_public';
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
export function readProfileExtra(raw: unknown): Profile2 {
  const v = obj(raw); let p = emptyProfile();
  if (Array.isArray(v.links) && v.links.length <= 5) {
    const links = v.links.filter((x) => typeof obj(x).label === 'string' && (obj(x).label as string).length <= 20 && typeof obj(x).url === 'string' && (obj(x).url as string).length <= 300) as { label: string; url: string }[];
    for (const link of links) { try { p = setLinks(p, [...p.links, link]); } catch { /* 잘못된 링크 하나 때문에 나머지를 숨기지 않는다. */ } }
  }
  const s = obj(v.status);
  if (typeof s.text === 'string' && s.text.length <= 60 && (s.until === undefined || typeof s.until === 'number' && Number.isSafeInteger(s.until) && s.until > 0 && s.until <= 8.64e15)) p.status = { text: s.text, until: s.until as number | undefined };
  if (Array.isArray(v.showcase)) p.showcase = v.showcase.slice(0, 6).map(obj).filter((x) => typeof x.id === 'string' && /^[A-Za-z]{1,20}$/.test(x.id) && Number.isInteger(x.lv) && (x.lv as number) >= 1 && (x.lv as number) <= 4).map((x) => ({ kind: 'badge' as const, id: x.id as string, label: '', value: String(x.lv) }));
  const b = obj(v.birthday);
  if (typeof b.m === 'number' && typeof b.d === 'number') { try { p.birthday = setBirthday(p, b.m, b.d).birthday; } catch { /* 받은 날짜가 틀리면 표시하지 않는다. */ } }
  return p;
}
export const publicStatus = (raw: unknown, legacy: string, now = Date.now()) => raw === undefined ? legacy : statusNow(readProfileExtra(raw), now);
export async function savePublicProfile(c: MatrixClient, content: Record<string, unknown>) {
  // 공개 프로필에는 출생 연도를 보내지 않아 비공개 나이 확인과 섞이지 않는다.
  const rawLinks = content.links ?? [];
  if (!Array.isArray(rawLinks) || rawLinks.length > 5 || rawLinks.some((v) => typeof obj(v).url !== 'string' || (obj(v).url as string).length > 300 || typeof obj(v).label !== 'string' || (obj(v).label as string).length > 20)) throw new Error('링크는 이름 20자·주소 300자 이내로 5개까지예요.');
  const links = setLinks(emptyProfile(), rawLinks).links;
  if (links.some((l) => l.url.length > 300)) throw new Error('링크 주소가 너무 길어요.');
  const p = readProfileExtra(content), value = { links, status: p.status, birthday: p.birthday ? { m: p.birthday.m, d: p.birthday.d } : undefined, ...(p.showcase.length ? { showcase: p.showcase.map((x) => ({ id: x.id, lv: Number(x.value) })) } : {}) };
  // 꾸미기를 함께 주지 않은 저장(생일, 링크)은 꾸미기를 그대로 둔다
  const src = obj(content.look ?? obj(c.me?.extra).look), at = src.at;
  if (Object.keys(src).length) Object.assign(value, { look: { ...readLook(src), ...(typeof at === 'number' && Number.isSafeInteger(at) && { at }) } });
  if ((content.nosuggest ?? obj(c.me?.extra).nosuggest) === true) Object.assign(value, { nosuggest: true }); // 추천 친구에 나를 보이지 않기
  const all = content.suggestAll ?? obj(c.me?.extra).suggestAll; if (typeof all === 'boolean') Object.assign(value, { suggestAll: all }); // 가입한 모든 회원의 추천에 보이기(직접 고른 것만)
  const t16 = content.t16 ?? obj(c.me?.extra).t16; if (isT16(t16)) Object.assign(value, { t16 }); // 성격 유형 네 글자(직접 켠 사람만). ''를 주면 내린다
  await c.setProfileExtra(value);
  await c.setAccount(PUBLIC_PROFILE, value);
  await c.setStatus('');
}
export function monthBirthdays(people: readonly { id: string; birthday?: { m: number; d: number } }[], now = Date.now()) {
  const date = new Date(now + 9 * 3600000), month = date.getUTCMonth() + 1, today = new Set(birthdaysToday(people, now));
  return people.filter((p) => p.birthday?.m === month).map((p) => ({ ...p, today: today.has(p.id) })).sort((a, b) => a.birthday!.d - b.birthday!.d);
}
