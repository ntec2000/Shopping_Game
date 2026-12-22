/** 내 가게의 새 주문을 앱이 열려 있을 때 알린다. shortcut: 앱을 닫으면 알리지 못한다, 쇼핑 서버가 푸시를 보내게 되면 옮긴다 */
import { toast, tr } from '../ui/dom.ts';
import { LOUD } from '../ui/tones.ts';
import { mall } from './api.ts';
import { fresh } from './table.ts';

export const SELLER = 'kkb-mall-seller';
export async function checkOrders(): Promise<void> {
  const was = localStorage.getItem(SELLER); if (was === null) return;
  const { orders, stock } = await mall.alerts(), n = fresh(orders, was).length; localStorage.setItem(SELLER, ['-', ...orders.slice(-100)].join(','));
  // 재고가 적어진 상품은 처음 적어졌을 때 한 번만 알린다
  const low = stock.map((x) => `${x.itemId}|${x.key}`), lowWas = localStorage.getItem(LOW), m = fresh(low, lowWas ?? '-').length; localStorage.setItem(LOW, ['-', ...low.slice(-200)].join(','));
  if (n) say(tr(`쇼핑몰에 새 주문이 ${n}건 들어왔어요.`), 'mall-order');
  if (m && lowWas !== null) say(tr(`재고가 적은 상품이 ${m}개 생겼어요. 내 가게에서 확인해 주세요.`), 'mall-stock');
}
const LOW = 'kkb-mall-low';
function say(text: string, tag: string) {
  toast(`🛍️ ${text}`);
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') void navigator.serviceWorker?.getRegistration().then((r) => r?.showNotification('까까바톡 쇼핑몰', { ...LOUD, body: text, tag, icon: './icon-192.png' }));
}
