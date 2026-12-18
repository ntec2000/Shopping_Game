/**
 * 경매 임박 친구 초대: 내 초대 코드를 붙인 경매 링크를 공유한다 (휴대폰 공유창, 없으면 복사).
 * 초대 보상 규칙은 기존 친구 초대(#/invite)와 같다. 돈·포인트를 걸지 않는다.
 */
import { api } from '../api/index.ts';
import { h, toast } from './dom.ts';

export async function shareAuction(route: '#/live' | '#/bid', title: string, when: string) {
  let code = '';
  try { code = (await api.invite()).code; } catch { /* 초대 기능이 꺼져 있으면 링크만 */ }
  const url = `${location.origin}${location.pathname}${route}`;
  const text = `${title} 경매가 ${when}! 같이 들어와요.${code ? ` 초대 코드 ${code} 넣으면 서로 포인트를 받아요.` : ''}`;
  try {
    if (navigator.share) { await navigator.share({ title: '까까바 경매', text, url }); return; }
  } catch (e) { if ((e as { name?: string }).name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('초대 글을 복사했어요. 채팅방에 붙여 넣어 주세요'); }
  catch { toast('복사하지 못했어요', 'err'); }
}

export function inviteButton(route: '#/live' | '#/bid', title: string, when: string) {
  const b = h('button', { class: 'btn btn--line btn--block lx-invite', type: 'button' }, '👋 친구 불러오기');
  b.addEventListener('click', () => void shareAuction(route, title, when));
  return b;
}
