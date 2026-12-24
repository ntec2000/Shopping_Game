export interface LineAd { id: string; title: string; body: string; img: string; href: string }
/** 관리자가 글을 바꾸지 않은 광고 줄은 까까바 홍보 페이지로 이어진다. 줄마다 돌아가며 나온다 */
const PROMO: Record<string, readonly [plain: string, ...(readonly [key: 'guest' | 'owner' | 'partner', title: string, body: string])[]]> = {
  'line-app': ['동네 가게 할인을 한곳에서', ['guest', '까까바', '계산하고 카드 한 장 뽑아요']],
  'line-talk': ['톡하고 게임하고 포인트 모아요', ['owner', '까까바 제휴점', '사장님, 가입비 0원이에요'], ['partner', '까까바 프리랜서', '단골 가게를 소개해 보세요']],
};
export function promoOf(ad: LineAd, n: number) { const p = PROMO[ad.id]; if (!p || ad.img || ad.href || ad.body !== p[0]) return null; const list = p.slice(1) as unknown as readonly (readonly ['guest' | 'owner' | 'partner', string, string])[]; return list[n % list.length]!; }
