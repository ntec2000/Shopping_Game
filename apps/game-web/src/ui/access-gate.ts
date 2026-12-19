/** 톡 앱에서 로그인했는지 (main.ts가 바꾼다). 화면을 가리는 용도이고, 포인트와 회원 정보는 서버가 따로 확인한다 */
export const gate = { locked: false };
/** 로그인하지 않아도 여는 화면: 톡(로그인 칸이 나온다)과 회사·광고 안내. 나머지 쇼핑·게임·혜택은 모두 로그인 뒤에 */
export const needsLogin = (hash: string) => !/^#\/(talk(\/r\/[^/?]+)?|friends|ad-info)(\?|$)/.test(hash);
