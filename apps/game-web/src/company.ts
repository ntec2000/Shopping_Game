/** 회사 정보. 약관과 화면 아래 표시가 모두 여기서 가져간다. 고치면 ui/access-gate.ts의 TERMS_V도 올린다 (빈칸은 약관에서 "추후 기재") */
export const CO = { name: '(주)패스파인더랩스', ceo: '최상희', address: '(08507) 서울특별시 금천구 가산동 371-28 우림라이온스밸리 C동 1008호', bizNo: '320-88-03933', mailOrderNo: '제2026-서울구로-1296호', phone: '', email: 'info@pathfinderlabs.kr', officer: '최상희', host: '' };
/** 공정거래위원회 사업자정보 공개 화면 (전자상거래법 시행규칙 제7조) */
export const BIZ_PAGE = `https://www.ftc.go.kr/bizCommPop.do?wrkr_no=${CO.bizNo.replace(/\D/g, '')}`;
