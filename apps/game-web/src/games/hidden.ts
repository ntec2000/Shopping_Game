/**
 * 앱에서 빼 둔 게임 한 곳 목록. 거는(칩을 걸고 배수로 받는) 모양 게임과 고스톱·포커처럼 사행성으로 보일 수 있는 카드 게임.
 * 코드와 회원 기록은 그대로 두고 목록·검색·추천·바로가기에서만 뺀다. 되돌리려면 여기서 지운다.
 */
export const HIDDEN_GAMES: ReadonlySet<string> = new Set(['roulette', 'slot', 'blackjack', 'baccarat', 'vpoker', 'hilo', 'dice', 'keno', 'plinko', 'giftbox', 'holdem', 'matgo']);
export const hiddenHref = (href: string) => HIDDEN_GAMES.has(/^#\/g\/([^?/]+)/.exec(href)?.[1] ?? '');
