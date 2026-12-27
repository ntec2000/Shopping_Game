/**
 * 앱에서 빼 둔 게임 한 곳 목록. 거는(칩을 걸고 배수로 받는) 모양 게임과 포커.
 * 고스톱·맞고와 코이코이는 아무것도 걸지 않고 재미로만 하므로 보인다(2026-12-25 사용자 결정). 포인트도 주지 않는다(GameDef.fun).
 * 코드와 회원 기록은 그대로 두고 목록·검색·추천·바로가기에서만 뺀다. 되돌리려면 여기서 지운다.
 */
export const HIDDEN_GAMES: ReadonlySet<string> = new Set(['roulette', 'slot', 'blackjack', 'baccarat', 'vpoker', 'hilo', 'dice', 'keno', 'plinko', 'giftbox', 'holdem']);
export const hiddenHref = (href: string) => HIDDEN_GAMES.has(/^#\/g\/([^?/]+)/.exec(href)?.[1] ?? '');
