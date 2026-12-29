/** 내 스토리 앨범: 전체·사진·영상·글을 나눠 세 칸으로 보여 주고, 나머지는 모아 보기로. 마이 맨 위와 마이 스토리에서 쓴다 */
import { h, raw, set, toast } from '../ui/dom.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { bodyOf } from '../talk/kit/event.ts';
import { avatar, message } from '../talk/session.ts';
import { href } from './club.ts';
import { compose, publicOf, secretOf } from './story.ts';
import { galleryPosts, kindTabs, ofKind, openGallery, type Kind } from './story-gallery.ts';
import { gridCells, storyGrid } from './story-grid.ts';

const roomOf = (c: MatrixClient) => publicOf(c, c.session.userId);
let kind: Kind = 'all'; // 다른 화면에 다녀와도 보던 탭 그대로

/** face면 위에 내 얼굴과 프로필 설정을 붙인다. max는 보여 줄 칸 수 */
export function storyAlbum(c: MatrixClient, o: { face?: boolean; max?: number } = {}): HTMLElement {
  const user = c.session.userId, r = roomOf(c), home = () => import('../talk/profile-home.ts'), fail = (e: unknown) => toast(message(e), 'err');
  const face = o.face ? h('div', { class: 'gl-album__me' }, h('button', { type: 'button', class: 'ly-me', 'aria-label': '내 프로필 보기', onclick: () => void home().then((p) => p.openHome(c, user, c.me.name, c.me.avatar)).catch(fail) }, avatar(c.me.name, c.me.avatar, user), h('span', {}, h('b', {}, raw(c.me.name)))), h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: () => void home().then((p) => p.editHome(c)).catch(fail) }, '프로필 설정')) : null;
  const head = h('div', { class: 'gl-album__h' }, h('h2', {}, '내 스토리'), r ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => openGallery(c, r, { user, name: c.me.name, kind, write: () => compose(c, r, secretOf(c)) }) }, '모두 보기') : null), out = (...kids: Node[]) => h('section', { class: 'gl-album', 'aria-label': '내 스토리' }, face, head, ...kids);
  const write = h('button', { type: 'button', class: 'btn btn--line btn--block', onclick: () => { if (r) compose(c, r, secretOf(c)); else void import('./story.ts').then((x) => x.startStory(c)).catch(fail); } }, '새 글 올리기'), empty = (t: string) => h('p', { class: 'bd-empty' }, t);
  if (!r) return out(empty('아직 올린 글이 없어요.'), write);
  const box = h('div', {}), draw = () => {
    const l = ofKind(galleryPosts(c, r, user), kind).filter((p) => gridCells([p], true).length).slice(0, o.max ?? 6);
    set(box, l.length ? storyGrid(c, l, (id) => { location.hash = href('story', r.id, id); }, true) : empty(kind === 'photo' || kind === 'video' ? '아직 올린 사진이나 영상이 없어요.' : '아직 올린 글이 없어요.'), l.length ? null : write);
  };
  draw(); return out(kindTabs(() => kind, (k) => { kind = k; draw(); }), box);
}

/** 화면을 다시 그릴 때마다 사진을 새로 받지 않게, 글과 얼굴이 그대로면 앞의 것을 다시 붙인다 */
export function keepAlbum(o: { face?: boolean; max?: number }): (c: MatrixClient) => HTMLElement {
  let sig = '', el: HTMLElement | null = null;
  return (c) => { const r = roomOf(c), now = JSON.stringify([r?.id, c.me.name, c.me.avatar, r && galleryPosts(c, r, c.session.userId).map((p) => [p.id, p.pinned, p.photos, bodyOf(p.e)])]); if (!el || now !== sig) { sig = now; el = storyAlbum(c, o); } return el; };
}
