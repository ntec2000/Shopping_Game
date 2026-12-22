/** 그림 스타일 아바타: DiceBear(코드 MIT)의 CC0 스타일만 기기 안에서 그린다. 아이디나 이름을 밖으로 보내지 않는다 */
import { createAvatar } from '@dicebear/core';
import * as notionists from '@dicebear/notionists';
import * as lorelei from '@dicebear/lorelei';
import * as openPeeps from '@dicebear/open-peeps';
import * as pixelArt from '@dicebear/pixel-art';
import * as thumbs from '@dicebear/thumbs';
import { saveFile } from '../ui/app-shell.ts';
import { h, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { jpegBlob, message } from './session.ts';

const STYLES = [['노션 그림', notionists, 'Notionists, Zoish'], ['로렐라이', lorelei, 'Lorelei, Lisa Wischofsky'], ['오픈 피프스', openPeeps, 'Open Peeps, Pablo Stanley'], ['픽셀', pixelArt, 'Pixel Art, DiceBear'], ['엄지', thumbs, 'Thumbs, DiceBear']] as const;
const BG = ['d8f34e', 'cfe3f5', 'f7d9cc', 'e6dcf5', 'fff1b8', 'ffffff'];
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36);
const svgOf = (i: number, s: string, bg: string) => createAvatar(STYLES[i]![1] as typeof notionists, { seed: s, backgroundColor: [bg] }).toString();

export function openStyleAvatar(done: (jpeg: Blob) => Promise<void>) {
  let st = 0, s = seed(), bg = BG[0]!;
  const pic = h('img', { class: 'k-style__pic', alt: '고른 아바타', width: 220, height: 220 }), credit = h('small', { class: 'muted' });
  const chips = h('div', { class: 'k-chips', role: 'radiogroup', 'aria-label': '그림 스타일' }), colors = h('div', { class: 'k-chips', role: 'radiogroup', 'aria-label': '바탕 색' });
  const draw = () => {
    pic.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgOf(st, s, bg))}`;
    set(credit, `${STYLES[st]![2]} · CC0 1.0 (DiceBear)`);
    set(chips, ...STYLES.map(([name], i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(i === st), onclick: () => { st = i; draw(); } }, name)));
    set(colors, ...BG.map((c, i) => h('button', { type: 'button', role: 'radio', 'aria-label': `바탕 색 ${i + 1}`, 'aria-checked': String(c === bg), style: `background:#${c};width:40px;padding:0`, onclick: () => { bg = c; draw(); } })));
  };
  const jpeg = async () => { // CSP(img-src 'self' data:)에 맞춰 data URL을 캔버스에 옮긴다
    await pic.decode(); const cv = h('canvas', { width: 512, height: 512 }); cv.getContext('2d')!.drawImage(pic, 0, 0, 512, 512); return jpegBlob(cv.toDataURL('image/jpeg', .92));
  };
  const btn = (label: string, cls: string, run: () => Promise<unknown> | void) => h('button', { class: `btn ${cls}`, type: 'button', onclick: () => void Promise.resolve(run()).catch((e) => toast(message(e), 'err')) }, label);
  const m = openModal(h('div', { class: 'sheet talk-ask k-avatar' }, h('h2', {}, '그림 스타일 아바타'), pic, credit, chips, btn('다른 얼굴로', 'btn--ghost', () => { s = seed(); draw(); }), h('div', { class: 'k-field' }, h('b', {}, '바탕 색'), colors),
    h('div', { class: 'club-row' }, btn('기기에 저장', 'btn--ghost', async () => saveFile('avatar.jpg', await jpeg())), btn('프로필 사진으로', 'btn--primary', async () => { await done(await jpeg()); m.close(); toast('프로필 사진을 바꿨어요.'); }))), { label: '그림 스타일 아바타' });
  draw();
}
