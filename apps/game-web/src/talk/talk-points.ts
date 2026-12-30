/** 톡 글 포인트와 대화 속 광고 포인트. 서버에는 '몇 개 보냈다', '광고 번호'만 보낸다(글·방·상대는 보내지 않는다).
 *  서버가 확인을 켰으면(talkverify) 방 번호와 글 번호를 함께 보낸다. 글 내용은 그때도 보내지 않는다 */
import { api, type BadgeStats } from '../api/index.ts';
import { acts, fmtNum, h, toast, tr } from '../ui/dom.ts';
import { earn } from '../ui/earn.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { openModal } from '../ui/modal.ts';
import { refreshPoints } from '../ui/shell.ts';
import { batches, type Spot } from './earn-data.ts';

type Paid = { credited: number; balance: number };
const status = (e: unknown) => (e as { status?: number } | null)?.status;
const paid = (r: Paid, what: string) => { if (r.credited > 0) { toast(`${tr(what)} ${fmtNum(r.credited)}P`); void refreshPoints(r.balance); } };
/** 활동 포인트가 켜져 있고, 그 포인트의 스위치(talkpoints·actevents·adpoints)도 켜져 있을 때만 서버에 묻는다 */
const on = async (f: 'talkpoints' | 'actevents' | 'adpoints') => { await loadFeatures(); return featureOn('activity') && featureOn(f); };

/* 글 보내기: 1분 동안 센 수를 한 번에. 옛 서버(경로 없음)면 예전 '대화' 활동으로 */
let sent = 0, timer = 0, old = false, spots: (Spot & { at: number })[] = [];
export function countSent(spot?: Spot) {
  if (old || !featureOn('talkpoints')) { void earn('talk'); return; }
  sent++; if (spot && featureOn('talkverify')) spots.push({ ...spot, at: Date.now() }); if (!timer) timer = window.setTimeout(() => void flush(), 60_000);
}
async function flush() {
  clearTimeout(timer); timer = 0; const n = sent, list = spots; sent = 0; spots = []; if (!n || !(await on('talkpoints'))) return;
  if (featureOn('talkverify')) {
    for (const b of batches(list, Date.now())) try { paid(await api.raw<Paid>('POST', '/v1/activity/talk', { room_id: b[0]!.room, event_ids: b.map((x) => x.id) }), '톡 글 포인트'); }
      catch (e) { if (status(e) === 503) { spots.push(...b); sent += b.length; } } // 톡 서버가 잠시 답하지 않음: 다음 묶음에 다시
    if (sent && !timer) timer = window.setTimeout(() => void flush(), 60_000);
    return;
  }
  try { paid(await api.raw<Paid>('POST', '/v1/activity/talk', { n }), '톡 글 포인트'); }
  catch (e) { if (status(e) === 404) { old = true; void earn('talk'); } } // 포인트 때문에 대화가 멈추면 안 된다
}
if (typeof document === 'object') document.addEventListener('visibilitychange', () => { if (document.hidden && sent) void flush(); });

