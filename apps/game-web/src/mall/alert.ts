/** 내 가게의 새 주문을 앱이 열려 있을 때 알린다. shortcut: 앱을 닫으면 알리지 못한다, 쇼핑 서버가 푸시를 보내게 되면 옮긴다 */
import { toast, tr } from '../ui/dom.ts';
import { mall } from './api.ts';
import { fresh } from './table.ts';

export const SELLER = 'kkb-mall-seller';
export async function checkOrders(): Promise<void> {
  const was = localStorage.getItem(SELLER); if (was === null) return;
  const { orders } = await mall.alerts(), n = fresh(orders, was).length; localStorage.setItem(SELLER, ['-', ...orders.slice(-100)].join(',')); if (!n) return;
  const text = tr(`쇼핑몰에 새 주문이 ${n}건 들어왔어요.`); toast(`🛍️ ${text}`);
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') void navigator.serviceWorker?.getRegistration().then((r) => r?.showNotification('까까바톡 쇼핑몰', { body: text, tag: 'mall-order', icon: './icon-192.png' }));
}
