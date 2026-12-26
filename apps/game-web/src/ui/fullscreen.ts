/**
 * 휴대폰 브라우저의 전체 화면은 사용자가 ⛶ 단추를 누를 때만 켠다.
 * 저절로 켜지 않는다: 켜질 때마다 브라우저가 '전체 화면을 종료하려면…' 안내를 띄우고, 이 안내는 웹에서 끌 수 없다.
 */
import { h, raw, toast } from './dom.ts';
import { installed } from './install.ts';
const can = () => !installed() && document.fullscreenEnabled && matchMedia('(pointer: coarse)').matches;
const enter = () => document.documentElement.requestFullscreen({ navigationUI: 'hide' });

/** 오른쪽 위 단추. 아이폰 사파리와 바탕화면 아이콘으로 연 앱에는 필요 없어 없다 */
export const fullBtn = () => can() ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': '전체 화면', onclick: () => {
  const on = !!document.fullscreenElement; mine = on; void (on ? document.exitFullscreen() : enter()).catch(() => toast('이 브라우저는 전체 화면을 열 수 없어요. 바탕화면에 아이콘을 만들어 열어 주세요.', 'err'));
} }, raw('⛶')) : null;

let mine = false, tapped = 0;
/** ⛶ 단추로 켠 전체 화면에서 뒤로 가기를 다룬다 */
export function startFull() {
  if (!can()) return;
  addEventListener('pointerdown', () => { tapped = Date.now(); }, { capture: true, passive: true });
  // 전체 화면에서 휴대폰의 뒤로 가기를 누르면 브라우저가 전체 화면만 풀고 끝낸다. 두 번 누르지 않게 뒤로 가기까지 이어 준다
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) return; const by = mine; mine = false;
    if (by || Date.now() - tapped < 1500) return; // 단추로 껐거나, 방금 누른 사진 고르기나 허락 창 때문에 풀렸다
    setTimeout(() => { if (!document.hidden && document.hasFocus()) history.back(); }, 150);
  });
}
