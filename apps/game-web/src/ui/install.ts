/** 바탕화면에 아이콘 만들기. 앱 설치 파일 없이 주소를 앱처럼 연다 */
import { h, toast } from './dom.ts';
import { inApp } from './app-shell.ts';
import { openModal } from './modal.ts';

type Ask = Event & { prompt(): Promise<unknown> };
let ask: Ask | null = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e as Ask; });
export const installed = () => inApp() || matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** 다른 앱 안에서 열린 화면이면 구글 로그인과 아이콘 만들기가 되지 않는다 */
export const insideApp = (ua = navigator.userAgent) => !inApp() && /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|\bLine\/|Telegram|; ?wv\)/i.test(ua);
export const copyHere = () => navigator.clipboard.writeText(location.href).then(() => toast('주소를 복사했어요. 크롬이나 사파리 주소 칸에 붙여 넣어 주세요.'), () => toast('주소를 복사하지 못했어요. 주소 칸을 길게 눌러 복사해 주세요.', 'err'));

const LATER = 'kkb-setup';
/** 휴대폰 브라우저로 쓰는 사람에게 '앱처럼 쓰기'를 알린다. 닫으면 30일 동안 다시 묻지 않는다 */
export function offerSetup(open: () => void) {
  let hush = true; try { hush = Date.now() - Number(localStorage.getItem(LATER)) < 30 * 86_400_000; } catch { /* 저장소를 쓸 수 없으면 묻지 않는다 */ }
  if (hush || installed() || insideApp() || !/Android|iPhone|iPad/.test(navigator.userAgent) || document.querySelector('.setup')) return;
  const close = () => { bar.remove(); localStorage.setItem(LATER, String(Date.now())); };
  const bar = h('aside', { class: 'offline newver setup' }, h('span', {}, '까까바톡을 앱처럼 써 보세요.'), h('button', { type: 'button', onclick: () => { close(); open(); } }, '설정'), h('button', { class: 'setup__x', type: 'button', 'aria-label': '닫기', onclick: close }, '✕'));
  document.body.append(bar);
}

export async function openInstall() {
  if (installed()) { toast('이미 바탕화면 아이콘으로 열었어요.'); return; }
  if (ask) { const x = ask; ask = null; await x.prompt(); return; } // 한 번만 쓸 수 있다
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), phone = ios || /Android/.test(navigator.userAgent);
  const steps = insideApp() ? ['아래 단추로 주소를 복사해 주세요.', '크롬이나 사파리를 열고 주소 칸에 붙여 넣어 주세요.', '까까바톡이 열리면 더보기에서 이 단추를 다시 눌러 주세요.']
    : ios ? ['사파리 아래쪽의 공유 단추(네모에서 위로 나온 화살표)를 눌러 주세요.', '[홈 화면에 추가]를 눌러 주세요.', '오른쪽 위의 [추가]를 누르면 바탕화면에 아이콘이 생겨요.']
    : phone ? ['오른쪽 위의 점 세 개를 눌러 주세요.', '[홈 화면에 추가]나 [앱 설치]를 눌러 주세요.', '[설치]나 [추가]를 누르면 바탕화면에 아이콘이 생겨요.']
    : ['주소 칸 오른쪽의 설치 단추를 눌러 주세요. 보이지 않으면 오른쪽 위의 점 세 개를 눌러 주세요.', '엣지는 [앱], 크롬은 [전송, 저장, 공유]에서 설치를 골라 주세요.', '[설치]를 누르면 바탕화면에 아이콘이 생겨요.'];
  openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '바탕화면에 아이콘 만들기'), h('ol', { class: 'inv-steps' }, ...steps.map((x) => h('li', {}, x))), insideApp() ? h('button', { class: 'btn btn--block', type: 'button', onclick: () => void copyHere() }, '주소 복사') : null), { label: '바탕화면에 아이콘 만들기' });
}
