/** 앱 정보: 지금 쓰는 판, 만든 곳, 개발 담당, 개발 기록. 서버 구성과 판 번호는 적지 않는다 */
import './about.css';
import { CO } from '../company.ts';
import { h, locale, raw } from '../ui/dom.ts';
import { bfacts } from '../ui/board-row.ts';
import { menuRow } from '../talk/menu-ui.ts';
import type { Page } from '../ui/shell.ts';

export const build0 = () => /main-([\w-]+)\.js/.exec([...document.scripts].map((s) => s.src).join(' '))?.[1] ?? 'dev';
/** 저장소 기록에 있는 날짜 그대로. 운영에 올린 날이 아니라 만든 날이다 */
const HISTORY: [string, string][] = [
  ['2026-12-10', '개발을 시작했어요. 경매, 포인트, 게임 화면을 만들었어요.'],
  ['2026-12-18', '까까바톡 대화를 만들었어요. 파일을 기기끼리 바로 보내고, 투표와 예약 메시지를 넣었어요.'],
  ['2026-12-19', '친구 관리, QR, 대화방 고정과 폴더를 넣었어요.'],
  ['2026-12-20', '명함, 가계부, 통역 대화, 쉬운 화면을 넣었어요.'],
  ['2026-12-21', '가게 배송 표시와 주문 관리를 넣었어요.'],
  ['2026-12-23', '테마 30개와 배경 음악, 무료 게임을 더했어요.'],
  ['2026-12-24', '아바타 만들기, 세계 시계, 영상 광고 포인트를 넣었어요.'],
  ['2026-12-25', '플러스 메뉴, 오픈 투표, 축하 카드, 사진 편집기를 넣었어요.'],
  ['2026-12-26', '활동 계급 기준과 통계 화면을 새로 고쳤어요.'],
];
export function aboutPage(): Page {
  const day = (d: string) => new Intl.DateTimeFormat(locale(), { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`)), sheet = (t: string, ...x: HTMLElement[]) => h('section', { class: 'sheet abt' }, h('h2', {}, t), ...x);
  return { title: '앱 정보', el: h('div', { class: 'gd-page' },
    sheet('앱 정보', bfacts([['이름', '까까바톡'], ['지금 쓰는 판', raw(build0())], ['종류', '웹 앱 (휴대폰과 PC에 설치할 수 있어요)'], ['만든 곳', raw(CO.name)], ['문의', raw(CO.email)]])),
    sheet('개발자 정보', h('div', { class: 'abt-who' }, h('span', { class: 'abt-mark', 'aria-hidden': 'true' }, 'PC'), h('div', {}, h('small', {}, '총괄 개발 담당'), h('b', { translate: 'no' }, raw('Peter S. Choi')), h('small', {}, raw('(주)패스파인더랩스 CTO'))))),
    sheet('개발 정보', bfacts([['화면', 'TypeScript로 직접 만든 웹 화면'], ['대화', '공개 규격 Matrix'], ['비밀 대화', '참여한 사람의 기기에서만 열리는 암호화'], ['통화와 파일', '기기끼리 바로 잇는 WebRTC'], ['글꼴', 'Pretendard']]),
      menuRow('그림·음악 출처', () => import('../talk/song-pick.ts').then((x) => x.openCredits()))),
    sheet('히스토리', h('ol', { class: 'abt-log' }, ...[...HISTORY].reverse().map(([d, t]) => h('li', {}, h('time', { datetime: d }, raw(day(d))), h('p', {}, t)))))) };
}
