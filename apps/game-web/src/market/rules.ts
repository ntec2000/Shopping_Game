/** v10 규칙 (서버 apps/api-php/src/Services/Market.php 와 같은 숫자) */
export const APP_NAME = '까까바톡 게임쇼핑';
export const NOT_PARTY = '까까바톡 게임쇼핑은 거래 당사자가 아니며, 매장 상품·서비스와 결제의 책임은 각 매장에 있어요.';
export const KEYWORDS = ['친절해요', '맛있어요', '양이 많아요', '깨끗해요', '가성비 좋아요', '빨리 나와요', '포장이 꼼꼼해요', '또 올게요'] as const;
export const REPORT_REASONS: Record<string, string> = { spam: '광고·도배', abuse: '욕설·비방', privacy: '개인정보 노출', fraud: '거짓 내용', etc: '기타' };
export const AREAS = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'] as const;
export const LEVELS = [0, 3, 7, 14, 21, 30, 45, 60, 90, 120];
export const LEVEL_NAMES = ['새싹', '떡잎', '꽃봉오리', '꽃', '열매', '단골', '알뜰왕', '깎기 장인', '경매 고수', '까까 마스터'];
export const POPUP_PRICE = 10000;

/** 레벨: 쓴 돈과 무관한 점수(출석·미션·건강)만 */
export function levelOf(score: number) {
  let lv = 1;
  LEVELS.forEach((need, i) => { if (score >= need) lv = i + 1; });
  return { level: lv, name: LEVEL_NAMES[lv - 1]!, score, next: LEVELS[lv] ?? null };
}
/** 전화·계좌로 보이는 숫자 가리기 */
export const maskPrivate = (t: string) => t.replace(/(?<!\d)(0\d{1,2})[-.\s]?(\d{3,4})[-.\s]?(\d{4})(?!\d)/g, '$1-****-****').replace(/(?<!\d)\d{2,6}-\d{2,6}-\d{2,8}(?!\d)/g, '***-***-****');
/** 월별 합계 (포인트 내역) */
export function monthlyTotals(rows: { at: string; amount: number }[]) {
  const m = new Map<string, { plus: number; minus: number }>();
  for (const r of rows) {
    const k = new Date(Date.parse(r.at) + 9 * 3_600_000).toISOString().slice(0, 7);
    const v = m.get(k) ?? { plus: 0, minus: 0 };
    if (r.amount >= 0) v.plus += r.amount; else v.minus += r.amount;
    m.set(k, v);
  }
  return [...m].map(([month, v]) => ({ month, ...v }));
}
/** 모은 곳: 최근 days일 동안 받은 포인트를 사유별로 묶는다(사유 뒤의 자세한 말은 뗀다). 큰 순서로 top개, 나머지는 '그 밖' */
export function bySource(rows: readonly { at: string; amount: number; reason: string }[], now: number, days = 30, top = 5) {
  const m = new Map<string, number>(), from = now - days * 86_400_000;
  for (const r of rows) if (r.amount > 0 && Date.parse(r.at) >= from) { const k = r.reason.split(/\s*[·:(\[]/)[0]!.trim() || '기타'; m.set(k, (m.get(k) ?? 0) + r.amount); }
  const all = [...m].sort((a, b) => b[1] - a[1]), total = all.reduce((a, x) => a + x[1], 0), rest = all.slice(top).reduce((a, x) => a + x[1], 0);
  return { total, list: [...all.slice(0, top), ...(rest ? [['그 밖', rest] as [string, number]] : [])].map(([name, sum]) => ({ name, sum, pct: total ? Math.round(sum / total * 100) : 0 })) };
}
