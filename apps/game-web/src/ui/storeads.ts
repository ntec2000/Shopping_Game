import { gate } from './access-gate.ts';
import { play } from './sfx.ts';
import { loadStores } from '../pages/play.ts';
import { modalOpen, openModal } from './modal.ts';
import { storePromoCard } from './storecard.ts';

/**
 * 매장 광고 팝업: 게임 화면에 일정 시간마다 매장 홍보 카드가 뜬다. 뜨는 동안 게임은 멈추고(kkb-modal 이벤트), 닫으면 이어진다.
 * 퀴즈·카드 뒤집기처럼 서버가 제한 시간을 재는 게임 중에는 띄우지 않는다.
 */
const ROUTES = /^#\/(shoot|jackpot|play|stores?|roulette)(\/|\?|$)/;
const FIRST_MS = 45_000, EVERY_MS = 150_000;
export function startStoreAds() {
  let since = 0, last = 0, k = Math.floor(Math.random() * 20);
  const tick = async () => {
    if (gate.locked) return; // 로그인 전에는 쇼핑 알림·광고를 띄우지 않는다
    const on = ROUTES.test(location.hash);
    if (!on) { since = 0; return; }
    const now = Date.now();
    if (!since) since = now;
    if (document.hidden || modalOpen() || now - since < FIRST_MS || now - last < EVERY_MS) return;
    last = now;
    try {
      const stores = (await loadStores()).stores;
      if (!stores.length || !ROUTES.test(location.hash) || modalOpen()) return;
      const paid = stores.filter((x) => x.promoted); // 광고 포인트로 홍보 중인 매장이 있으면 두 번에 한 번은 그 매장
      const pool = paid.length && k % 2 === 0 ? paid : stores;
      const s = pool[k++ % pool.length]!;
      play('popup');
      const m = openModal(storePromoCard(s, { badge: '광고', onGo: () => m.close() }), { label: `${s.name} 광고` });
    } catch { /* 광고를 못 불러오면 건너뜀 */ }
  };
  return window.setInterval(() => void tick(), 5_000);
}
