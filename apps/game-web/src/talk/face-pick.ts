/** 내 프로필 사진 보기와 바꾸기. 올리기 전에 기기에서 줄여 위치 정보가 사라진다 */
import { acts, h, set, toast, withBusy } from '../ui/dom.ts';
import { shrink } from '../ui/image.ts';
import type { MatrixClient } from './matrix.ts';
import { avatar, jpegBlob, message } from './session.ts';

export function facePicker(c: MatrixClient): HTMLElement[] {
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
  const face = h('div', { class: 'talk-face' }, avatar(c.me.name, c.me.avatar, c.session.userId));
  const pick = h('button', { class: 'btn btn--ghost', type: 'button' }, '사진 바꾸기'), cam = h('button', { class: 'btn btn--ghost', type: 'button' }, '사진 찍기');
  pick.addEventListener('click', () => { file.removeAttribute('capture'); file.click(); });
  cam.addEventListener('click', () => { file.setAttribute('capture', 'user'); file.click(); }); // 폰에서는 앞 카메라가 바로 열린다
  file.addEventListener('change', () => {
    const f = file.files?.[0]; file.value = ''; if (!f) return;
    void withBusy(pick, async () => {
      let url: string; try { url = await shrink(f); } catch { toast('JPG·PNG·WEBP 사진만 15MB까지 쓸 수 있어요.', 'err'); return; }
      try { await (await import('./profile-home.ts')).changePhoto(c, jpegBlob(url)); set(face, avatar(c.me.name, c.me.avatar, c.session.userId)); toast('프로필 사진을 바꿨어요'); } catch (e) { toast(message(e), 'err'); }
    });
  });
  const art = h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => void import('./profile-home.ts').then((x) => x.pickCharacter(async (b) => { await x.changePhoto(c, b); set(face, avatar(c.me.name, c.me.avatar, c.session.userId)); toast('프로필 사진을 바꿨어요'); })).catch((e) => toast(message(e), 'err')) }, '캐릭터 고르기');
  return [face, acts(cam, pick, art), file];
}
