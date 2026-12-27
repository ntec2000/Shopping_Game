/** 가게 톡에 더한 화면: 자동 견적, 오늘 서는 곳, 전문가 소개와 단가표, 공동구매에 참여한 사람들과 그 단톡방 */
import '../club.css';
import '../shops.css';
import { fmtNum, fmtWon, h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { dialog, field, ownerOf, photos, uploadPhotos } from '../pages/club.ts';
import { digits, labeled, needAdult, now, WEEK, type View } from '../pages/shops.ts';
import { dayTime, parseGoods, quietNow, readQuiet, SHOP, SHOP_DEAL, SHOP_IN, readShop, type Deal, type Shop } from './app/shop.ts';
import { AUTOQ_DAY, autoQuote, faqHit, newPro, newStop, stopNow } from './app/shop-plus.ts';
import { kitError } from './kit/errors.ts';
import { kindOf, sharedOf, stateOf, type MatrixClient, type Room } from './matrix.ts';
import { avatar, roomHref, txnId } from './session.ts';
import { answerBox } from './shop-list.ts';
import { allOrders, forInput, numOf, putOrder, sayOrder, whenText } from './shop-order.ts';

/* ── 자동 견적: 사장님 앱이 열려 있을 때 ── */
const tried = new Set<string>();
export async function runAutoQuotes(c: MatrixClient): Promise<void> {
  const me = c.session.userId, shops = new Map([...c.rooms.values()].flatMap((r) => { const s = !r.invite && kindOf(r) === 'shop' && ownerOf(r) === me ? readShop(stateOf(r, SHOP)) : null; return s?.autoq ? [[r.id, s] as const] : []; })); if (!shops.size) return;
  for (const r of c.rooms.values()) if (r.invite && !r.encrypted && (!r.title && !kindOf(r) || kindOf(r) === 'shopchat')) await c.join(r.id).catch(() => {}); // 처음 요청한 손님의 1:1 대화를 받아야 요청이 보인다. 사장님이 켤 때 알린다
  for (const o of allOrders(c)) {
    const s = shops.get(o.mine.shop); if (!s || o.who === me || o.mine.order !== 'ask' || o.state !== 'asked' || o.theirs || tried.has(o.id)) continue; tried.add(o.id);
    const q = autoQuote(s, o.mine, Date.now()); if (!q) continue;
    const day = `kkb-autoq-${new Date().toDateString()}`, n = Number(localStorage.getItem(day)) || 0; if (n >= AUTOQ_DAY) return; localStorage.setItem(day, String(n + 1));
    await putOrder(c, o.r, o.id, q); await sayOrder(c, o.r, `🧾 ${o.mine.title}\n${tr('견적')} ${fmtWon(q.price)}`, { id: o.id, who: o.who });
  }
}

/* ── 푸드트럭: 오늘 서는 곳 ── */
export const stopLine = (s: Shop, t = Date.now()) => { const x = stopNow(s, t); return x ? h('p', { class: 'sh-stop' }, h('b', {}, x.from <= t ? '지금 여기 있어요' : '여기에 설 거예요'), raw(` ${x.place} · ${whenText(x.from)} ~ ${new Date(x.until).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })}`)) : null; };
export function stopForm(c: MatrixClient, id: string) {
  const v = now(c, id), old = stopNow(v.shop, Date.now()), place = field('', 60), at = (ms: number) => h('input', { class: 'inp', type: 'datetime-local', value: forInput(ms) }), from = at(old?.from ?? Date.now()), until = at(old?.until ?? Date.now() + 5 * 3_600_000), off = h('input', { type: 'checkbox' }); place.value = old?.place ?? '';
  dialog('오늘 서는 곳 알리기', [labeled('어디에 서나요? (예: 가산디지털단지역 5번 출구)', place), labeled('시작', from), labeled('끝', until), ...(old ? [h('label', {}, off, '오늘은 접을게요 (알림 없이 지우기)')] : []), h('p', { class: 'muted' }, '단골에게 알림이 가요. 밤 9시부터 아침 8시까지는 알림 없이 가게 화면에만 올라가요. 알림은 하루 3번까지예요.')], async () => {
    needAdult(c, '가게는 19세 이상만 열 수 있어요.'); const x = now(c, id), t = Date.now();
    if (off.checked) { const { stop: _, ...rest } = x.shop; await c.setState(id, SHOP, rest); toast('서는 곳을 지웠어요.'); return; }
    const stop = newStop(place.value, new Date(from.value).getTime(), new Date(until.value).getTime(), t); await c.setState(id, SHOP, { ...x.shop, stop });
    const sent = x.room!.msgs.filter((m) => !m.deleted && m.ts > t - 86_400_000 && m.content?.[SHOP_DEAL]).length;
    if (!dayTime(t) || sent >= 3) { toast('가게 화면에 올렸어요. 알림은 보내지 않았어요.'); return; }
    await c.event(id, 'm.room.message', { msgtype: 'm.text', body: `(광고) ${x.name}\n📍 ${stop.place}\n${whenText(stop.from)} ~ ${whenText(stop.until)}`, [SHOP_DEAL]: { id: `stop${t}` } }, txnId()); toast('단골에게 알렸어요.');
  });
}

/* ── 한가한 시간 할인 ── */
export function quietForm(c: MatrixClient, id: string) {
  const q = now(c, id).shop.quiet, at = (v: string) => h('input', { class: 'inp', type: 'time', value: v }) as HTMLInputElement, from = at(q?.from ?? '14:00'), to = at(q?.to ?? '17:00');
  const off = digits(2, String(q?.off ?? 10)), days = WEEK.map((_, i) => h('input', { type: 'checkbox', checked: q ? q.days.includes(i) : i >= 1 && i <= 5 }) as HTMLInputElement), stop = h('input', { type: 'checkbox' }) as HTMLInputElement;
  dialog('한가한 시간 할인', [h('p', { class: 'muted' }, '손님이 적은 시간에 방문·포장 손님에게 할인해 줘요. 가게 화면에 보이고, 계산은 매장에서 해요.'), h('div', { class: 'sh-two' }, labeled('시작', from), labeled('끝', to)), labeled('할인 (%, 5~50)', off),
    h('fieldset', { class: 'sh-set' }, h('legend', {}, '요일'), h('div', { class: 'sh-days' }, ...days.map((d, i) => h('label', {}, d, WEEK[i]!)))), ...(q ? [h('label', {}, stop, '할인 그만하기')] : [])], async () => {
    needAdult(c, '가게는 19세 이상만 열 수 있어요.'); const x = now(c, id).shop;
    if (stop.checked) { const { quiet: _, ...rest } = x; await c.setState(id, SHOP, rest); toast('할인을 그만했어요.'); return; }
    const quiet = readQuiet({ from: from.value, to: to.value, off: numOf(off), days: days.flatMap((d, i) => d.checked ? [i] : []) });
    if (!quiet) throw kitError('invalid', '시작이 끝보다 앞이어야 하고, 할인은 5~50%, 요일은 하루 이상 골라 주세요.');
    await c.setState(id, SHOP, { ...x, quiet }); toast('저장했어요.');
  }, '저장');
}
/** 가게 화면 줄: 지금 할인 중이면 앞에 표시 */
export function quietLine(s: Pick<Shop, 'quiet' | 'closed'>) {
  const q = s.quiet; if (!q || s.closed) return null; const live = quietNow(q, Date.now());
  return h('p', { class: `sh-quiet${live ? ' is-live' : ''}` }, h('b', {}, live ? tr('지금 {0}% 할인 중').replace('{0}', String(q.off)) : tr('한가한 시간 {0}% 할인').replace('{0}', String(q.off))),
    raw(` ${q.days.map((d) => tr(WEEK[d]!)).join('·')} ${q.from}~${q.to} · `), h('span', {}, '방문·포장, 매장에서 계산'));
}

/* ── 전문가 소개와 단가표 ── */
export function proForm(c: MatrixClient, id: string) {
  const v = now(c, id), p = v.shop.pro, years = digits(2, String(p?.years ?? 0)), pic = (label: string) => h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, 'aria-label': label }), works = pic('작업 사진'), certs = pic('자격증 사진'), wipe = h('input', { type: 'checkbox' }), rates = field('한 줄에 하나, 예: 벽걸이 에어컨 청소 60000', 2000, true), autoq = h('input', { type: 'checkbox', checked: !!v.shop.autoq }), auto = h('input', { type: 'checkbox', checked: !!v.shop.auto });
  rates.value = (v.shop.rates ?? []).map((r) => `${r.name} ${r.price}`).join('\n');
  dialog('소개·단가표·자동 답', [labeled('경력 (년)', years), labeled('작업 사진 더하기 (모두 8장까지)', works), labeled('자격증 사진 더하기 (모두 3장까지, 주민등록번호와 주소는 가려 주세요)', certs), ...(p && (p.works.length || p.certs.length) ? [h('label', {}, wipe, '올린 사진을 모두 지우고 새로 올릴게요')] : []), labeled('단가표', rates),
    h('label', {}, autoq, '날짜가 있고 단가표에 맞는 요청에는 견적을 바로 보낼게요'), h('p', { class: 'muted' }, '내 앱이 열려 있을 때 보내요. 처음 말을 건 사람의 1:1 대화도 저절로 받고, 손님이 그 견적을 고르면 예약이 바로 확정돼요.'), h('label', {}, auto, '손님이 물으면 자주 묻는 질문에서 바로 답할게요'), h('p', { class: 'muted' }, '단골 손님과의 1:1 대화와 문의에서 보여요.')], async () => {
    needAdult(c, '가게는 19세 이상만 열 수 있어요.'); const x = now(c, id), r = x.room!, list = parseGoods(rates.value), had = wipe.checked ? { works: [], certs: [] } : { works: x.shop.pro?.works ?? [], certs: x.shop.pro?.certs ?? [] };
    if (autoq.checked && !list.length) throw kitError('required', '자동으로 보내려면 단가표를 먼저 적어 주세요.'); if (auto.checked && !x.shop.faq.length) throw kitError('required', '자동으로 답하려면 가게 정보에서 자주 묻는 질문을 먼저 적어 주세요.');
    if (had.works.length + (works.files?.length ?? 0) > 8 || had.certs.length + (certs.files?.length ?? 0) > 3) throw kitError('limit', '작업 사진은 8장, 자격증 사진은 3장까지예요.');
    const pro = newPro(numOf(years), [...had.works, ...await uploadPhotos(c, r, works)], [...had.certs, ...await uploadPhotos(c, r, certs)]), { rates: _r, autoq: _q, auto: _a, ...rest } = now(c, id).shop;
    await c.setState(id, SHOP, { ...rest, pro, ...(list.length && { rates: list }), ...(autoq.checked && { autoq: true }), ...(auto.checked && { auto: true }) }); toast('저장했어요.');
  });
}
export function proBox(c: MatrixClient, s: Shop, done: number): HTMLElement | null {
  const p = s.pro; if (!p && !s.rates?.length && !done) return null;
  return h('section', { class: 'sh' }, h('h2', {}, '소개와 단가'), h('p', { class: 'sh-facts' }, p?.years ? h('span', {}, `경력 ${p.years}년`) : null, done ? h('span', {}, tr('이용 완료 {0}건').replace('{0}', done >= 1000 ? '1,000+' : fmtNum(done))) : null),
    p?.works.length ? h('div', { class: 'sh-pics' }, photos(c, p.works)) : null, s.rates?.length ? h('ul', { class: 'sh-items' }, ...s.rates.map((r) => h('li', {}, h('span', {}, raw(r.name)), h('span', {}), h('b', { class: 'num' }, fmtWon(r.price))))) : null, s.rates?.length ? h('p', { class: 'muted' }, '기본 단가예요. 실제 금액은 견적으로 확인하세요.') : null,
    p?.certs.length ? h('details', { class: 'sh-who' }, h('summary', {}, '자격증 사진'), h('p', { class: 'muted' }, '가게가 올린 사진이에요. 까까바톡이 확인한 것은 아니에요.'), h('div', { class: 'sh-pics' }, photos(c, p.certs))) : null);
}

