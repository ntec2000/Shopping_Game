/**
 * 추가 기능: 쇼핑·경매 카드 공유. 채팅방에 상품·경매를 카드로 보내고, 누르면 쇼핑 화면이 열린다.
 * 카드는 m.room.message(msgtype com.kkakkabatalk.card)라 다른 앱에서는 글과 링크로 보인다.
 * 받은 카드의 링크는 우리 쇼핑 주소일 때만 연다 (낚시 링크 막기). 가격은 보여 주기만 하고 결제는 없다.
 */
import { kitError } from './errors.ts';
export const CARD_TYPE = 'com.kkakkabatalk.card';
export const SHOP_ORIGINS = ['https://kkakkaba.com', 'https://www.kkakkaba.com'];

export type CardKind = 'live' | 'bid' | 'product' | 'game';
export interface Card { kind: CardKind; title: string; sub?: string; emoji?: string; route: string }

const ROUTE = /^#\/(live|bid|haggle|results|mybox|g\/[a-z0-9-]{1,40}|store\/[a-z0-9-]{1,40}|play|game)$/;
const LABEL: Record<CardKind, string> = { live: '가격 내림 경매', bid: '실시간 입찰', product: '상품', game: '게임' };

export function cardContent(c: Card, origin = SHOP_ORIGINS[0]!) {
  if (!ROUTE.test(c.route)) throw kitError('screen', '보낼 수 없는 화면이에요');
  const url = `${origin}/reward/${c.route}`;
  const title = c.title.slice(0, 60), sub = c.sub?.slice(0, 80);
  return { msgtype: CARD_TYPE, body: `[${LABEL[c.kind]}] ${title}${sub ? ` · ${sub}` : ''}\n${url}`, [CARD_TYPE]: { kind: c.kind, title, sub, emoji: c.emoji?.slice(0, 8), url } };
}

/** 받은 카드 읽기: 모양이 맞고 우리 주소일 때만 카드로 그린다. 아니면 null (글로 보여 줌) */
export function readCard(content: Record<string, unknown>): (Card & { url: string }) | null {
  if (content.msgtype !== CARD_TYPE) return null;
  const c = content[CARD_TYPE] as Record<string, unknown> | undefined;
  if (!c || typeof c.title !== 'string' || typeof c.url !== 'string' || !(c.kind as string in LABEL)) return null;
  let u: URL;
  try { u = new URL(c.url); } catch { return null; }
  if (!SHOP_ORIGINS.includes(u.origin) || !u.pathname.startsWith('/reward/') || !ROUTE.test(u.hash)) return null;
  return { kind: c.kind as CardKind, title: c.title.slice(0, 60), sub: typeof c.sub === 'string' ? c.sub.slice(0, 80) : undefined,
    emoji: typeof c.emoji === 'string' ? c.emoji.slice(0, 8) : undefined, route: u.hash, url: u.href };
}
