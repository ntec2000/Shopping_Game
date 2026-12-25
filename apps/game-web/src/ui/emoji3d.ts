/**
 * 이모지 한 글자를 3D 그림으로 보인다 (Microsoft Fluent Emoji 3D, MIT — public/3d/LICENSE.txt).
 * 그림 파일은 public/3d/<유니코드 번호>.webp. 그림이 없거나 못 불러오면 원래 이모지 글자를 그대로 보인다.
 */
import { h } from './dom.ts';

/** 파일 이름: 코드 포인트 16진수를 '-'로 잇고, 모양 선택자(FE0F)는 뺀다. 예: 🎲 → 1f3b2 */
export const emojiKey = (e: string) => [...e].filter((c) => c !== '\ufe0f').map((c) => c.codePointAt(0)!.toString(16)).join('-');

/** public/3d에 있는 그림 (시험이 폴더와 같은지 본다). 없는 그림은 요청하지 않고 글자로 보인다 */
export const HAVE = new Set('1f0a1 1f0cf 1f236 1f300 1f30d 1f30f 1f310 1f315 1f331 1f337 1f338 1f339 1f33b 1f33c 1f33e 1f340 1f343 1f35c 1f370 1f372 1f37c 1f381 1f382 1f384 1f388 1f389 1f392 1f393 1f39e 1f39f 1f3a1 1f3a3 1f3a4 1f3a8 1f3aa 1f3ab 1f3ac 1f3ad 1f3ae 1f3af 1f3b0 1f3b2 1f3b3 1f3b4 1f3c3 1f3c5 1f3c6 1f3ce 1f3d3 1f3d4 1f3d9 1f3db 1f3df 1f3e0 1f3ea 1f3eb 1f3ee 1f3f7 1f3fa 1f409 1f40d 1f426 1f43e 1f45b 1f48c 1f48d 1f48e 1f490 1f49d 1f49e 1f4a1 1f4a3 1f4a5 1f4aa 1f4ac 1f4ae 1f4b0 1f4b1 1f4b5 1f4b8 1f4b9 1f4bb 1f4c5 1f4c8 1f4ca 1f4cb 1f4cd 1f4cf 1f4d5 1f4d7 1f4d8 1f4da 1f4dc 1f4e3 1f4e6 1f4f0 1f4f8 1f4fa 1f50d 1f514 1f51f 1f522 1f524 1f528 1f52c 1f52e 1f534 1f535 1f53b 1f54a 1f56f 1f579 1f58b 1f58c 1f5a5 1f5bc 1f5e3 1f5fa 1f642 1f64b 1f680 1f6a2 1f6a9 1f6cd 1f6d2 1f7e4 1f91d 1f935 1f942 1f95c 1f99d 1f9d1-200d-1f373 1f9d1-200d-1f393 1f9d1-200d-1f3eb 1f9d1-200d-1f680 1f9e0 1f9e9 1f9ed 1f9ee 1f9f1 1f9f8 1f9fe 1fa90 1fa99 1faaa 1fac0 2195 23f0 23f1 23f3 2600 2603 262f 264c 265f 2660 2663 2696 2697 26a1 26aa 26ab 26bd 26f3 2708 270c 270d 270f 2716 2728 2753 2764 2795 2797 2b50 2b55'.split(' '));

// 'is-now'가 붙은 첫 화면 그림은 바로 불러온다
export function emoji3d(e: string, size = 40, cls = ''): HTMLElement {
  if (!HAVE.has(emojiKey(e))) return h('span', { class: `e3d e3d--txt ${cls}`.trim(), 'aria-hidden': 'true' }, e);
  const img = h('img', { class: `e3d ${cls}`.trim(), src: `./3d/${emojiKey(e)}.webp`, alt: '', width: size, height: size, loading: cls.includes('is-now') ? 'eager' : 'lazy', decoding: 'async', draggable: 'false' });
  img.addEventListener('error', () => img.replaceWith(h('span', { class: `e3d e3d--txt ${cls}`.trim(), 'aria-hidden': 'true' }, e)), { once: true });
  return img;
}
