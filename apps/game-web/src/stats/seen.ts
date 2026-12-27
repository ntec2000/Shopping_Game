/**
 * 통계에 '봤음·눌렀음'을 알린다. 무엇을 봤는지만 보내고, 하루에 한 번만 세는 일과 내가 본 것을 빼는 일은 서버가 한다.
 * 톡방 대화는 어떤 것도 보내지 않는다. 실패해도 화면에는 아무 영향이 없다.
 */
import { api } from '../api/index.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { cameFrom, kstDay } from './calc.ts';
export { nameKey } from './calc.ts';

type Kind = 'app' | 'shop' | 'tshop' | 'ad' | 'story' | 'board';
interface Item { k: Kind; s: string; w: string; t?: string; f?: string }
const hashOf = (u: string) => { const i = u.indexOf('#'); return i < 0 ? '#/' : u.slice(i); };
let before: string | null = null, adAt = 0, queue: Item[] = [], timer = 0;
const sent = new Set<string>();
if (typeof window === 'object') {
  window.addEventListener('hashchange', (e) => { before = hashOf(e.oldURL); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) void flush(); });
}

export function seen(k: Kind, s: string, w: string, t = '') {
  if (api.mode !== 'http' || typeof location !== 'object') return;
  const key = `${kstDay(Date.now())}|${k}|${s}|${w}|${t}`; if (sent.has(key)) return; // 다시 그릴 때마다 보내지 않는다. 진짜 중복 확인은 서버가 한다
  if (t && !/^[A-Za-z0-9$_:./+=-]{1,64}$/.test(t)) return;
  sent.add(key); if (w === 'click') adAt = Date.now();
  const f = k === 'app' || k === 'ad' ? '' : Date.now() - adAt < 60_000 ? 'ad' : cameFrom(before, location.hash);
  queue.push({ k, s, w, ...(t && { t }), ...(f && { f }) });
  if (queue.length >= 30) void flush(); else timer ||= window.setTimeout(() => void flush(), 3000);
}
async function flush() {
  clearTimeout(timer); timer = 0; const items = queue.splice(0, 30); if (!items.length) return;
  await loadFeatures().catch(() => {}); if (!featureOn('stats')) return;
  await api.raw('POST', '/v1/stats/seen', { items }).catch(() => {});
  if (queue.length) timer ||= window.setTimeout(() => void flush(), 3000);
}

/** 광고가 절반 넘게 1초 동안 보이면 노출, 누르면 누름. quiet(대상 광고)는 뒤이은 가게 방문을 '광고로 옴'으로 적지 않는다(맞춰 보면 손님이 드러난다) */
export function watchAd(el: HTMLElement, id: string, quiet = false) {
  if (api.mode !== 'http' || !/^(c-[a-f0-9]{30}|slot-[a-f0-9]{32}|b-[\w-]{1,40})$/.test(id)) return;
  let wait = 0;
  const io = new IntersectionObserver(([x]) => { clearTimeout(wait); if (x?.isIntersecting) wait = window.setTimeout(() => { io.disconnect(); seen('ad', id, 'show'); }, 1000); }, { threshold: .5 });
  io.observe(el); el.addEventListener('click', () => { seen('ad', id, 'show'); seen('ad', id, 'click'); if (quiet) adAt = 0; });
}
