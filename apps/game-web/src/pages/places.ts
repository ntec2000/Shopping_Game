/** 업종 전체 화면, 세부 업종 창, 공공 자료로 만든 전통시장·동물병원 찾기, 홈의 찾기 결과 창 */
import '../lay.css';
import { BIZ_CATS, bizCat, inBiz, type BizCat } from '../menu/biz-cats.ts';
import { town, townIn } from '../ui/deal-tile.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { fmtNum, fmtWon, h, raw, set, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { findSpots, openRegion, regions, tap, type Spot } from '../ui/region-sheet.ts';
import { loadStores } from '../ui/stores.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';
import { page } from './market.ts';
import type { View } from './shops.ts';
import type { Goods } from '../talk/app/shop.ts';

const go = () => h('i', { class: 'go', 'aria-hidden': 'true' });
/** 지금 볼 수 있는 가게: 단골 가게와 공개 가게. 로그인 전이거나 못 받으면 빈 목록 */
export async function seenShops(text = ''): Promise<View[]> {
  const [s, t] = await Promise.all([import('./shops.ts'), import('../talk/session.ts')]), c = t.client; if (!c) return [];
  const mine = s.joined(c).filter((v) => !v.shop.closed), { list } = await s.findShops(c, text, '');
  return [...mine, ...list.filter((v) => !mine.some((m) => m.id === v.id))];
}
export const shopsLink = (b: BizCat, sub = '') => `#/shops?cat=${b.cat}&biz=${b.id}${sub ? `&sub=${encodeURIComponent(sub)}` : ''}`;

/** 세부 업종 창. 고르면 그 업종의 가게만 모은다. 전통시장은 시·도, 동물병원은 전국 목록으로 간다 */
export async function openBiz(id: string) {
  const b = bizCat(id); if (!b) return;
  const box = h('div', { class: 'ly-pick' }), world = h('div', { class: 'ly-world', hidden: true }, h('h3', {}, '전 세계 음식 지역'), ...WORLD.map(([n, l]) => h('div', {}, h('b', {}, n), h('div', { class: 'ly-pick' }, ...l.map((x) => h('a', { href: shopsLink(b, x) }, tr(x))))))), all = (href: string, t: string) => h('a', { class: 'is-all', href }, t);
  openModal(h('div', { class: 'ly-sheet' }, h('h2', {}, emoji3d(b.em, 26), ' ', h('span', {}, b.name), ' ', h('span', {}, '세부 업종')), h('p', { class: 'muted' }, id === 'market' ? '시·도를 고르면 전통시장을 장날과 이름으로 찾아볼 수 있어요.' : '세부 업종을 고르면 그 가게만 모아 보여 드려요.'), box, world), { label: '세부 업종' });
  set(box, h('p', { role: 'status' }, '불러오는 중'));
  const { SUBS } = await import('../menu/biz-subs.ts');
  set(box, all(shopsLink(b), '까까바톡 가게 전체'), id === 'vet' || id === 'market' ? all(`#/places?k=${id}`, id === 'vet' ? '전국 동물병원 찾기' : '전국 전통시장 찾기') : null,
    ...(SUBS[id] ?? []).map((s) => s === '전 세계' ? h('button', { type: 'button', 'aria-expanded': 'false', onclick: (e: Event) => { const b = e.currentTarget as HTMLElement; world.hidden = !world.hidden; b.setAttribute('aria-expanded', String(!world.hidden)); if (!world.hidden) world.scrollIntoView({ block: 'nearest' }); } }, '🌍 ', h('span', {}, tr(s))) : h('a', { href: id === 'market' ? `#/places?k=market&p=${encodeURIComponent(s)}` : shopsLink(b, s) }, tr(s))));
}
const WORLD: [string, string[]][] = [['동남아시아', ['베트남', '태국', '인도네시아', '필리핀', '말레이시아']], ['유럽', ['이탈리아', '프랑스', '스페인', '독일', '그리스']], ['러시아·중앙아시아', ['러시아', '우즈베키스탄', '카자흐스탄', '몽골']], ['중남미', ['멕시코', '브라질', '페루', '아르헨티나']], ['아프리카·중동', ['에티오피아', '모로코', '이집트', '튀니지', '터키', '인도']]];
/** 공공 자료에 든 곳의 수 */
const SIZE: Record<string, number> = { market: 1403, vet: 5515 };
/** 업종 전체: 세 칸 격자, 칸마다 지금 있는 가게 수 */
export const categoriesPage = (): Page => page('업종 전체', async (el) => {
  const n = new Map<string, HTMLElement>(), region = h('button', { type: 'button', class: 'ly-town' });
  const count = async () => { const l = await seenShops().catch(() => []); for (const b of BIZ_CATS) { if (SIZE[b.id]) continue; const k = l.filter((v) => inBiz(b, v.shop)).length; if (k) set(n.get(b.id)!, tr('{0}곳').replace('{0}', fmtNum(k))); } };
  const name = () => set(region, h('span', {}, '📍 ', town() ? raw(town()) : '동네 고르기'), ' ▾'); region.onclick = () => openRegion(name); name();
  set(el, h('div', { class: 'ly-nav' }, region, h('a', { href: '#/shops' }, '🏪 ', '가게 모두 보기')), h('div', { class: 'ly-cats' }, ...BIZ_CATS.map((b) => { const c = h('small', { class: 'num' }, SIZE[b.id] ? tr('{0}곳').replace('{0}', fmtNum(SIZE[b.id]!)) : '둘러보기'); n.set(b.id, c); return h('button', { type: 'button', onclick: () => void openBiz(b.id) }, emoji3d(b.em, 36), h('b', {}, b.name), c); })));
  void import('../menu/biz-subs.ts').then(({ SUBS }) => { for (const b of BIZ_CATS) if (!SIZE[b.id]) set(n.get(b.id)!, tr('세부 {0}개').replace('{0}', String(SUBS[b.id]?.length ?? 0))); void count(); });
});

