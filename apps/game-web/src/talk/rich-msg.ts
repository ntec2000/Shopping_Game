/** 대화방의 꾸민 글. 허락한 값만 읽어 요소로 만든다 */
import { h } from '../ui/dom.ts';
import { readRich, renderRich, RICH, type Para } from '../ui/rich.ts';
import { guardLink } from './guard/link-ui.ts';
import type { MatrixClient, Msg } from './matrix.ts';
import { dataUrl } from './session.ts';

export const richOf = (m: Msg): Para[] => m.deleted || m.image || m.file || m.poll || !m.content?.[RICH] ? [] : readRich(m.content[RICH]).filter((p) => p.kind !== 'photo' || p.photo!.startsWith('mxc:'));
export function richBody(c: MatrixClient, m: Msg): HTMLElement | null {
  const ps = richOf(m); if (!ps.length) return null;
  return h('p', { class: 'is-rich' }, richView(c, ps));
}
export const richView = (c: MatrixClient, v: unknown) => renderRich(readRich(v), guardLink, (u) => { const img = h('img', { alt: '사진' }); void c.image(u).then(dataUrl).then((s) => { img.src = s; }, () => { img.alt = '사진을 불러오지 못했어요'; }); return img; });
