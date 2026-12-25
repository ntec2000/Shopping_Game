/** 쿠키 안내와 고르기. 광고 추적 쿠키가 없어 고를 것은 바깥 영상 하나뿐이다. 두 단추는 크기와 색이 같다 */
import './legal-extra.css';
import { h, set, toast } from './dom.ts';
import { outsideChoice, setOutside } from './outside.ts';
const openCookies = () => void import('../talk/legal-view.ts').then((x) => x.openDoc('cookies')).catch(() => toast('글을 열지 못했어요. 다시 눌러 주세요.', 'err'));
const pick = (ok: boolean, done: () => void) => h('button', { type: 'button', class: 'btn btn--line', 'aria-pressed': outsideChoice() ? String((outsideChoice() === '1') === ok) : undefined, onclick: () => { setOutside(ok); toast('저장했어요.'); done(); } }, ok ? '바깥 영상도 허용' : '꼭 필요한 것만');
/** 쿠키 정책 창 맨 위의 고르기 */
export function cookieChoice(): HTMLElement { const box = h('div', { class: 'ck-two', role: 'group', 'aria-label': '쿠키 고르기' }), draw = () => set(box, pick(false, draw), pick(true, draw)); draw(); return box; }
/** 첫 화면 위 안내. 고르면 사라지고 다시 묻지 않는다. 글을 가리지 않게 화면 안에 둔다 */
export function cookieNote(): HTMLElement {
  const el: HTMLElement = h('section', { class: 'ck', 'aria-label': '쿠키 안내' }, h('p', {}, '로그인과 화면 설정에 꼭 필요한 것만 이 기기에 저장해요. 광고 추적 쿠키는 쓰지 않아요. 글 속 유튜브 영상을 바로 보여 드려도 될까요?'),
    h('div', { class: 'ck-two' }, pick(false, () => el.remove()), pick(true, () => el.remove())), h('button', { type: 'button', class: 'link', onclick: openCookies }, '쿠키 정책 보기'));
  return el;
}
