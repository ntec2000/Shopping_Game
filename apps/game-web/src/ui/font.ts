/** 앱 글꼴은 Pretendard 하나. 없는 글자(한자·태국·아랍 문자 등)만 기기 글꼴로 보인다. 캔버스·SVG에 그리는 글자도 이것만 쓴다 */
export const APP_FONT = "'Pretendard Variable', Pretendard, system-ui, sans-serif";
/** 회원이 만드는 그림 글자(텍스트콘·카드)에만 쓰는 글꼴. 화면 글자는 늘 APP_FONT. loadPostFonts()로 먼저 불러온다 */
export const LETTER_FONTS = ['Jua'] as const;
