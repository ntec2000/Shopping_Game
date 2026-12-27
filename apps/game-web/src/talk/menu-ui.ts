/** 톡 화면에서 함께 쓰는 아이콘과 메뉴 줄. 아이콘을 여기 두어 첫 화면 묶음이 커지지 않게 한다 */
import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { actBtn } from './session.ts';

export { icSearch } from '../ui/icons.ts';
export const icNewChat = icon('M4 5h16v11H10l-5 4v-4H4z', 'M12 8v5', 'M9.5 10.5h5');
export const icCall = icon('M6 4h3l1.5 4.5L8.5 10a11 11 0 0 0 5.5 5.5l1.5-2L20 15v3a2 2 0 0 1-2 2A14 14 0 0 1 4 6a2 2 0 0 1 2-2z');
export const icMore = icon('M5 12h0', 'M12 12h0', 'M19 12h0');
export const icSend = icon('M12 20V5', 'M5.5 11.5L12 5l6.5 6.5');
export const icPlus = icon('M12 5v14', 'M5 12h14');
export const icSmile = icon('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M8.5 14.5c1.8 2.2 5.2 2.2 7 0', 'M9 9.5h0', 'M15 9.5h0');
export const icHash = icon('M9.5 4L7.500 20', 'M16.5 4l-2 16', 'M4.5 9h16', 'M3.5 15h16');
export const icUserPlus = icon('M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M3 20c0-3.5 3-5.5 7-5.5 1.7 0 3.2.4 4.4 1', 'M18 14v6', 'M15 17h6');
export const icPeople = icon('M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M2.5 19c0-3 2.5-4.5 5.5-4.5S13.5 16 13.5 19', 'M16 14.5c3 0 5.5 1.5 5.5 4.5');
export const icStory = icon('M5 4h14v16l-7-4-7 4z', 'M9 9h6');
export const icCalendar = icon('M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4');

/** 메뉴 줄 앞의 작은 아이콘. 줄 이름으로 찾아 모든 메뉴가 같은 그림을 쓴다 */
const ICONS = new Map(([
  ['reply', '답장'],
  ['pointer', '콕 찌르기'],
  ['message-circle', '작은 대화|새 단톡방|주제별 대화'],
  ['bookmark', '내 할 일·책갈피|책갈피한 메시지'],
  ['list-checks', '여러 개 고르기|목록 편집'],
  ['pencil', '수정|아이디 바꾸기'],
  ['forward', '전달'],
  ['pin', '공지로 올리기|공지 내리기|목록 위에 고정|목록 고정 풀기'],
  ['languages', '번역|자동 번역 켜기|자동 번역 끄기|통역 대화'],
  ['volume-2', '읽어 주기|소리 시험과 소리가 안 날 때'],
  ['copy', '복사'],
  ['trash-2', '삭제'],
  ['flag', '신고하기'],
  ['siren', '사기 신고'],
  ['images', '모아 보기'],
  ['search', '대화 검색'],
  ['sparkles', '핵심 정리 (AI)'],
  ['folder-down', '대화 내보내기|내 기록 백업 파일'],
  ['vote', '투표 만들기'],
  ['palette', '그림 맞히기|배경·글자 크기|그림·음악 출처'],
  ['camera', '하루 조각'],
  ['flame', '끊긴 불꽃 되살리기'],
  ['user-plus', '사람 부르기 (초대 코드·링크)'],
  ['bell', '알림 켜기'],
  ['bell-off', '알림 끄기|방해 금지 시간'],
  ['lightbulb', '답장 조언 켜기|답장 조언 끄기|답장 조언과 개인정보 동의'],
  ['hash', '키워드 알림'],
  ['lock', '입력창 잠그기 (잘못 보내기 막기)|입력창 잠금 풀기|대화방 잠그기 (PIN)|대화방 잠금 풀기|PIN 잠금'],
  ['user-round', '이 방에서 쓸 프로필|멀티프로필|상태·링크·생일 공개 설정'],
  ['id-card', '추천 카드'],
  ['chart-column', '대화방 통계'],
  ['settings', '방 설정|설정|전체 설정'],
  ['users', '채널·참여자 관리|친구 관리'],
  ['log-out', '대화방 나가기|로그아웃'],
  ['key-round', '안전 번호와 열쇠 보관|비밀 대화 열쇠 보관'],
  ['send', '여러 명에게 보내기'],
  ['check-check', '모두 읽음'],
  ['calendar-days', '일정|달력과 약속'],
  ['cake', '기념일'],
  ['tag', '이름 옆 표시|관심사와 맞춤 광고'],
  ['monitor-smartphone', '로그인한 기기|앱처럼 쓰기 (아이콘, 알림, 연락처)|바탕화면에 아이콘 만들기'],
  ['phone', '음성 통화'],
  ['video', '영상 통화|라이브미팅·방송'],
  ['star', '친한 친구'],
  ['user-x', '탈퇴하기'],
  ['at-sign', '내 이메일 확인'],
  ['shield', '보안 점검과 로그인한 기기|보안 점검|개인정보와 약관'],
  ['zoom-in', '쉬운 화면 (큰 글자)'],
  ['radio', '흐르는 소식 고르기'],
  ['smile', '영상 꾸미기와 보정 미리 보기|영상 꾸미기'],
  ['notebook-pen', '회의·녹음 정리'],
  ['map-pin', '여행 계획'],
  ['contact', '운영자에게 도움 요청'],
  ['file', '이용약관과 개인정보 처리방침'],
] as [LucideName, string][]).flatMap(([ic, names]) => names.split('|').map((n) => [n, ic] as const)));
/** 왼쪽 글, 오른쪽 작은 설명이 있는 한 줄 메뉴 */
export const menuRow = (label: string | Node, fn: () => Promise<unknown>, cls = '') => { const b = actBtn(label, '', fn), ic = typeof label === 'string' ? ICONS.get(label) : undefined; b.className = `talk-item ${cls}`.trim(); if (ic) b.prepend(lucide(ic)); return b; };
/** 제목 아래 메뉴 줄 묶음. 줄이 하나도 없으면 묶음도 그리지 않는다 */
export function menuGroup(title: string, ...rows: (HTMLElement | null)[]) {
  const list = rows.filter((x) => x !== null);
  return list.length ? h('section', { class: 'talk-menu' }, h('h3', {}, title), ...list) : null;
}
export const iconBtn = (ic: () => SVGElement, label: string, fn: () => unknown) => h('button', { class: 'icon-btn', type: 'button', 'aria-label': label, onclick: () => void fn() }, ic());
