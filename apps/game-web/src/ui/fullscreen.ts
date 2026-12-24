/**
 * 휴대폰 브라우저에서 주소창 없이 꽉 찬 화면을 기본으로 한다.
 * 브라우저는 화면을 누른 순간에만 전체 화면을 허락하므로, 앱을 연 뒤 메뉴를 처음 누를 때 바뀐다.
 * 메뉴(앱 안 주소)나 빈 곳을 눌렀을 때만 한다: 사진 고르기, 마이크 허락, 새 창 열기는 누른 순간의 허락을 스스로 써야 한다.
 */
import { h, raw, toast } from './dom.ts';
import { installed } from './install.ts';
const KEY = 'kkb-full-off'; // 직접 끈 사람에게는 다시 하지 않는다
const can = () => !installed() && document.fullscreenEnabled && matchMedia('(pointer: coarse)').matches;
const off = (v?: boolean) => { try { if (v !== undefined) localStorage.setItem(KEY, v ? '1' : ''); return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const enter = () => document.documentElement.requestFullscreen({ navigationUI: 'hide' });
/** 전체 화면을 켜도 되는 누름인가 */
export const plainTap = (t: Element | null) => { const a = t?.closest('a, button, input, textarea, select, label, summary, video, audio, iframe, [contenteditable], [role=button]'); return !a || (a.tagName === 'A' && (a.getAttribute('href') ?? '').startsWith('#/')); };

/** 오른쪽 위 단추. 아이폰 사파리와 바탕화면 아이콘으로 연 앱에는 필요 없어 없다 */
export const fullBtn = () => can() ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': '전체 화면', onclick: () => {
  const on = !!document.fullscreenElement; off(on); mine = on; void (on ? document.exitFullscreen() : enter()).catch(() => toast('이 브라우저는 전체 화면을 열 수 없어요. 바탕화면에 아이콘을 만들어 열어 주세요.', 'err'));
} }, raw('⛶')) : null;

let mine = false, tapped = 0;
export function startFull() {
  if (!can()) return;
  addEventListener('pointerdown', () => { tapped = Date.now(); }, { capture: true, passive: true });
  addEventListener('click', (e) => { if (!off() && !document.fullscreenElement && plainTap(e.target as Element | null)) void enter().catch(() => {}); });
  // 전체 화면에서 휴대폰의 뒤로 가기를 누르면 브라우저가 전체 화면만 풀고 끝낸다. 두 번 누르지 않게 뒤로 가기까지 이어 준다
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) return; const by = mine; mine = false;
    if (by || Date.now() - tapped < 1500) return; // 단추로 껐거나, 방금 누른 사진 고르기나 허락 창 때문에 풀렸다
    setTimeout(() => { if (!document.hidden && document.hasFocus()) history.back(); }, 150);
  });
}
