import { toast } from './dom.ts';

/**
 * 사전 신청한 실시간 경매 알림 (앱·웹이 열려 있을 때). "5분 후 시작", "1분 후 시작", "지금 시작".
 * 브라우저 알림을 허용했으면 시스템 알림으로도 보낸다. 앱 푸시는 까까바 앱 연동 때 브리지로 붙인다.
 */
const KEY = 'kkb-live-reg';
interface Reg { id: string; startsAt: string; sent: number[] }
const MARKS = [5, 1, 0];

function read(): Reg[] { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Reg[]; } catch { return []; } }
function write(v: Reg[]) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 저장 못 해도 화면 알림만 빠진다 */ } }

export function rememberLive(id: string, startsAt: string) {
  const list = read().filter((r) => r.id !== id);
  list.push({ id, startsAt, sent: [] }); write(list);
  if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission().catch(() => {});
}

function notify(text: string) {
  toast(text);
  try { if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification('까까바 실시간 경매', { body: text, icon: './kkakkaba-symbol.svg' }); } catch { /* 일부 브라우저는 페이지 알림 생성 불가 */ }
}

export function startLiveReminders() {
  const check = () => {
    const now = Date.now();
    const list = read().filter((r) => Date.parse(r.startsAt) + 10 * 60_000 > now);
    let changed = false;
    for (const r of list) {
      const left = Date.parse(r.startsAt) - now;
      for (const m of MARKS) {
        if (left <= m * 60_000 && left > (m - 1) * 60_000 && !r.sent.includes(m)) {
          r.sent.push(m); changed = true;
          notify(m === 0 ? '신청한 실시간 경매가 시작됐어요' : `신청한 실시간 경매가 ${m}분 후 시작해요`);
        }
      }
    }
    if (changed || list.length !== read().length) write(list);
  };
  check();
  return window.setInterval(check, 10_000);
}
