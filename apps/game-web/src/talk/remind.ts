/** 달력 알림. shortcut: 앱이 열려 있을 때만 울린다, 푸시 서버가 생기면 서버가 보낸다 */
import { toast } from '../ui/dom.ts';
import { LOUD } from '../ui/tones.ts';
import { CAL, dueReminders, ROOM_EVENT, validate, type CalEvent } from './app/calendar.ts';
import { kindOf, sharedOf, stateOf, type MatrixClient } from './matrix.ts';
import { readSet, W_BOT, W_SET } from './work-data.ts';
import { settled } from './meet-data.ts';

/** 남이 올린 방 일정도 섞이므로 모양이 맞는 것만 쓴다 */
const clean = (v: unknown): CalEvent[] => { try { const e = v as CalEvent; return typeof e?.id === 'string' && typeof e.title === 'string' ? [validate(e)] : []; } catch { return []; } };
export const myEvents = (c: MatrixClient): CalEvent[] => { const l = c.account.get(CAL)?.events; return Array.isArray(l) ? l.flatMap(clean) : []; };
export const roomEvents = (c: MatrixClient): CalEvent[] => [...c.rooms.values()].filter((r) => !r.invite)
  .flatMap((r) => sharedOf(r, ROOM_EVENT).filter((e) => settled(r, e)).flatMap((e) => clean({ ...e.content, id: e.state_key, route: undefined })).map((e) => ({ ...e, roomId: r.id })));

export function watchReminders(c: MatrixClient): () => void {
  let last = Date.now(), n = 0;
  const t = setInterval(() => {
    const now = Date.now();
    for (const d of dueReminders([...myEvents(c), ...roomEvents(c)], last, now)) {
      const when = d.minutes ? d.minutes >= 1440 ? `${Math.round(d.minutes / 1440)}일 뒤` : d.minutes >= 60 ? `${Math.round(d.minutes / 60)}시간 뒤` : `${d.minutes}분 뒤` : '지금';
      void import('./ring.ts').then((x) => { const tone = x.eventTone(); if (tone) x.ring(`${when} · ${d.ev.title}`, { tone, snooze: 5 }); else toast(`⏰ ${when} · ${d.ev.title}`); });
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') void navigator.serviceWorker?.getRegistration().then((r) => r?.showNotification('까까바톡 일정', { ...LOUD, body: `${when} 일정이 있어요.`, tag: d.ev.id, icon: './kkakkaba-symbol.svg' }));
    }
    last = now;
    const pk = c.account.get('com.kkakkabatalk.passkey') as { at?: unknown; name?: unknown } | undefined; // 새 패스키 등록(talk-api가 남김): 다른 기기에서도 알린다
    if (typeof pk?.at === 'number' && pk.at * 1000 > now - 2 * 86_400_000 && pk.at > Number(localStorage.getItem('kkb-pk-seen') ?? 0)) { localStorage.setItem('kkb-pk-seen', String(pk.at)); void import('./passkey-login.ts').then((x) => x.newPasskeyNotice(String(pk.name ?? '패스키'), pk.at as number)); }
    if (localStorage.getItem('kkb-dayclip-time')) void import('./day-clip.ts').then((x) => x.checkDayClips(c)).catch(() => {});
    if (n++ % 4 === 0) void import('../mall/alert.ts').then((x) => x.checkOrders()).catch(() => {}); // 2분마다. 가게를 연 사람이 아니면 묻지 않는다
    if ([...c.rooms.values()].some((r) => kindOf(r) === 'shop' && stateOf(r, 'com.kkakkabatalk.shop').autoq === true && r.state.get('m.room.create|')?.sender === c.session.userId)) void import('./shop-plus.ts').then((x) => x.runAutoQuotes(c)).catch(() => {});
    if ([...c.rooms.values()].some((r) => kindOf(r) === 'work' && r.state.has(`com.kkakkabatalk.workplan|${c.session.userId.slice(1)}`))) void import('./work-bot.ts').then((x) => x.remindClock(c, (text, room) => {
      toast(`⏰ ${text}`);
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') void navigator.serviceWorker?.getRegistration().then((r) => r?.showNotification('까까바톡 근무', { ...LOUD, body: text, tag: `clock-${room}`, icon: './icon-192.png' }));
    })).catch(() => {});
    if ([...c.rooms.values()].some((r) => { if (kindOf(r) !== 'work') return false; const s = readSet(stateOf(r, W_SET)); return s.keep > 0 || s.bot?.by === c.session.userId || !!r.mine.get(W_BOT)?.next; })) void import('./work-bot.ts').then((x) => x.runWork(c)).catch(() => {});
  }, 30_000);
  return () => clearInterval(t);
}
