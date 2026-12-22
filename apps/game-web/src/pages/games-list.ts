/** 첫 화면(홈)도 쓰는 게임 목록. play.ts 전체를 첫 화면에 싣지 않으려고 따로 둔다 */
export const GAMES = [
  { href: '#/memory', name: '카드 뒤집기', desc: '같은 상품 카드 두 장을 찾아요', badge: '최대 400P', tone: 'mint' },
  { href: '#/shoot', name: '상품 격파', desc: '떨어지는 상품을 30초 동안 터뜨려요', badge: '최대 400P', tone: 'purple' },
  { href: '#/quiz', name: '가격 맞히기', desc: '매장 상품 가격을 4지선다로 맞혀요', badge: '300P', tone: 'line' },
  { href: '#/game', name: '경매 할인', desc: '깎이는 가격이 입찰가와 맞으면 낙찰', badge: '낙찰 1,500P', tone: 'ink' },
] as const;
