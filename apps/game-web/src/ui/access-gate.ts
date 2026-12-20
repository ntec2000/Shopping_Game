/** 톡 앱에서 로그인했는지 (main.ts가 바꾼다). 화면을 가리는 용도이고, 포인트와 회원 정보는 서버가 따로 확인한다 */
export const gate = { locked: false };
/** 로그인하지 않아도 여는 화면: 톡(로그인 칸이 나온다)과 회사·광고 안내. 나머지 쇼핑·게임·혜택은 모두 로그인 뒤에 */
export const needsLogin = (hash: string) => !/^#\/(talk(\/r\/[^/?]+)?|friends|ad-info)(\?|$)/.test(hash);
/** 약관 동의 기록(내 계정 설정). 약관 글(talk/terms.ts)을 바꾸면 판을 올린다: 다음에 열 때 모두 다시 동의한다 */
export const CONSENT = 'com.kkakkabatalk.consent', TERMS_V = 'trial-20261220';
export const agreedTo = (raw: Record<string, unknown> | undefined) => raw?.v === TERMS_V && raw.age14 === true;
/** 첫 안내를 끝까지 봤는지 */
export const welcomed = (raw: Record<string, unknown> | undefined) => agreedTo(raw) && raw?.done === true;
