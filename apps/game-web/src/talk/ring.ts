/** 알람·타이머·일정이 되면 소리로 알린다. shortcut: 앱이 열려 있을 때만 울린다, 안드로이드 앱이 나오면 기기 알람으로 바꾼다 */
import { h, raw, tr } from '../ui/dom.ts';
import { isTone, LOUD, playTone, type ToneId } from '../ui/tones.ts';
import { ALARMS, dueAlarms, readAlarms, type Alarm } from './app/alarm.ts';
import type { MatrixClient } from './matrix.ts';

export interface Timer { id: string; label: string; end: number; left: number; total: number; tone: ToneId } // left > 0이면 멈춰 있음
const TIMERS = 'kkb-timers', EVENT_TONE = 'kkb-event-tone';
export const readTimers = (): Timer[] => { try { const v: unknown = JSON.parse(localStorage.getItem(TIMERS) ?? '[]'); return Array.isArray(v) ? v.filter((t): t is Timer => !!t && typeof t.id === 'string' && Number.isFinite(t.end) && Number.isFinite(t.left) && Number.isFinite(t.total) && isTone(t.tone)).slice(0, 10) : []; } catch { return []; } };
export const saveTimers = (l: readonly Timer[]) => { try { localStorage.setItem(TIMERS, JSON.stringify(l.slice(0, 10))); } catch { /* 이번만 */ } };
/** 일정 알림 소리. ''이면 소리 없이 */
export const eventTone = (): ToneId | '' => { try { const v = localStorage.getItem(EVENT_TONE); return v === '' ? '' : isTone(v) ? v : 'bell'; } catch { return 'bell'; } };
export const setEventTone = (v: ToneId | '') => { try { localStorage.setItem(EVENT_TONE, v); } catch { /* 이번만 */ } };
export const alarmsOf = (c: MatrixClient) => readAlarms(c.account.get(ALARMS)?.items);

let open: { el: HTMLElement; stop: () => void; lines: HTMLElement } | null = null;
/** 끌 때까지 울리는 창. 3분이 지나면 저절로 멈춘다 */
export function ring(title: string, o: { tone: ToneId; volume?: number; gentle?: boolean; buzz?: boolean; snooze?: number }) {
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') void navigator.serviceWorker?.getRegistration().then((r) => r?.showNotification('까까바톡', { ...LOUD, requireInteraction: true, body: title, tag: 'kkb-alarm', icon: './kkakkaba-symbol.svg' })).catch(() => {});
  if (open) { open.lines.append(h('p', {}, raw(title))); return; } // 같은 때에 여러 개면 한 창에 모은다
  const stop = playTone(o.tone, { volume: o.volume, gentle: o.gentle, buzz: o.buzz !== false }), prev = document.activeElement as HTMLElement | null, lines = h('div', {}, h('p', {}, raw(title)));
  const close = () => { clearTimeout(timer); stop(); el.remove(); open = null; prev?.focus?.(); };
  const off = h('button', { class: 'btn btn--block', type: 'button', onclick: close }, '알람 끄기');
  const again = o.snooze ? h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => { close(); const n = o.snooze!; saveTimers([...readTimers(), { id: crypto.randomUUID(), label: title, end: Date.now() + n * 60_000, left: 0, total: n * 60_000, tone: o.tone }]); } }, `${o.snooze}분 뒤에 다시`) : null;
  const el = h('div', { class: 'ring', role: 'alertdialog', 'aria-label': tr('알람') }, h('div', { class: 'ring__box' }, h('span', { class: 'ring__icon', 'aria-hidden': 'true' }, '⏰'), lines, off, again));
  const timer = setTimeout(close, 180_000); open = { el, stop, lines }; document.body.append(el); off.focus();
}
export function watchAlarms(c: MatrixClient): () => void {
  let last = Date.now();
  const t = setInterval(() => {
    const now = Date.now(), all = alarmsOf(c), due = dueAlarms(all, last, now); last = now;
    for (const a of due) ring(a.label || tr('알람'), { tone: isTone(a.tone) ? a.tone : 'morning', volume: a.volume, gentle: a.gentle, buzz: a.buzz, snooze: a.snooze });
    const once = due.filter((a) => !a.every && !a.days.length); if (once.length) void c.setAccount(ALARMS, { items: all.map((a): Alarm => once.includes(a) ? { ...a, on: false } : a) }).catch(() => {});
    const timers = readTimers(), done = timers.filter((x) => !x.left && x.end <= now);
    if (done.length) { saveTimers(timers.filter((x) => !done.includes(x))); for (const x of done) if (now - x.end < 600_000) ring(x.label || tr('타이머가 끝났어요'), { tone: x.tone }); dispatchEvent(new Event('kkb-timers')); }
  }, 1000);
  return () => clearInterval(t);
}
