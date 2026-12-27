/** 앱의 모든 파일 칸을 같은 '사진 추가' 칸으로: 브라우저 기본 영어 문구 대신 우리 말과 미리 보기. 숨긴 칸(단추로 여는 것)은 그대로 둔다 */
import { h, tr } from './dom.ts';

function dress(input: HTMLInputElement) {
  input.dataset.kit = '1';
  if (input.hidden || input.closest('[hidden]') || input.closest('.k-file')) return;
  const photo = /image/.test(input.accept), word = tr(photo ? '사진 추가' : '파일 추가');
  const text = h('b', {}, word), hint = h('small', {}, input.multiple ? tr('여러 개를 한 번에 고를 수 있어요') : tr('눌러서 고르기')), thumbs = h('span', { class: 'k-file__thumbs', 'aria-hidden': 'true' });
  const box = h(input.closest('label') ? 'span' : 'label', { class: 'k-file' }, h('span', { class: 'k-file__ic', 'aria-hidden': 'true' }, '+'), h('span', { class: 'k-file__t' }, text, hint), thumbs);
  // 이미 이름표 안이면 이름표를 겹치지 않게 span으로 만들고 누르면 칸을 연다
  input.replaceWith(box); box.prepend(input); if (box.tagName === 'SPAN') box.addEventListener('click', (e) => { if (e.target !== input) { e.preventDefault(); input.click(); } });
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])];
    text.textContent = files.length ? tr(photo ? '사진 {0}장을 골랐어요' : '파일 {0}개를 골랐어요').replace('{0}', String(files.length)) : word;
    thumbs.replaceChildren();
    for (const f of files.slice(0, 4)) if (f.type.startsWith('image/') && f.size < 15e6) { // 미리 보기는 data:만 (CSP)
      const img = h('img', { alt: '' }), r = new FileReader(); r.onload = () => { img.src = String(r.result); }; r.readAsDataURL(f); thumbs.append(img);
    }
  });
}
export function fileKit(root: ParentNode = document) {
  const run = (n: ParentNode) => n.querySelectorAll<HTMLInputElement>('input[type=file]:not([data-kit])').forEach(dress);
  run(root); new MutationObserver(() => run(root)).observe(root, { childList: true, subtree: true });
}
