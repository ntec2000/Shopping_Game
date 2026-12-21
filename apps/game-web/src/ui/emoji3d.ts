/**
 * 이모지 한 글자를 3D 그림으로 보인다 (Microsoft Fluent Emoji 3D, MIT — public/3d/LICENSE.txt).
 * 그림 파일은 public/3d/<유니코드 번호>.webp. 그림이 없거나 못 불러오면 원래 이모지 글자를 그대로 보인다.
 */
import { h } from './dom.ts';

/** 파일 이름: 코드 포인트 16진수를 '-'로 잇고, 모양 선택자(FE0F)는 뺀다. 예: 🎲 → 1f3b2 */
export const emojiKey = (e: string) => [...e].filter((c) => c !== '\ufe0f').map((c) => c.codePointAt(0)!.toString(16)).join('-');

// 'is-now'가 붙은 첫 화면 그림은 바로 불러온다
export function emoji3d(e: string, size = 40, cls = ''): HTMLElement {
  const img = h('img', { class: `e3d ${cls}`.trim(), src: `./3d/${emojiKey(e)}.webp`, alt: '', width: size, height: size, loading: cls.includes('is-now') ? 'eager' : 'lazy', decoding: 'async', draggable: 'false' });
  img.addEventListener('error', () => img.replaceWith(h('span', { class: `e3d e3d--txt ${cls}`.trim(), 'aria-hidden': 'true' }, e)), { once: true });
  return img;
}