/* ── 공공 자료 ── */
const SIDO = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
export interface Place { name: string; type?: string; sgg: string; tag: string; addr: string; kinds: string; tel: string; web?: string; facts: [string, string][] }
type MarketRow = [string, number, number, number, string, number, number, number, number, number];
interface MarketFile { types: string[]; days: string[]; items: string[]; hp: string[]; d: { n: string; g: string[]; r: MarketRow[] }[] }
type VetRow = [string, number, string, string, string, number, number];
const get = async <T>(f: string) => { const r = await fetch(`./places/${f}`); if (!r.ok) throw new Error(f); return await r.json() as T; };
/** 자료에 적힌 누리집 주소. http와 https만 연다 */
const webOf = (s: string) => { try { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); return s && u.hostname.includes('.') ? u.href : ''; } catch { return ''; } };
/** 번호로 줄여 둔 자료를 글로 푼다 */
export const marketsOf = (f: MarketFile, p: string): Place[] => { const d = f.d.find((x) => x.n === p); return d ? d.r.map(([name, g, t, day, addr, items, stores, year, flag, hp]) => ({ web: webOf(f.hp[hp - 1] ?? ''), name, sgg: d.g[g] ?? '', tag: t ? f.days[day] ?? '' : '매일', type: f.types[t] ?? '', addr, kinds: f.items[items] ?? '', tel: '', facts: ([['장 서는 날', f.days[day] ?? ''], ['점포 수', stores ? fmtNum(stores) : ''], ['문 연 해', year ? String(year) : ''], ['주차장', flag & 1 ? '있음' : '없음'], ['공중화장실', flag & 2 ? '있음' : '없음']] as [string, string][]).filter(([, v]) => v) })) : []; };
export const vetsOf = (f: { g: string[]; r: VetRow[] }): Place[] => f.r.map(([name, g, road, lot, tel, year]) => ({ name, sgg: f.g[g] ?? '', tag: '', addr: road || lot, kinds: '', tel, facts: year ? [['문 연 해', String(year)]] : [] }));
const SRC = { market: '자료: 소상공인시장진흥공단 전국전통시장표준데이터(2026년 11월 9일 기준). 장날은 명절과 날씨에 따라 바뀔 수 있어요.', vet: '자료: 행정안전부 동물병원 인허가 데이터(2026년 12월 27일). 문을 여는 시간은 전화로 확인해 주세요.' };
const STEP = 80;
export const placesPage = (): Page => {
  const at = new URLSearchParams(location.hash.split('?')[1] ?? ''), k = at.get('k') === 'vet' ? 'vet' as const : 'market' as const;
  return page(k === 'vet' ? '전국 동물병원' : '전국 전통시장', async (el) => {
    const home = SIDO.find((s) => townIn().startsWith(s) || town() === s); let p = SIDO.find((s) => s === at.get('p')) ?? home ?? '서울', sgg = '', day = '', max = STEP, rows: Place[] = [], turn = 0;
    const { mapLink } = await import('./shops.ts');
    const q = h('input', { class: 'inp', type: 'search', maxlength: 40, autocomplete: 'off', placeholder: '이름이나 주소로 찾기', 'aria-label': '이름이나 주소로 찾기' }), bar = h('div', { class: 'ly-pick is-row', role: 'group', 'aria-label': '시·도' }), sub = h('div', { class: 'ly-pick is-row', role: 'group', 'aria-label': '시·군·구' }), days = h('div', { class: 'ly-pick is-row', role: 'group', 'aria-label': '시장 유형' }), list = h('div', { class: 'ly-cards' }), num = h('p', { class: 'muted', role: 'status' });
    const chip = (t: string, on: boolean, f: () => void) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: f }, t);
    const draw = () => {
      const w = q.value.trim(), hit = rows.filter((x) => (!sgg || x.sgg === sgg) && (!day || x.type === day) && (!w || `${x.name} ${x.sgg} ${x.addr} ${x.kinds}`.includes(w)));
      set(bar, ...SIDO.map((s) => chip(s, s === p, () => { p = s; sgg = ''; day = ''; void load(); })));
      set(sub, chip('전체', !sgg, () => { sgg = ''; max = STEP; draw(); }), ...[...new Set(rows.map((x) => x.sgg))].sort().map((s) => chip(s, s === sgg, () => { sgg = s; max = STEP; draw(); })));
      if (k === 'market') set(days, ...['', ...new Set(rows.map((x) => x.type ?? ''))].map((v) => chip(v || '전체 유형', day === v, () => { day = v; max = STEP; draw(); })));
      num.textContent = tr('{0}곳').replace('{0}', fmtNum(hit.length));
      set(list, ...hit.slice(0, max).map((x) => h('details', { class: 'ly-place' }, h('summary', {}, h('span', { class: 'ly-place__i', 'aria-hidden': 'true' }, emoji3d(k === 'vet' ? '🐾' : '🏪', 26)), h('span', {}, h('b', {}, raw(x.name)), h('small', {}, raw(x.addr.includes(x.sgg) ? x.addr : `${x.sgg} ${x.addr}`))), x.tag ? h('i', {}, x.tag) : null),
        x.kinds ? h('div', { class: 'ly-tags', 'aria-label': '파는 것' }, ...x.kinds.split('·').map((t) => h('span', {}, t))) : null, x.facts.length ? h('dl', { class: 'sh-dl' }, ...x.facts.map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b)))) : null, h('div', { class: 'ly-two' }, x.tel ? h('a', { class: 'btn', href: `tel:${x.tel.replace(/[^\d+]/g, '')}` }, '전화하기') : null, h('a', { class: 'btn btn--line', href: mapLink(`${p} ${x.addr.includes(x.sgg) ? '' : x.sgg} ${x.addr}`.replace(/\s+/g, ' ')), target: '_blank', rel: 'noopener noreferrer' }, '지도에서 보기'), x.web ? h('a', { class: 'btn btn--line', href: x.web, target: '_blank', rel: 'noopener noreferrer' }, '홈페이지') : null))),
        hit.length ? null : h('p', { class: 'empty' }, '조건에 맞는 곳이 없어요.'), hit.length > max ? h('button', { type: 'button', class: 'btn btn--line btn--block', onclick: () => { max += STEP; draw(); } }, '더 보기') : null);
    };
    const load = async () => { const t = ++turn; max = STEP; rows = []; draw(); set(list, loading(3)); try { const got = k === 'market' ? marketsOf(await get<MarketFile>('market.json'), p) : vetsOf(await get(`vet-${SIDO.indexOf(p)}.json`)); if (t !== turn) return; rows = got; draw(); } catch { if (t === turn) set(list, retryView(load)); } };
    q.addEventListener('input', () => { max = STEP; draw(); });
    set(el, h('div', { class: 'ly' }, bar, q, k === 'market' ? days : null, sub, num, list, h('p', { class: 'muted small' }, SRC[k]))); await load();
  });
};

