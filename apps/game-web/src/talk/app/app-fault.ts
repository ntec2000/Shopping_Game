/** 인터넷이나 서버가 아니라 앱 코드에서 난 오류인가. 이걸 '서버 연결' 안내로 보여 주면 회원도 우리도 원인을 놓친다 */
export const isAppFault = (e: unknown): boolean =>
  e instanceof DOMException ? !['AbortError', 'TimeoutError', 'NetworkError'].includes(e.name)
  : e instanceof ReferenceError || e instanceof RangeError || (e instanceof TypeError && !/fetch|load failed|network|module script|cancelled|connection/i.test(e.message)); // 브라우저마다 통신 실패도 TypeError로 알린다