/* ── 공동구매 ── */
const inDeal = (r: Room, deal: string) => sharedOf(r, SHOP_IN).filter((e) => e.state_key === deal && r.members[e.sender]?.membership === 'join').map((e) => e.sender);
export function dealFaces(r: Room, deal: string): HTMLElement | null {
  const l = inDeal(r, deal); return l.length ? h('div', { class: 'sh-faces', role: 'img', 'aria-label': tr('{0}명 참여').replace('{0}', String(l.length)) }, ...l.slice(0, 7).map((u) => avatar(r.members[u]!.name, r.members[u]!.avatar, u)), l.length > 7 ? h('small', { class: 'num' }, `+${l.length - 7}`) : null) : null;
}
/** 참여자 단톡방: 가게가 초대하고, 들어올지는 손님이 정한다. 이미 만든 방이면 새로 참여한 사람만 부른다 */
export async function dealRoom(c: MatrixClient, v: View, d: Deal) {
  const r = v.room!, people = inDeal(r, d.id).filter((u) => u !== c.session.userId); if (!people.length) throw kitError('required', '아직 참여한 사람이 없어요.');
  const name = `${d.title} · ${tr('공동구매')}`.slice(0, 50), had = [...c.rooms.values()].find((x) => x.title === name && ownerOf(x) === c.session.userId && !x.invite);
  if (had) { for (const u of people) if (!had.members[u]) await c.call('POST', `/rooms/${encodeURIComponent(had.id)}/invite`, { user_id: u }); location.hash = roomHref(had.id); return; }
  const id = await c.openGroup(name, people); await c.seen(id); toast('참여한 사람을 초대했어요.'); location.hash = roomHref(id);
}

/** 문의를 쓰는 동안 맞는 답을 바로 보여 준다 */
export function liveAnswer(s: Shop, name: string, text: HTMLTextAreaElement): HTMLElement { const box = h('div', { role: 'status' }); text.addEventListener('input', () => { const f = s.auto ? faqHit(s.faq, text.value) : null; set(box, f ? answerBox({ name, f }) : null); }); return box; }
