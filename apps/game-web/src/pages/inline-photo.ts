/** 글 사이에 사진 넣기(블로그식). 고른 자리에 바로 보이고, 올릴 때 서버에 보낸다 */
import { h, toast, tr } from '../ui/dom.ts';
import { dataUrl } from '../talk/session.ts';
import type { MatrixClient, Room } from '../talk/matrix.ts';
import { KitError } from '../talk/kit/errors.ts';
import { photoInput, uploadPhotos } from './club.ts';
import { pickMine } from './post-card.ts';
import { photoUrls, swapPhotos, type Para } from '../ui/rich.ts';

export const MAX_PHOTOS = 10;
export const serverImg = (c: MatrixClient, url: string) => { const img = h('img', { alt: '첨부 사진' }); void c.image(url).then(dataUrl).then((s) => { img.src = s; }, () => { img.alt = tr('사진을 불러오지 못했어요'); }); return img; };

/** getEd는 쓰는 칸(단추보다 늦게 만들어진다). input은 화면에 붙여 두어야 휴대폰에서 고르기가 열린다 */
export function inlinePhotos(c: MatrixClient, getEd: () => { read: () => Para[]; putPhoto: (key: string, img: HTMLElement) => void }) {
  const input = photoInput(), files = new Map<string, File>(); let n = 0; input.hidden = true;
  const room = () => MAX_PHOTOS - photoUrls(getEd().read()).length;
  input.addEventListener('change', () => {
    const got = [...input.files ?? []], left = room(); input.value = '';
    if (got.length > left) toast(tr('사진은 10장까지예요.'), 'err');
    for (const f of got.slice(0, Math.max(0, left))) { const key = `local:${++n}`, img = h('img', { alt: '첨부 사진' }); files.set(key, f); void dataUrl(f).then((s) => { img.src = s; }, () => {}); getEd().putPhoto(key, img); }
  });
  return {
    input,
    media: { photo: () => input.click(), draw: (key: string, img: HTMLElement) => { const f = files.get(key); if (f) void import('../ui/photo-edit.ts').then((x) => x.openEdit(f)).then(async (out) => { if (out) { files.set(key, out); (img as HTMLImageElement).src = await dataUrl(out); } }).catch(() => toast('이 사진은 쓸 수 없어요.', 'err')); }, mine: () => pickMine(c, c.session.userId, (urls) => { for (const u of urls.slice(0, Math.max(0, room()))) getEd().putPhoto(u, serverImg(c, u)); }) },
    /** 글에 남아 있는 사진만 올리고, 주소를 바꾼 글을 돌려준다 */
    async send(r: Room, ps: readonly Para[]) {
      const keys = photoUrls(ps).filter((k) => files.has(k)); if (photoUrls(ps).length > MAX_PHOTOS) throw new KitError('limit', '사진은 10장까지예요.');
      const urls = keys.length ? await uploadPhotos(c, r, { files: keys.map((k) => files.get(k)!) }) : [];
      const out = swapPhotos(ps, new Map(keys.map((k, i) => [k, urls[i]!]))); return { rich: out, urls: photoUrls(out) };
    },
  };
}
