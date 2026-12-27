/**
 * 전달·책갈피·입력 중 표시·키워드 알림·채널.
 */
import { kitError } from './errors.ts';
import { canForward } from './secure.ts';
import type { TEvent } from './event.ts';

/** 전달: 원문 내용만 새로 보낸다(답장·수정 관계는 떼고). 전달 금지·사라지는 메시지는 못 한다 */
export function forwardContent(e: TEvent): Record<string, unknown> {
  if (e.type !== 'm.room.message' && e.type !== 'm.sticker') throw kitError('noForward', '전달할 수 없는 메시지예요');
  if (!canForward(e)) throw kitError('noForward', '전달이 막힌 메시지예요');
  const c = { ...e.content };
  if ((c['m.relates_to'] as Record<string, unknown> | undefined)?.['m.in_reply_to']) { // 다른 앱이 답장에 넣는 원문 인용은 다른 방으로 보내지 않는다
    if (typeof c.body === 'string') c.body = c.body.replace(/^(> .*\n)+\n/, '');
    delete c.format; delete c.formatted_body;
  }
  delete c['m.relates_to']; delete c['m.new_content']; delete c['m.mentions'];
  return c;
}
export const MAX_FORWARD_ROOMS = 10;

/** 책갈피: 내 계정 데이터 com.kkakkabatalk.bookmarks (최신이 앞, 500개까지) */
export const BOOKMARKS = 'com.kkakkabatalk.bookmarks';
export interface Bookmark { roomId: string; eventId: string; preview: string; at: number }
export function toggleBookmark(list: readonly Bookmark[] | undefined, b: Bookmark): Bookmark[] {
  const cur = [...(list ?? [])];
  const i = cur.findIndex((x) => x.eventId === b.eventId);
  if (i >= 0) { cur.splice(i, 1); return cur; }
  return [{ ...b, preview: b.preview.slice(0, 80) }, ...cur].slice(0, 500);
}

/** 입력 중 표시 문구 */
export function typingText(ids: readonly string[], me: string, name: (id: string) => string): string {
  const who = ids.filter((i) => i !== me).map(name);
  if (!who.length) return '';
  if (who.length === 1) return `${who[0]}님이 입력 중…`;
  if (who.length === 2) return `${who[0]}님, ${who[1]}님이 입력 중…`;
  return `${who[0]}님 외 ${who.length - 1}명이 입력 중…`;
}

/** 키워드 알림: 이 말이 나오면 알림(강조). 푸시 규칙 content/{id} */
export function keywordRule(word: string) {
  const w = word.trim();
  if (w.length < 2 || w.length > 30 || /[*?[\]]/.test(w)) throw kitError('keyword', '키워드는 2~30자, 특수 기호(* ? [ ]) 없이요');
  return { id: `kkb.kw.${[...w].map((c) => c.codePointAt(0)!.toString(36)).join('-')}`, body: { pattern: w, actions: ['notify', { set_tweak: 'highlight' }, { set_tweak: 'sound', value: 'default' }] } };
}

/** 채널(텔레그램 채널, 카톡 채널): 운영자만 글을 쓰고 구독자는 읽고 공감만 */
export function channelRoom(name: string, me: string, alias?: string) {
  const n = name.trim().slice(0, 50);
  if (!n) throw kitError('required', '채널 이름을 넣어 주세요');
  if (alias !== undefined && !/^[a-z0-9._-]{3,40}$/.test(alias)) throw kitError('address', '채널 주소는 영문 소문자·숫자 3~40자예요');
  return { name: n, preset: alias ? 'public_chat' : 'private_chat', visibility: alias ? 'public' : 'private', ...(alias ? { room_alias_name: alias } : {}),
    creation_content: { 'com.kkakkabatalk.channel': true },
    initial_state: [{ type: 'm.room.history_visibility', state_key: '', content: { history_visibility: alias ? 'world_readable' : 'shared' } },
      { type: 'm.room.guest_access', state_key: '', content: { guest_access: 'forbidden' } }],
    power_level_content_override: { users: { [me]: 100 }, events_default: 50, invite: 50, kick: 50, ban: 50, redact: 50, state_default: 50, events: { 'm.reaction': 0 } } };
}
