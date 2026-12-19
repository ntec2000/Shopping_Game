/**
 * 관심 입찰방 알림 (앱·웹이 열려 있을 때): 마감 1분 전, 내가 1등에서 밀렸을 때.
 * 관심·입찰한 방이 있을 때만 20초마다 방 목록을 본다.
 */
import { gate } from './access-gate.ts';
import { api } from '../api/index.ts';
import type { BidRooms } from '../api/bid-mock.ts';
import { emptyMemo, isMine, watchAlerts, type WatchMemo } from '../auction/mybox.ts';
import { toast } from './dom.ts';

const FLAG = 'kkb-bid-mine', MEMO = 'kkb-bid-memo';

/** 입찰 화면·내 경매함이 방 목록을 받을 때 부른다: 알림을 켤지 정한다 */
export function trackBidRooms(d: BidRooms) {
  try { if (d.rooms.some(isMine)) localStorage.setItem(FLAG, '1'); else localStorage.removeItem(FLAG); } catch { /* 저장 못 하면 알림만 빠진다 */ }
}

function memo(): WatchMemo { try { return { ...emptyMemo(), ...JSON.parse(localStorage.getItem(MEMO) ?? '{}') }; } catch { return emptyMemo(); } }

export function startBidReminders() {
  const check = async () => {
    if (gate.locked) return; // 로그인 전에는 쇼핑 알림·광고를 띄우지 않는다
    if (!localStorage.getItem(FLAG) || location.hash.startsWith('#/bid')) return; // 입찰 화면에서는 화면이 직접 보여 준다
    let d: BidRooms;
    try { d = await api.raw<BidRooms>('GET', '/v1/bid/rooms'); } catch { return; }
    trackBidRooms(d);
    const r = watchAlerts(d.rooms, Date.parse(d.now), memo());
    try { localStorage.setItem(MEMO, JSON.stringify(r.memo)); } catch { /* 같은 알림이 한 번 더 갈 수 있음 */ }
    for (const m of r.messages) {
      toast(m);
      try { if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification('까까바 실시간 입찰', { body: m, icon: './kkakkaba-symbol.svg' }); } catch { /* 일부 브라우저 불가 */ }
    }
  };
  void check();
  return window.setInterval(() => void check(), 20_000);
}
