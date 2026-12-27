/** 톡에서 꾸민 글 쓰기: 글쓰기 도구는 스토리·게시판과 같은 것을 쓴다 */
import { tr } from '../ui/dom.ts';
import { writer } from '../pages/club.ts';
import { inlinePhotos, serverImg } from '../pages/inline-photo.ts';
import { photoUrls, plainRich, readRich, RICH, styled, type Para } from '../ui/rich.ts';
import { richEditor } from '../ui/rich-editor.ts';
import { KitError } from './kit/errors.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';
import { txnId } from './session.ts';

/** 한 메시지에 담을 수 있는 크기(서버 한도 64KB보다 작게) */
const MAX = 45_000;
/** 꾸민 글을 쓰고 {body, 꾸밈}으로 넘긴다. 비밀 대화방에서는 글 사이 사진을 뺀다(사진이 잠기지 않은 채 올라간다) */
export function richSheet(c: MatrixClient, r: Room, title: string, start: readonly Para[], ok: string, send: (body: string, extra: Record<string, unknown>) => Promise<unknown>, top: HTMLElement[] = []) {
  const pics = r.encrypted ? null : inlinePhotos(c, () => ed), ed = richEditor({ label: '여기에 글을 써 주세요', start, media: pics ? { ...pics.media, show: (u) => serverImg(c, u) } : {} });
  writer(title, [...top, ed.el, ...(pics ? [pics.input] : [])], ed.bar, async () => {
    const first = ed.read(), text = ed.text(); if (!text && !photoUrls(first).length) throw new KitError('required', '글이나 사진을 넣어 주세요.');
    const rich = pics ? (await pics.send(r, first)).rich : first, extra = styled(rich) ? { [RICH]: rich } : {}; if (new TextEncoder().encode(JSON.stringify([text, extra])).length > MAX) throw new KitError('invalid', '글이 너무 길어요. 나누어 보내 주세요.');
    await send(text || tr('사진'), extra);
  }, ok);
  ed.area.focus();
}
export const writeRich = (c: MatrixClient, r: Room, start: string, done: () => void) => richSheet(c, r, '글 꾸며 보내기', start.trim() ? plainRich(start) : [], '보내기', async (body, extra) => { await c.send(r.id, body, txnId(), undefined, undefined, undefined, extra); done(); });
export const editRich = (c: MatrixClient, r: Room, m: Msg, text = '') => richSheet(c, r, '메시지 수정', text ? plainRich(text) : readRich(m.content?.[RICH]), '고치기', (body, extra) => c.edit(r.id, m, body, txnId(), { [RICH]: null, ...extra }));
