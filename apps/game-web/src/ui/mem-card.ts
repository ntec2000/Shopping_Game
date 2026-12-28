/** 멤버십 카드 한 장: 이름과 계급, 쓸 수 있는 포인트, 다음 계급까지, 한 번 눌러 크게 여는 내 QR. 홈·리워드·지갑·멤버십 화면이 같이 쓴다. 포인트와 계급은 서버 값을 보여 주기만 한다 */
import { api, type LedgerEntry, type PointDay } from '../api/index.ts';
import { TALK } from '../talk/flag.ts';
import { lux, paint, type Lux } from './card-lux.ts';
import { fmtNum, h, locale, raw, set, tr, type Child } from './dom.ts';
import { icQrCode } from './icons.ts';
import { openModal } from './modal.ts';
import type { RankView } from './promotion.ts';
import { insignia, RANKS } from './rank.ts';
import { readTheme } from '../talk/own-data.ts';
import { THEMES } from '../talk/themes.ts';
import './mem-card.css';

/** 카드 모양: 바탕 두 색, 무늬, 무늬 빛깔, 글자색, 강조색. 글자는 어느 모양에서나 4.5:1 이상(test/mem-card.test.ts) */
export const SKINS: Record<string, readonly [name: string, a: string, b: string, deco: Lux, metal: string, ink: string, accent: string]> = {
  lime: ['블랙 라임', '0 0% 14%', '0 0% 6%', 'wave', 'hsl(70 87% 63%)', '0 0% 100%', '70 87% 63%'],
  gold: ['차콜 골드', '30 4% 16%', '30 6% 7%', 'wave', 'gold', '43 44% 97%', '43 50% 70%'],
  champagne: ['샴페인', '42 48% 86%', '36 42% 70%', 'silk', 'bronze', '30 44% 12%', '30 52% 20%'],
  emerald: ['에메랄드', '158 58% 18%', '164 64% 9%', 'fan', 'gold', '43 44% 97%', '43 54% 72%'],
  wine: ['와인', '350 56% 21%', '346 62% 11%', 'lattice', 'gold', '43 44% 97%', '43 54% 74%'],
  silver: ['플래티넘', '210 9% 27%', '214 13% 13%', 'silk', 'silver', '0 0% 100%', '210 14% 86%'],
  rose: ['로즈골드', '350 26% 20%', '344 30% 11%', 'botanic', 'rose', '20 60% 97%', '15 62% 80%'],
  marble: ['대리석', '40 12% 97%', '30 8% 90%', 'marble', 'bronze', '30 20% 12%', '33 58% 24%'],
  fresh: ['라임', '70 87% 68%', '72 78% 58%', 'wave', 'hsl(0 0% 7%)', '0 0% 7%', '0 0% 7%'],
};
const KEY = 'kkb-mem-skin';
/** 카드 모양을 고르지 않았으면 고급 테마와 어울리는 모양을 쓴다 */
const BY_THEME: Record<string, string> = { vip: 'gold', midnight: 'gold', forestgold: 'emerald', winegold: 'wine', ivory: 'champagne', platinum: 'silver' };
export const skinNow = () => { try { const k = localStorage.getItem(KEY) ?? ''; return Object.hasOwn(SKINS, k) ? k : BY_THEME[Object.keys(BY_THEME).find((t) => THEMES[t]![1] === readTheme()[0]) ?? ''] ?? 'lime'; } catch { return 'lime'; } };
export const saveSkin = (k: string) => { try { localStorage.setItem(KEY, k); } catch { /* 이번만 */ } dispatchEvent(new Event('kkb-mem-skin')); };
/** 바탕 무늬는 그림 파일 없이 그린다. 폭이 정해진 뒤 한 번 */
export function skinArt(cv: HTMLCanvasElement, key: string, W = 720, H = 400) {
  const [, a, b, deco, metal] = SKINS[key]!; cv.width = W; cv.height = H; const g = cv.getContext('2d'); if (!g) return;
  const f = g.createLinearGradient(0, 0, W * .5, H); f.addColorStop(0, `hsl(${a})`); f.addColorStop(1, `hsl(${b})`); g.fillStyle = f; g.fillRect(0, 0, W, H); g.globalAlpha = .8; lux(g, deco, W, H, paint(g, metal, W, H));
}
/** 다음 계급까지: 몇 %인지와 남은 포인트 */
export function toNext(v: Pick<RankView, 'rank' | 'earned' | 'at'>) {
  const next = v.at[v.rank + 1], from = v.at[v.rank] ?? 0; if (next === undefined) return { pct: 100, left: 0 };
  return { pct: Math.max(0, Math.min(100, Math.round((v.earned - from) / Math.max(1, next - from) * 100))), left: Math.max(0, next - v.earned) };
}
const me = async () => {
  const [s, n, q] = await Promise.all([import('../talk/session.ts'), import('../talk/new-chat.ts'), import('./qr.ts')]), c = s.client; if (!c) return null;
  return { c, name: c.me?.name || '', id: await n.myAddLink(c).catch(() => null), qr: q.qrImg };
};
/** 한 번에 크게: 흰 바탕에 QR만. 웹은 화면 밝기를 바꿀 수 없어 꺼지지 않게만 하고 밝기를 올려 달라고 알린다 */
export async function openQr() {
  const m = await me(); if (!m?.id) { (await import('../pages/talk.ts')).openMyCode(); return; } // 아이디를 아직 안 정했으면 정하는 화면으로
  const wake = navigator.wakeLock?.request('screen').catch(() => null);
  openModal(h('div', { class: 'mc-qr' }, h('h2', {}, raw(m.name)), h('p', { class: 'num' }, raw(`@${m.id.id}`)), m.qr(m.id.link, '내 QR 코드', 280), h('p', {}, '잘 안 읽히면 휴대폰 화면을 밝게 해 주세요.')), { label: '내 QR 코드', onClose: () => { void wake?.then((x) => x?.release()); } });
}
/** stats: 카드 맨 아래 작은 칸(할인권, 오늘 적립). go: 카드 제목을 누르면 멤버십 화면으로 */
export function memCard(stats: [string, Child][] = [], go = true): HTMLElement {
  const art = h('canvas', { class: 'mc-art', 'aria-hidden': 'true' }), pts = h('b', { class: 'mc-pts num' }, '-'), who = h('span', { class: 'mc-who' }), mark = h('span', { class: 'mc-mark' }), next = h('p', { class: 'mc-next num' }), bar = h('i', {}), gauge = h('div', { class: 'mc-bar', role: 'progressbar', 'aria-label': '다음 계급까지', 'aria-valuemin': 0, 'aria-valuemax': 100 }, bar);
  const qr = h('button', { type: 'button', class: 'mc-code', 'aria-label': '내 QR 크게 열기', onclick: () => void openQr() }, icQrCode(), h('small', {}, 'QR 열기')), head = [mark, h('span', {}, h('small', {}, '까까바톡 멤버십'), who)], foot = h('div', { class: 'mc-foot', hidden: true }, gauge, next);
  const el = h('section', { class: 'mc', 'aria-label': '내 멤버십 카드' }, art, h('div', { class: 'mc-top' }, go ? h('a', { class: 'mc-head', href: '#/stamps' }, ...head) : h('div', { class: 'mc-head' }, ...head)),
    h('div', { class: 'mc-mid' }, h('p', {}, h('small', {}, '쓸 수 있는 포인트'), pts), TALK ? qr : null), foot, stats.length ? h('dl', {}, ...stats.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', { class: 'num' }, v)))) : null);
  let seen = false; const wear = () => { if (seen && !el.isConnected) return removeEventListener('kkb-mem-skin', wear); seen ||= el.isConnected; const k = skinNow(), s = SKINS[k]!; el.style.setProperty('--mc-bg', `hsl(${s[2]})`); el.style.setProperty('--mc-ink', `hsl(${s[5]})`); el.style.setProperty('--mc-accent', `hsl(${s[6]})`); skinArt(art, k); };
  wear(); addEventListener('kkb-mem-skin', wear);
  void api.summary().then((s) => { pts.textContent = `${fmtNum(s.points)}P`; }, () => {});
  void api.raw<RankView>('GET', '/v1/ranks').then((v) => {
    const t = toNext(v), up = RANKS[v.rank + 1]; mark.replaceChildren(insignia(v.rank)); foot.hidden = false; bar.style.transform = `scaleX(${t.pct / 100})`; gauge.setAttribute('aria-valuenow', String(t.pct));
    who.append(h('b', {}, RANKS[v.rank]?.[0] ?? '')); next.textContent = up && v.at[v.rank + 1] !== undefined ? tr('{0}까지 {1}P 남았어요').replace('{0}', tr(up[0])).replace('{1}', fmtNum(t.left)) : tr('가장 높은 계급이에요');
  }, () => {}); // 계급이 꺼져 있으면 막대 없이
  if (TALK) void me().then((m) => { if (m?.name) who.prepend(h('span', {}, raw(m.name))); }, () => {});
  return el;
}
/** 카드 모양 고르기: 이 기기에만 저장 */
export function skinPicker(): HTMLElement {
  const box = h('div', { class: 'mc-skins', role: 'group', 'aria-label': '카드 모양' });
  box.append(...Object.keys(SKINS).map((k) => { const cv = h('canvas', { 'aria-hidden': 'true' }); skinArt(cv, k, 240, 134); return h('button', { type: 'button', 'aria-pressed': String(k === skinNow()), onclick: (e: Event) => { saveSkin(k); for (const x of box.children) x.setAttribute('aria-pressed', String(x === e.currentTarget)); } }, cv, h('span', {}, SKINS[k]![0])); }));
  return box;
}
/** 적립과 사용을 따로: 이번 달 합계와 최근 다섯 건 */
export function pointFlow(): HTMLElement {
  const sum = h('div', { class: 'mc-sum' }), list = h('div', { class: 'd-rows' }), day = new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); let rows: LedgerEntry[] | null = null, days: PointDay[] | null = null, plus = true;
  const draw = () => {
    if (!rows) return; const mine = rows.filter((r) => (r.amount > 0) === plus), month = days?.at(-1)?.date.slice(0, 7), now = days?.filter((d) => d.date.startsWith(month!)).reduce((n, d) => n + (plus ? d.earned : d.spent), 0); // 내역은 500건까지만 와서 합계는 날짜별 합으로
    set(sum, h('span', {}, plus ? '이번 달 적립' : '이번 달 사용'), h('b', { class: 'num' }, now === undefined ? '-' : `${plus ? '+' : '-'}${fmtNum(now)}P`));
    set(list, ...(mine.length ? mine.slice(0, 5).map((r) => h('div', { class: 'd-row' }, h('span', {}, h('b', {}, r.reason), h('small', { class: 'num' }, raw(day.format(new Date(r.at))))), h('strong', { class: `num${plus ? ' is-plus' : ''}` }, `${plus ? '+' : ''}${fmtNum(r.amount)}P`))) : [h('p', { class: 'muted' }, plus ? '아직 적립 내역이 없어요.' : '아직 쓴 포인트가 없어요.')]));
  };
  const tabs = h('div', { class: 'seg', role: 'tablist', 'aria-label': '내역 종류' }, ...([['적립', true], ['사용', false]] as const).map(([n, v]) => h('button', { type: 'button', role: 'tab', class: 'seg__b', 'aria-selected': String(v), onclick: (e: Event) => { plus = v; for (const x of tabs.children) x.setAttribute('aria-selected', String(x === e.currentTarget)); draw(); } }, n)));
  void api.pointStats(90).then((s) => { days = s.days; draw(); }, () => {});
  void api.ledger().then((l) => { rows = l; draw(); }, () => set(list, h('p', { class: 'muted' }, '내역을 불러오지 못했어요.')));
  return h('section', { class: 'd-sheet', 'aria-label': '포인트 적립과 사용' }, tabs, sum, list, h('a', { class: 'btn btn--ghost btn--block', href: '#/history' }, '내역 모두 보기'));
}