/** 활동 하나마다(좋아요·댓글·글·1촌 등). key는 그 일의 번호(이벤트 아이디 등): 기기에서 해시로 바꿔 보내 글·상대는 서버에 가지 않는다 */
export async function evt(kind: string, key: string, short?: boolean, spot?: Spot | '') {
  if (!key || !(await on('actevents').catch(() => false))) return;
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${kind}|${key}`)), ref = [...new Uint8Array(d)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
  const where = spot && featureOn('talkverify') && ['post', 'comment', 'blog', 'media'].includes(kind) ? { room_id: spot.room, event_id: spot.id } : {};
  try {
    const r = await api.raw<Paid & { counts?: Partial<BadgeStats> }>('POST', '/v1/activity/event', { kind, ref, ...where, ...(short === undefined ? {} : { short }) }); paid(r, '활동 포인트');
    if (r.counts) for (const x of (await import('../pages/badges-data.ts')).justEarned(kind, r.counts)) toast(tr('새 배지: {0} {1}').replace('{0}', tr(x.badge.name)).replace('{1}', tr(x.tier)));
  } catch { /* 옛 서버(경로 없음)거나 잠시 안 됨: 활동은 그대로 */ }
}

/* 대화에 광고 키워드가 나와 광고가 보였다: 같은 광고는 하루 한 번(서버도 막는다) */
const today = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
export function adShown(id: string) {
  const k = `kkb-adshown:${today()}`; let seen: string[] = [];
  try { seen = JSON.parse(localStorage.getItem(k) ?? '[]') as string[]; } catch { /* 처음 */ }
  if (seen.includes(id)) return;
  try { localStorage.setItem(k, JSON.stringify([...seen, id].slice(-200))); } catch { /* 서버가 하루 한 번을 지킨다 */ }
  void on('adpoints').then(async (ok) => { if (ok) paid(await api.raw<Paid>('POST', '/v1/activity/ad-shown', { id }), '광고 키워드 포인트'); }).catch(() => {});
}

/** 광고 화면: 원이 도는 타이머가 다 차면 '완료'로 포인트. 화면이 가려지면 멈추고 돌아오면 이어 간다. 닫으면 포인트는 없다 */
export function openAdView(ad: { id: string; title: string; sub?: string; emoji?: string; url: string }, onPaid?: () => void) {
  const R = 52, C = 2 * Math.PI * R, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const num = h('b', { class: 'adv-num num' }, '10'), say = h('p', { class: 'muted', 'aria-live': 'polite' }, '광고를 보는 중이에요.');
  const bar = h('progress', { class: 'adv-bar', max: 1, value: 0, 'aria-label': '남은 시간' });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 120 120'); svg.setAttribute('class', 'adv-ring'); svg.setAttribute('aria-hidden', 'true');
  svg.replaceChildren(...[['adv-ring__bg', ''], ['adv-ring__on', String(C)]].map(([cls, dash]) => { const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('class', cls!); c.setAttribute('cx', '60'); c.setAttribute('cy', '60'); c.setAttribute('r', String(R)); if (dash) { c.setAttribute('stroke-dasharray', dash); c.setAttribute('stroke-dashoffset', dash); } return c; }));
  const arc = svg.lastElementChild as SVGCircleElement;
  const done = h('button', { class: 'btn btn--block', type: 'button', disabled: true }, '완료');
  const go = h('a', { class: 'btn btn--ghost btn--block', href: new URL(ad.url).hash }, '광고한 곳 보러 가기');
  let need = 10, spent = 0, last = 0, tick = 0, ready = false;
  const m = openModal(h('section', { class: 'sheet adv' }, h('small', { class: 'adv-tag' }, '광고'), h('h2', {}, `${ad.emoji ?? ''} ${ad.title}`), ad.sub ? h('p', {}, ad.sub) : null,
    calm ? bar : h('div', { class: 'adv-timer' }, svg, num), say, acts(done, go)), { label: '광고', onClose: () => clearInterval(tick) });
  go.addEventListener('click', () => m.close());
  const draw = () => {
    const left = Math.max(0, Math.ceil(need - spent / 1000)), f = Math.min(1, spent / 1000 / need);
    num.textContent = String(left); arc.setAttribute('stroke-dashoffset', String(C * (1 - f))); bar.value = f;
    if (left === 0 && !ready) { ready = true; done.disabled = false; say.textContent = tr('다 봤어요. 완료를 눌러 포인트를 받아요.'); clearInterval(tick); }
    else if (!ready && left > 0 && left % 5 === 0) say.textContent = tr('{0}초 남았어요.').replace('{0}', String(left));
  };
  const run = () => { const now = performance.now(); if (!document.hidden && last) spent += now - last; last = document.hidden ? 0 : now; draw(); };
  void (async () => {
    if (!(await on('adpoints'))) { say.textContent = tr('업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.'); return; }
    try { need = (await api.raw<{ seconds: number }>('POST', '/v1/activity/ad-start', { id: ad.id })).seconds || 10; }
    catch { say.textContent = tr('업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.'); return; } // 광고는 그대로 볼 수 있다
    last = performance.now(); draw(); tick = window.setInterval(run, 250);
  })();
  done.addEventListener('click', () => void (async () => {
    done.disabled = true;
    try { paid(await api.raw<Paid>('POST', '/v1/activity/ad-done', { id: ad.id }), '광고 보기 포인트'); m.close(); onPaid?.(); }
    catch (e) { say.textContent = e instanceof Error ? e.message : tr('잠시 후 다시 시도해 주세요.'); done.disabled = false; }
  })());
}
