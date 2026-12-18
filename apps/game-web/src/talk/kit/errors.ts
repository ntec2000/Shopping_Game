/** 부품 오류: 한국어 문구(message)와 언어 사전 키(code)를 함께 든다. 화면은 i18n의 errorText로 보여 준다. */
export type ErrCode = 'invalid' | 'required' | 'tooLong' | 'limit' | 'address' | 'uploadOnly' | 'noForward' | 'notFriend' | 'ownerOnly'
  | 'screen' | 'viewOnceMedia' | 'pinRule' | 'wait' | 'expired' | 'nudgeSelf' | 'keyword' | 'poll' | 'pin6' | 'nickRule' | 'nickTaken';
export class KitError extends Error {
  code: ErrCode; vars: Record<string, number>;
  constructor(code: ErrCode, message: string, vars: Record<string, number> = {}) { super(message); this.name = 'KitError'; this.code = code; this.vars = vars; }
}
export const kitError = (code: ErrCode, message: string, vars?: Record<string, number>) => new KitError(code, message, vars);
