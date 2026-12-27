/**
 * 게시글·스토리 글·댓글 고치기. Matrix m.replace로 새 내용을 보내고, 앱은 쓴 사람 본인의 고침만 반영한다(matrix.ts).
 * - 내 글만 고친다. 관리자도 남의 글은 지우기만 한다.
 * - 누가 답한 투표 글은 고치지 않는다(질문·항목이 바뀌면 답이 틀어진다).
 * - 처음 내용은 서버에 그대로 남아, 신고된 글은 운영진이 처음 내용을 볼 수 있다.
 */
import { h, toast, tr } from '../ui/dom.ts';
import { txnId } from '../talk/session.ts';
import type { MatrixClient, Room } from '../talk/matrix.ts';
import { bodyOf, relOf, type TEvent } from '../talk/kit/event.ts';
import { KitError } from '../talk/kit/errors.ts';
import { POST } from '../talk/kit/community.ts';
import { ARTICLE } from '../talk/app/blog.ts';
import { STORY } from '../talk/kit/feed.ts';
import { maskRich } from '../talk/app/safety.ts';
import { photoUrls, plainRich, readRich, RICH, styled, type Para } from '../ui/rich.ts';
import { richEditor } from '../ui/rich-editor.ts';
import { serverImg } from './inline-photo.ts';
import { pollCount, POLL } from './post-count.ts';
import { record, str, strings, writer, field, safeText } from './club.ts';

/** 고친 글에 붙는 표시(고친 시각) */
export const EDITED = 'kkb.edited';
export const editedMark = (e: TEvent) => typeof e.content[EDITED] === 'number' ? h('small', { class: 'pc-edited' }, tr('수정됨')) : null;

/** 고칠 수 없으면 까닭, 고칠 수 있으면 '' */
export function cannotEdit(e: TEvent, evs: readonly TEvent[], me: string): string {
  if (e.sender !== me) return '내가 쓴 글만 고칠 수 있어요.';
  if (e.redacted) return '지운 글이에요.';
  const n = strings(record(e.content[POLL]).options, 6).length;
  if (n > 1 && pollCount(evs, e.event_id, n, me).count.some((x) => x > 0)) return '누가 답한 투표는 고칠 수 없어요. 지우고 새로 올려 주세요.';
  return '';
}

/** 새 내용 만들기: 제목과 글, 꾸밈만 바꾸고 나머지(태그·종류)는 그대로. 글 사이에서 뺀 사진은 사진 목록에서도 뺀다 */
export function editedContent(e: TEvent, title: string, body: string, rich: readonly Para[] = []): Record<string, unknown> {
  const { [EDITED]: _, 'm.relates_to': __, [RICH]: ___, format: ____, formatted_body: _____, ...rest } = e.content;
  const out: Record<string, unknown> = { ...rest, body, ...(styled(rich) ? { [RICH]: rich } : e.content[RICH] ? { [RICH]: null } : {}) }; // null이어야 앱이 옛 꾸밈을 덮어쓴다
  if (e.content[POST] !== undefined) out[POST] = { ...record(e.content[POST]), title };
  if (e.content[ARTICLE] !== undefined) out[ARTICLE] = { ...record(e.content[ARTICLE]), title };
  const keep = new Set(photoUrls(rich)), gone = new Set(photoUrls(readRich(e.content[RICH])).filter((u) => !keep.has(u))), story = record(e.content[STORY]), art = record(out[ARTICLE]);
  if (gone.size && Array.isArray(story.photos)) out[STORY] = { ...story, photos: story.photos.filter((x) => !gone.has(str(record(x).url, 300))) };
  if (gone.size && Array.isArray(art.photos)) out[ARTICLE] = { ...art, photos: art.photos.filter((x) => !gone.has(String(x))) };
  return out;
}

export function editPost(c: MatrixClient, r: Room, e: TEvent, evs: readonly TEvent[], done: () => void = () => {}) {
  const why = cannotEdit(e, evs, c.session.userId);
  if (why) { toast(tr(why), 'err'); return; }
  const oldTitle = str(record(e.content[POST]).title, 100) || str(record(e.content[ARTICLE]).title, 100), hasTitle = e.content[POST] !== undefined || e.content[ARTICLE] !== undefined;
  const title = field('제목', 100), had = readRich(e.content[RICH]), text = oldTitle && bodyOf(e).startsWith(oldTitle) ? bodyOf(e).slice(oldTitle.length).trim() : bodyOf(e);
  const body = richEditor({ label: '내용', start: had.length ? had : plainRich(text), light: relOf(e).rel_type === 'm.thread', media: { show: (u) => serverImg(c, u) } });
  title.value = oldTitle;
  writer('글 고치기', [...(oldTitle ? [title] : []), body.el, h('p', { class: 'muted' }, tr("댓글과 좋아요는 그대로 남고, 글 옆에 '수정됨'이 보여요."))], body.bar, async () => {
    const t = hasTitle && title.value.trim() ? safeText(r, c.session.userId, title.value.trim()) : '', rich = maskRich(body.read()), b = safeText(r, c.session.userId, body.text()) || (photoUrls(rich).length ? tr('사진') : '');
    if (!b) throw new KitError('invalid', '내용을 적어 주세요.');
    const full = t && e.content[ARTICLE] !== undefined && bodyOf(e).startsWith(oldTitle) && oldTitle ? `${t}\n\n${b}` : b; // 스토리는 제목을 글 앞에 함께 담는다
    const next = editedContent(e, t, full, rich);
    await c.event(r.id, 'm.room.message', { ...next, body: `* ${full}`, 'm.new_content': next, 'm.relates_to': { rel_type: 'm.replace', event_id: e.event_id } }, txnId());
    toast(tr('고쳤어요.')); done();
  }, '고치기');
}
