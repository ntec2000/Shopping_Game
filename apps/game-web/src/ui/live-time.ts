import { locale } from './dom.ts';
/** 15분마다 열리는 실시간 경매 시간표 (모든 화면이 같은 시계를 쓴다) */
export const LIVE_PERIOD_MS = 15 * 60_000;
export function nextAuctionMs(now = Date.now()) { return LIVE_PERIOD_MS - (now % LIVE_PERIOD_MS); }
export const liveNow = (now = Date.now()) => now % LIVE_PERIOD_MS < 600_000; // 시작 후 10분 진행
const two = (n: number) => String(n).padStart(2, '0');
export const mmss = (ms: number) => { const s = Math.ceil(ms / 1000); return `${two(Math.floor(s / 60))}:${two(s % 60)}`; };
/** 한국 시각 HH:MM:SS */
export const kstClock = (now = Date.now()) => new Date(now).toLocaleTimeString(locale(), { timeZone: 'Asia/Seoul', hour12: false });