/* ── 홈에서 찾기 ── */
type Hit = { k: 'shop' | 'item' | 'spot'; em: string; name: string; sub: string; href?: string; go?: () => void; acts?: Act[] };
/** 찾은 것을 눌렀을 때 고르는 일: 그림, 이름, 짧은 설명, 갈 곳 */
type Act = [string, string, string, string | (() => unknown)];
export function openFind(word: string, onTown: () => void) {
  const q = h('input', { class: 'inp', type: 'search', value: word, maxlength: 40, enterkeyhint: 'search', autocomplete: 'off', 'aria-label': '가게·상품·업종 검색' }), tabs = h('div', { class: 'ly-tabs', role: 'group', 'aria-label': '찾은 것 나누기' }), out = h('div', { class: 'ly-found', 'aria-live': 'polite' });
  let tab: '' | Hit['k'] = '', hits: Hit[] = [], turn = 0, busy = false;
  const pickTown = async (s: Spot) => { const { setTown } = await import('../ui/deal-tile.ts'); setTown(s.name, s.wide); m.close(); onTown(); };
  /** 찾은 것 하나를 고르면 할 수 있는 일을 차례로 보여 준다. 첫 단추가 가장 많이 쓰는 일 */
  let chosen: Hit | null = null;
  const menu = (x: Hit) => h('div', { class: 'ly-acts' }, h('button', { type: 'button', class: 'ly-all', onclick: () => { chosen = null; draw(); } }, '← ', h('span', {}, '검색 목록으로 돌아가기')), h('p', {}, h('b', {}, raw(x.name)), h('small', {}, raw(x.sub))),
    ...x.acts!.map(([em, t, d, to], i) => { const kids = [h('span', { 'aria-hidden': 'true' }, emoji3d(em, 24)), h('span', {}, h('b', {}, t), h('small', {}, d)), go()], cls = i ? 'btn btn--line' : 'btn'; return typeof to === 'string' ? h('a', { class: cls, href: to }, ...kids) : h('button', { type: 'button', class: cls, onclick: tap(async () => { await to(); }) }, ...kids); }));
  const draw = () => {
    tabs.hidden = !!chosen; if (chosen) { set(out, menu(chosen)); return; }
    set(tabs, ...([['', '전체'], ['shop', '매장'], ['item', '상품'], ['spot', '지역']] as const).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k; draw(); } }, t, ' ', h('small', { class: 'num' }, fmtNum(hits.filter((x) => !k || x.k === k).length)))));
    const l = hits.filter((x) => !tab || x.k === tab).slice(0, 80);
    set(out, busy ? h('p', { role: 'status' }, '찾고 있어요.') : null, ...l.map((x) => { const inside = [h('span', { class: 'ly-place__i', 'aria-hidden': 'true' }, emoji3d(x.em, 24)), h('span', {}, h('b', {}, raw(x.name)), h('small', {}, raw(x.sub))), go()]; return x.acts ? h('button', { type: 'button', onclick: () => { chosen = x; draw(); m.box.scrollTo(0, 0); } }, ...inside) : x.href ? h('a', { href: x.href }, ...inside) : h('button', { type: 'button', onclick: () => x.go?.() }, ...inside); }), l.length || busy ? null : h('p', { class: 'empty' }, '찾는 것이 없어요. 짧은 말로 다시 찾아보세요.'));
  };
  const spotActs = (s: Spot): Act[] => [['📍', '내 동네 설정', '홈과 가게가 이 동네로 바뀌어요', () => pickTown(s)], ['🏪', '가게 모아보기', '이 동네의 가게를 봐요', async () => { await pickTown(s); location.hash = '#/nearby'; }], ['🛒', '특가 상품 보기', '가게가 올린 특가를 봐요', async () => { await pickTown(s); location.hash = '#/shops'; }], ['🤝', '공동구매 · 모임', '이웃과 함께 사고 만나요', async () => { await pickTown(s); location.hash = '#/club'; }]];
  const run = async () => {
    const w = q.value.trim().toLowerCase(), t = ++turn; chosen = null; if (!w) { hits = []; busy = false; draw(); return; } busy = true; hits = []; draw();
    const has = (s: string) => s.toLowerCase().includes(w), { SUBS } = await import('../menu/biz-subs.ts');
    const kinds = BIZ_CATS.flatMap((b): Hit[] => { const s = (SUBS[b.id] ?? []).filter(has); return has(b.name) || s.length ? [{ k: 'shop', em: b.em, name: tr(b.name), sub: s.slice(0, 3).join(', ') || tr('업종'), go: () => { m.close(); void openBiz(b.id); } }] : []; });
    const put = (l: Hit[]) => { if (t !== turn) return; hits = [...hits, ...l]; draw(); }; put(kinds);
    await Promise.all([
      seenShops().then(async (all) => { const s = await import('./shops.ts'), c = (await import('../talk/session.ts')).client!, { shopHref } = s, talk = async (v: View) => { const id = (await s.shopRoom(c, v)).id; m.close(); location.hash = (await import('../talk/session.ts')).roomHref(id); };
        const shopActs = (v: View): Act[] => [['💬', '매장 톡 열기', '사장님에게 바로 물어봐요', () => talk(v)], ['🏪', '가게 상세 · 위치 보기', '상품, 시간, 길찾기', shopHref(v.id)], ['📅', '방문 예약하기', '상품을 골라 예약해요', shopHref(v.id)], ...(v.room ? [] : [['⭐', '단골 가게 등록', '특가 알림을 받아요', () => s.follow(c, v.id)] as Act])];
        const itemActs = (v: View, g: Goods): Act[] => [['🛒', '주문표에서 바로 담기', '가게 상품에서 골라 주문해요', shopHref(v.id)], ['💬', '매장 톡으로 문의하기', '이 상품 카드를 함께 보내요', async () => { await s.askOwner(c, v, g); m.close(); }], ['🎁', '특가 더 보기', '지금 열린 특가를 모아 봐요', '#/shops'], ...(v.room ? [] : [['❤️', '이 가게 단골 되기', '상품 소식과 특가를 받아요', () => s.follow(c, v.id)] as Act])];
        put(all.flatMap((v): Hit[] => [...(has(`${v.name} ${v.shop.about} ${v.shop.area}`) ? [{ k: 'shop' as const, em: '🏪', name: v.name, sub: v.shop.area, acts: shopActs(v) }] : []), ...v.shop.goods.filter((g) => g.st !== 'hidden' && has(g.name)).map((g) => ({ k: 'item' as const, em: '🛍️', name: g.name, sub: `${v.name} · ${fmtWon(g.price)}`, acts: itemActs(v, g) }))])); }, () => {}),
      loadStores().then(({ stores }) => put(stores.flatMap((s): Hit[] => [...(has(`${s.name} ${s.type} ${s.address ?? ''}`) ? [{ k: 'shop' as const, em: '🏪', name: s.name, sub: s.type, href: `#/store/${encodeURIComponent(s.id)}` }] : []), ...s.items.filter((i) => has(i.name)).map((i) => ({ k: 'item' as const, em: i.emoji || '🛍️', name: i.name, sub: `${s.name} · ${fmtWon(i.price)}`, href: `#/store/${encodeURIComponent(s.id)}` }))])), () => {}),
      regions().then((R) => put(findSpots(R, w, 40).map((s) => ({ k: 'spot' as const, em: '📍', name: s.name, sub: s.wide === s.name ? '' : s.wide, acts: spotActs(s) }))), () => {}),
    ]);
    if (t === turn) { busy = false; draw(); }
  };
  const f = h('form', { class: 'ly-find', role: 'search' }, q, h('button', { type: 'submit', class: 'btn' }, '검색')); f.addEventListener('submit', (e) => { e.preventDefault(); void run(); });
  const m = openModal(h('div', { class: 'ly-sheet' }, h('h2', {}, '찾은 것'), f, tabs, out), { label: '찾은 것' }); void run();
}

