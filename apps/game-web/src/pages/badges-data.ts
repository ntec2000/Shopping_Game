import type { BadgeStats } from '../api/index.ts';

/** 수집 배지: 포인트 없이 기록만 모은다. 숫자는 서버가 센다. 단계마다 색이 짙어진다(동·은·금·검정). */
export const BADGES: { key: keyof BadgeStats; icon: string; name: string; unit: string; tiers: number[] }[] = [
  { key: 'attendance', icon: '📅', name: '꾸준한 출석', unit: '일 출석', tiers: [1, 7, 30, 100] },
  { key: 'quizAnswered', icon: '🧠', name: '퀴즈 탐험가', unit: '문제 풀이', tiers: [10, 100, 1000, 5000] },
  { key: 'quizCorrect', icon: '✅', name: '척척박사', unit: '문제 정답', tiers: [10, 100, 1000, 3000] },
  { key: 'quizCategories', icon: '🗺️', name: '두루 아는 사람', unit: '분야 도전', tiers: [3, 10, 25, 45] },
  { key: 'quizPerfect', icon: '💯', name: '만점왕', unit: '번 만점', tiers: [1, 5, 20, 50] },
  { key: 'auctionWins', icon: '🔨', name: '깎기 고수', unit: '번 낙찰', tiers: [1, 5, 20, 50] },
  { key: 'liveEntries', icon: '⏰', name: '실시간 경매 단골', unit: '번 참여', tiers: [1, 10, 30, 100] },
  { key: 'liveWins', icon: '🏆', name: '실시간 경매 승자', unit: '번 낙찰', tiers: [1, 3, 10, 30] },
  { key: 'streak', icon: '🔥', name: '빠짐없는 발걸음', unit: '일 연속 출석', tiers: [3, 7, 30, 100] },
  { key: 'orders', icon: '🛍️', name: '동네 단골손님', unit: '번 주문 완료', tiers: [1, 5, 20, 50] },
  { key: 'shops', icon: '🏪', name: '가게 탐방가', unit: '곳에서 주문', tiers: [1, 3, 10, 30] },
  { key: 'stampCards', icon: '💮', name: '도장판 수집가', unit: '판 완성', tiers: [1, 3, 10, 30] },
  { key: 'videos', icon: '🎬', name: '영상 감상가', unit: '편 시청', tiers: [1, 30, 100, 300] },
  { key: 'miniGames', icon: '🎮', name: '미니게임 마니아', unit: '판 완료', tiers: [10, 50, 200, 500] },
  // 커뮤니티: 게시판·모임·스토리에 쓴 것. 서버가 하루 인정 횟수까지 센다
  { key: 'posts', icon: '✏️', name: '이야기꾼', unit: '개 글', tiers: [1, 20, 100, 300] },
  { key: 'comments', icon: '💬', name: '댓글 단짝', unit: '개 댓글', tiers: [10, 100, 500, 2000] },
  { key: 'photoPosts', icon: '📷', name: '사진 기록가', unit: '개 사진·영상 글', tiers: [1, 10, 50, 200] },
  { key: 'longPosts', icon: '📖', name: '긴 글 작가', unit: '개 긴 글', tiers: [1, 10, 30, 100] },
  { key: 'boardDays', icon: '🔥', name: '커뮤니티 단골', unit: '일 활동', tiers: [1, 7, 30, 100] },
];
export const TIER = ['동', '은', '금', '검정'];
/** 방금 이 숫자가 되어 새로 얻은 배지. 글과 댓글은 하나씩 늘어서 단계에 닿는 순간이 한 번뿐이다. 날 수는 하루 내내 같아서 뺀다 */
export function justEarned(kind: string, counts: Partial<BadgeStats>) {
  const keys: (keyof BadgeStats)[] = kind === 'comment' ? ['comments'] : kind === 'media' ? ['posts', 'photoPosts'] : kind === 'blog' ? ['posts', 'longPosts'] : kind === 'post' ? ['posts'] : [];
  return BADGES.flatMap((b) => { const i = keys.includes(b.key) ? b.tiers.indexOf(counts[b.key] ?? -1) : -1; return i < 0 ? [] : [{ badge: b, tier: TIER[i]! }]; });
}

export const badgeLevel = (v: number, tiers: number[]) => tiers.filter((t) => v >= t).length;
