import { gate } from './access-gate.ts';
import { play } from './sfx.ts';
import { fmtNum, fmtWon, h, toast } from './dom.ts';
import { api, type LiveRound } from '../api/index.ts';
import { modalOpen, openModal } from './modal.ts';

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

/** 시작 5분 전 입찰 유도 팝업 (회차마다 한 번, 경매·채팅 화면을 보고 있으면 생략) */
const POP = 'kkb-live-pop';
async function preStartPopup() {
  const p = 30 * 60_000, now = Date.now(), start = now + (p - (now % p)), left = start - now;
  if (left > 5 * 60_000 || left < 30_000 || /^#\/(live|talk|friends|g\/|game|quiz|trivia|yut|memory|shoot|pay|mall\/cart)/.test(location.hash) || modalOpen()) return;
  if (localStorage.getItem(POP) === String(start)) return;
  try { localStorage.setItem(POP, String(start)); } catch { return; }
  let r: LiveRound;
  try { const o = await api.live(); r = Date.parse(o.current.startsAt) === start ? o.current : o.next; } catch { return; }
  const clock = h('b', { class: 'lpop__clock num' }, '');
  const tick = () => { const ms = Math.max(0, start - Date.now()); clock.textContent = `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`; };
  tick(); const t = window.setInterval(tick, 1000);
  const go = (reg: boolean) => async () => {
    if (reg && !r.registered) { try { const x = await api.liveRegister(r.id); if (x.credited) toast(`미리 신청 +${fmtNum(x.credited)}P`); rememberLive(r.id, r.startsAt); } catch { /* 경매 화면에서 다시 시도 */ } }
    m.close(); location.hash = '#/live';
  };
  play('popup');
  const m = openModal(h('div', { class: 'lpop' },
    h('p', { class: 'lpop__tag' }, '실시간 경매 곧 시작'),
    h('div', { class: 'lpop__art', 'aria-hidden': 'true' }, r.item.img ? h('img', { src: r.item.img, alt: '' }) : h('span', {}, r.item.emoji ?? '🎁')),
    h('h2', { class: 'lpop__name' }, r.item.name),
    h('p', { class: 'lpop__price num' }, `시작가 ${fmtWon(r.startPrice)} → 계속 내려가요`),
    h('p', { class: 'lpop__left' }, '시작까지 ', clock),
    h('p', { class: 'lpop__note' }, '가격이 내려가다 먼저 누른 사람이 가져가요. 망설이면 다른 참여자가 먼저 가져갈 수 있어요.'),
    h('button', { class: 'btn btn--block', type: 'button', onclick: go(true) }, r.registered ? '경매 보러 가기' : '미리 신청하고 포인트 받기'),
    h('button', { class: 'btn btn--line btn--block', type: 'button', onclick: () => m.close() }, '다음에 할게요')), { label: '실시간 경매 시작 안내', onClose: () => clearInterval(t) });
}

export function startLiveReminders() {
  const check = () => {
    if (gate.locked) return; // 로그인 전에는 쇼핑 알림·광고를 띄우지 않는다
    void preStartPopup();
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
