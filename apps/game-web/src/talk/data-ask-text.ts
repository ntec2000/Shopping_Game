/** 개인정보 요청 글: 화면 없이도 시험할 수 있게 따로 둔다 */
import { CO } from '../company.ts';

export const ASKS = ['내 정보 보기', '틀린 정보 고치기', '내 정보 지우기', '내 정보 쓰는 것 멈추기', '동의 거두기'] as const;
/** 운영자에게 가는 글. 받는 쪽이 한국어라 번역하지 않는다. 서버가 받는 500자를 넘지 않게 자른다 */
export const askText = (what: number, more: string) => [...`[개인정보 요청] ${ASKS[what] ?? ASKS[0]}${more.trim() ? `\n${more.trim()}` : ''}`].slice(0, 500).join('');
export const askMail = (text: string) => `mailto:${CO.email}?subject=${encodeURIComponent('개인정보 요청')}&body=${encodeURIComponent(text)}`;
