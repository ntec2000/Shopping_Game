/** 내 프로필 사진 보기와 바꾸기. 올리기 전에 기기에서 줄여 위치 정보가 사라진다 */
import { h, set, toast, withBusy } from '../ui/dom.ts';
import { shrink } from '../ui/image.ts';
import type { MatrixClient } from './matrix.ts';
import { avatar, jpegBlob, message } from './session.ts';

export function facePicker(c: MatrixClient): HTMLElement[] {
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
  const face = h('div', { class: 'talk-face' }, avatar(c.me.name, c.me.avatar, c.session.userId));
  const pick = h('button', { class: 'btn btn--ghost', type: 'button' }, '사진 바꾸기');
  pick.addEventListener('click', () => file.click());
  file.addEventListener('change', () => {
    const f = file.files?.[0]; file.value = ''; if (!f) return;
    void withBusy(pick, async () => {
      let url: string; try { url = await shrink(f); } catch { toast('JPG·PNG·WEBP 사진만 15MB까지 쓸 수 있어요.', 'err'); return; }
      try { await c.setAvatar(jpegBlob(url)); set(face, avatar(c.me.name, c.me.avatar, c.session.userId)); toast('프로필 사진을 바꿨어요'); } catch (e) { toast(message(e), 'err'); }
    });
  });
  return [face, pick, file];
}
