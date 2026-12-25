/**
 * 회사 정보와 가입 항목. 약관과 화면 아래 표시, 가입 화면이 모두 여기서 가져간다.
 * 여기 적은 것은 처음 값이고, 총괄 관리자가 '회사 · 가입 설정'에서 정하면 talk-api/app-info.php의 값으로 바뀐다(talk/desk.ts가 부른다).
 * 빈칸은 약관에서 "추후 기재"로 보인다. 처음 값을 고치면 ui/access-gate.ts의 TERMS_V도 올린다.
 */
const FIRST = { name: '(주)패스파인더랩스', ceo: '최상희', address: '(08507) 서울특별시 금천구 가산동 371-28 우림라이온스밸리 C동 1008호', bizNo: '320-88-03933', mailOrderNo: '제2026-서울구로-1296호', phone: '', email: 'info@pathfinderlabs.kr', officer: '최상희', host: '' };
export type Company = typeof FIRST;
export const CO: Company = { ...FIRST };
/** need 꼭 적음, ask 적어도 되고 안 적어도 됨, off 묻지 않음 */
export type Want = 'need' | 'ask' | 'off';
const ASK_FIRST = { name: 'need', phone: 'need', birth: 'need', addr: 'ask' } as const;
export type SignKey = keyof typeof ASK_FIRST;
export const SIGN: Record<SignKey, Want> = { ...ASK_FIRST };
const keys = <K extends string>(o: Record<K, unknown>) => Object.keys(o) as K[];
/** 서버가 준 값으로 바꾼다. 없거나 모양이 틀린 칸은 처음 값 */
export function setCompany(company: unknown, signup: unknown) {
  const c = (company && typeof company === 'object' ? company : {}) as Record<string, unknown>, s = (signup && typeof signup === 'object' ? signup : {}) as Record<string, unknown>;
  for (const k of keys(FIRST)) CO[k] = typeof c[k] === 'string' ? c[k].slice(0, 200) : FIRST[k];
  for (const k of keys(ASK_FIRST)) { const v = s[k]; SIGN[k] = v === 'need' || v === 'ask' || v === 'off' ? v : ASK_FIRST[k]; }
}
/** 공정거래위원회 사업자정보 공개 화면 (전자상거래법 시행규칙 제7조) */
export const bizPage = () => `https://www.ftc.go.kr/bizCommPop.do?wrkr_no=${CO.bizNo.replace(/\D/g, '')}`;
