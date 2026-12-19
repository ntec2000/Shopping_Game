import { icBasket, icEye, icPriceDown, icStore, icUpDown } from '../ui/icons.ts';
import { storeExtras } from '../market/widgets.ts';
import { storeInfoList } from '../ui/storecard.ts';
import { api, type CardItem, type Store, type StoreCatalog, type StoreItem } from '../api/index.ts';
import { fmtWon, h, set, tr } from '../ui/dom.ts';
import { chipBar } from '../ui/chipbar.ts';
import { photoFan } from '../ui/fan.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView, exTag } from './common.ts';
import { QUIZ_GAMES } from './quiz.ts';
import { featureOn } from '../ui/features.ts';
import { stampBox } from './extras.ts';
import { orderSection } from './orders.ts';
import { TALK } from '../talk/flag.ts';

let cache: Promise<StoreCatalog> | null = null;
export const loadStores = () => (cache ??= api.stores().catch((e) => { cache = null; throw e; }));
export const resetStores = () => { cache = null; };

/** 상품 그림: AI 생성 사진이 있으면 사진, 없으면 매장 색으로 만든 일러스트 카드 */
export function productArt(item: StoreItem | CardItem, hue: number, cls = 'art') {
  if (item.img) return h('img', { class: cls, src: item.img.startsWith('data:image/') ? item.img : `./${item.img}`, alt: item.name, loading: 'lazy', decoding: 'async', draggable: 'false' });
  const el = h('div', { class: `${cls} art--drawn`, role: 'img', 'aria-label': item.name }, item.emoji ? h('i', { 'aria-hidden': 'true' }, item.emoji) : null, h('span', {}, item.name));
  el.style.setProperty('--hue', String(hue));
  return el;
}

/** 1분 게임 아이콘: 글자 기호 대신 뜻이 보이는 선 아이콘 */
const EASY_ICON: Record<string, () => SVGElement> = { hilo: icUpDown, cheapest: icPriceDown, whichstore: icStore, budget: icBasket, flash: icEye };

export const GAMES = [
  { href: '#/memory', name: '카드 뒤집기', desc: '같은 상품 카드 두 장을 찾아요', badge: '최대 400P', tone: 'mint' },
  { href: '#/shoot', name: '상품 격파', desc: '떨어지는 상품을 30초 동안 터뜨려요', badge: '최대 400P', tone: 'purple' },
  { href: '#/quiz', name: '가격 맞히기', desc: '매장 상품 가격을 4지선다로 맞혀요', badge: '300P', tone: 'line' },
  { href: '#/game', name: '경매 할인', desc: '깎이는 가격이 입찰가와 맞으면 낙찰', badge: '낙찰 1,500P', tone: 'ink' },
] as const;

export function playHubPage(): Page {
  const el = h('div', {});
  async function load() {
    set(el, loading(3));
    try {
      const [cat, st] = await Promise.all([loadStores(), featureOn('mini') ? api.miniStatus().catch(() => null) : null]); // 미니게임을 꺼도 허브는 보인다
      const left = (n?: { rewardedToday: number; dailyLimit: number }) => n ? `오늘 보상 ${Math.max(0, n.dailyLimit - n.rewardedToday)}번 남음` : null;
      // 화면 맨 위 '바로 시작': 오늘 보상이 남은 첫 게임
      const picks = [['#/memory', st?.memory], ['#/shoot', st?.shoot], ['#/quiz', st?.quiz]] as const;
      const pickHref = picks.find(([, n]) => !n || n.rewardedToday < n.dailyLimit)?.[0] ?? '#/memory';
      const pick = GAMES.find((g) => g.href === pickHref)!;
      const pickLeft = left(picks.find(([hr]) => hr === pickHref)?.[1]);
      const quick = h('section', { class: 'quick', 'aria-labelledby': 'quick-h' },
        h('p', { class: 'quick__kicker' }, '지금 바로 할 수 있어요'),
        h('h2', { class: 'quick__name', id: 'quick-h' }, pick.name),
        h('p', { class: 'quick__desc' }, pick.desc),
        h('p', { class: 'quick__meta num' }, h('b', {}, pick.badge), pickLeft ? ` · ${pickLeft}` : null, exTag('예시 보상')),
        h('a', { class: 'btn btn--block', href: pick.href, role: 'button' }, '바로 시작'));
      set(el,
        quick,
        h('section', { class: 'sheet', 'aria-labelledby': 'pg' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'pg' }, '포인트 게임'), exTag('예시 보상')),
          h('div', { class: 'games games--list' },
          ...GAMES.map((g) => h('a', { class: `game game--${g.tone}`, href: g.href },
            h('p', { class: 'game__name' }, g.name),
            h('span', { class: 'game__badge num' }, g.badge),
            h('p', { class: 'game__desc' }, g.desc),
            g.href === '#/memory' ? h('p', { class: 'game__left num' }, left(st?.memory)) : g.href === '#/shoot' ? h('p', { class: 'game__left num' }, left(st?.shoot)) : g.href === '#/quiz' ? h('p', { class: 'game__left num' }, left(st?.quiz)) : null)))),
        st && h('section', { class: 'sheet', 'aria-labelledby': 'ez' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'ez' }, '1분 게임'), h('span', { class: 'muted num' }, `성공하면 각 ${st.easy[0]?.reward ?? 5}P`, exTag())),
          h('div', { class: 'easy' }, ...st.easy.map((e, i) => {
            const a = h('a', { class: `easy__tile${e.rewardedToday >= e.dailyLimit ? ' is-done' : ''}`, href: `#/easy/${e.kind}`, style: `--i:${i}` },
              h('span', { class: 'easy__icon', 'aria-hidden': 'true' }, (EASY_ICON[e.kind] ?? icUpDown)()),
              h('b', {}, QUIZ_GAMES[e.kind].name),
              h('small', {}, e.rewardedToday >= e.dailyLimit ? '오늘 완료' : `+${e.reward}P`));
            return a;
          }))),
        h('a', { class: 'tv-banner tv-banner--arc', href: '#/arcade' }, h('span', { 'aria-hidden': 'true' }, '🎮'),
          h('span', {}, h('b', {}, '무료 게임 15종'), h('small', {}, '상자 쌓기·숫자 합치기·미로·두더지… 포인트 없이 마음껏'))),
        h('section', { class: 'sheet', 'aria-labelledby': 'fun' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'fun' }, '오늘의 즐길거리'), h('span', { class: 'muted' }, '하루 한 번 무료', exTag('예시 보상'))),
          h('div', { class: 'funrow' },
            h('a', { class: 'funrow__tile', href: '#/roulette' }, h('span', { 'aria-hidden': 'true' }, '🎡'), h('b', {}, '매장 룰렛'), h('small', {}, '최대 1,000P')),
            h('a', { class: 'funrow__tile', href: '#/roulette' }, h('span', { 'aria-hidden': 'true' }, '🎁'), h('b', {}, '선물 상자'), h('small', {}, '10~1,000P')),
            h('a', { class: 'funrow__tile', href: '#/jackpot' }, h('span', { 'aria-hidden': 'true' }, '🎰'), h('b', {}, '매장 잭팟'), h('small', {}, '하루 5번')),
            h('a', { class: 'funrow__tile', href: '#/fortune' }, h('span', { 'aria-hidden': 'true' }, '🔮'), h('b', {}, '오늘의 운세'), h('small', {}, '음식 추천 +100P'))),
          h('div', { class: 'funrow' },
            h('a', { class: 'funrow__tile', href: '#/trivia/ent' }, h('span', { 'aria-hidden': 'true' }, '🎬'), h('b', {}, '연예 상식'), h('small', {}, '영화·드라마·K팝')),
            h('a', { class: 'funrow__tile', href: '#/trivia/flag' }, h('span', { 'aria-hidden': 'true' }, '🚩'), h('b', {}, '국기 퀴즈'), h('small', {}, '135나라')),
            h('a', { class: 'funrow__tile', href: '#/trivia/person' }, h('span', { 'aria-hidden': 'true' }, '🖼️'), h('b', {}, '인물 사진'), h('small', {}, '역사 속 인물')),
            h('a', { class: 'funrow__tile', href: '#/trivia' }, h('span', { 'aria-hidden': 'true' }, '📚'), h('b', {}, '전체 퀴즈'), h('small', {}, '7만 문제'))),
          h('div', { class: 'funrow' },
            h('a', { class: 'funrow__tile', href: '#/lotto' }, h('span', { 'aria-hidden': 'true' }, '🍀'), h('b', {}, '행운 번호'), h('small', {}, '재미용 6/45')),
            h('a', { class: 'funrow__tile', href: '#/farm' }, h('span', { 'aria-hidden': 'true' }, '🌱'), h('b', {}, '까까 텃밭'), h('small', {}, '키우면 할인권')),
            h('a', { class: 'funrow__tile', href: '#/raffle' }, h('span', { 'aria-hidden': 'true' }, '🎟️'), h('b', {}, '주간 응모'), h('small', {}, '일요일 추첨')),
            h('a', { class: 'funrow__tile', href: '#/interests' }, h('span', { 'aria-hidden': 'true' }, '🎯'), h('b', {}, '내 관심사'), h('small', {}, '맞춤 추천')),
            h('a', { class: 'funrow__tile', href: '#/events' }, h('span', { 'aria-hidden': 'true' }, '🎭'), h('b', {}, '공연·행사'), h('small', {}, '전국 이번 주')),
            h('a', { class: 'funrow__tile', href: '#/missions' }, h('span', { 'aria-hidden': 'true' }, '✅'), h('b', {}, '오늘의 미션'), h('small', {}, '3개 하면 +300P')),
            h('a', { class: 'funrow__tile', href: '#/health' }, h('span', { 'aria-hidden': 'true' }, '💪'), h('b', {}, '건강 체크'), h('small', {}, '걷기·물·명상')),
            h('a', { class: 'funrow__tile', href: '#/ranking' }, h('span', { 'aria-hidden': 'true' }, '🏆'), h('b', {}, '주간 랭킹'), h('small', {}, 'TOP 10')))),
        h('a', { class: 'tv-banner', href: '#/trivia' }, h('span', { 'aria-hidden': 'true' }, '🧠'),
          h('span', {}, h('b', {}, '상식 퀴즈 49분야 · 7만 문제'), h('small', {}, '역사·여행·수도·국기·신조어… 맞힐 때마다 20P'))),
        h('section', { class: 'sheet', 'aria-labelledby': 'st' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'st' }, `동네 매장 ${cat.stores.length}곳`), h('a', { class: 'link', href: '#/stores' }, '모두 보기')),
          h('div', { class: 'strip' }, ...cat.stores.map((s) => storeChip(s)))),
        h('p', { class: 'notice' }, cat.notice));
    } catch { set(el, retryView(load)); }
  }
  void load();
  return { el, title: '게임' };
}

function storeChip(s: Store) {
  const first = s.items[0]!;
  return h('a', { class: 'store-chip', href: `#/store/${s.id}` }, productArt(first, s.hue, 'store-chip__art'), h('span', {}, s.name), h('small', {}, s.type));
}

export function storesPage(): Page {
  const el = h('div', {});
  const page: Page = { el, title: '동네 매장' };
  async function load() {
    set(el, loading(4));
    try {
      const cat = await loadStores();
      const types = [...new Set(cat.stores.map((s) => s.type))];
      const secId = (t: string) => `type-${types.indexOf(t)}`;
      const bar = chipBar(types.map((t) => ({ id: secId(t), label: t, count: cat.stores.filter((s) => s.type === t).length })), '업종 바로 가기');
      const search = h('input', { class: 'inp store-search', type: 'search', 'aria-label': '매장과 상품 검색', placeholder: '매장이나 상품을 찾아보세요', autocomplete: 'off' });
      const status = h('p', { class: 'muted', role: 'status', hidden: true });
      const sections = types.map((t) => {
        const matches = cat.stores.filter((s) => s.type === t).map((s) => ({ store: s, link: h('a', { class: 'lot', href: `#/store/${s.id}` },
          productArt(s.items[0]!, s.hue, 'thumb thumb--art'),
          h('div', {}, h('p', { class: 'lot__name' }, s.name), h('p', { class: 'lot__price' }, `메뉴 ${s.items.length}개`)),
          h('span', { class: 'btn btn--ghost', 'aria-hidden': 'true' }, '보기')) }));
        return { matches, section: h('section', { class: 'sheet', id: secId(t), 'aria-label': t }, h('div', { class: 'sheet__head' }, h('h2', {}, t)), ...matches.map((m) => m.link)) };
      });
      search.addEventListener('input', () => {
        const q = search.value.trim().toLocaleLowerCase('ko'); let count = 0;
        for (const group of sections) {
          let groupCount = 0;
          for (const { store, link } of group.matches) {
            const found = !q || [store.name, store.type, ...store.items.map((item) => item.name)].some((v) => v.toLocaleLowerCase('ko').includes(q));
            link.hidden = !found; if (found) { groupCount++; count++; }
          }
          group.section.hidden = groupCount === 0;
        }
        bar.el.hidden = !!q; status.hidden = !q; status.textContent = tr(count ? `매장 ${count}곳을 찾았어요.` : '찾는 매장이 없어요.');
      });
      const asked = (new URLSearchParams(location.hash.split('?')[1] ?? '').get('q') ?? '').slice(0, 40); // 쇼핑 첫 화면 찾기 칸에서 온 말
      if (asked) { search.value = asked; search.dispatchEvent(new Event('input')); }
      const ai = h('div', {});
      if (TALK && featureOn('assistant')) void import('../talk/finder.ts').then((x) => { const f = x.finder(cat.stores); if (f) ai.append(f); });
      set(el, ai, search, status, bar.el,
        ...sections.map((group) => group.section),
        h('p', { class: 'notice' }, cat.notice));
      bar.watch(); page.dispose = bar.dispose;
    } catch { set(el, retryView(load)); }
  }
  void load();
  return page;
}

export function storePage(id: string): Page {
  const el = h('div', {});
  const page: Page = { el, title: '매장' };
  async function load() {
    set(el, loading(3));
    try {
      const s = (await loadStores()).stores.find((x) => x.id === id);
      if (!s) { set(el, h('div', { class: 'empty' }, h('h2', {}, '없는 매장이에요'), h('a', { class: 'btn', href: '#/stores' }, '매장 목록'))); return; }
      document.querySelector('.topbar__title')?.replaceChildren(s.name);
      const stampSlot = h('div', {});
      const stampLoad = () => { if (featureOn('stamps')) api.stamps().then((v) => stampSlot.replaceChildren(h('h3', { class: 'stp__t' }, '⭐ 단골 스탬프'), stampBox(s.id, v, stampLoad)), () => {}); };
      stampLoad();
      const clipButton = featureOn('goals') && (s.registered || api.mode === 'mock') ? (await import('./goals.ts')).clipButton : null;
      const order = featureOn('mall') && (s.registered || api.mode === 'mock') ? orderSection(s, () => { resetStores(); void load(); }) : null;
      const bar = chipBar([{ id: 'st-menu', label: '메뉴', count: s.items.length }, ...(order ? [{ id: 'st-order', label: '주문' }] : []), { id: 'st-game', label: '게임' }, { id: 'st-info', label: '매장 정보' }], '매장 안내 바로 가기');
      set(el,
        h('section', { class: 'sheet store-hero' },
          photoFan(s.items.map((i) => ({ art: () => productArt(i, s.hue, 'fan__art'), caption: i.name, sub: fmtWon(i.price) })), `${s.name} 상품 사진`),
          h('div', { class: 'sheet__head' }, h('h2', {}, s.name), h('span', { class: 'tag' }, s.type)),
          s.slogan ? h('p', { class: 'spc__slogan' }, s.slogan) : null,
          s.promo ? h('p', { class: 'spc__promo' }, h('b', {}, '이벤트'), ' ', s.promo) : null),
        bar.el,
        h('section', { class: 'sheet', id: 'st-menu', 'aria-label': '메뉴' },
          h('div', { class: 'sheet__head' }, h('h2', {}, '메뉴')),
          h('ul', { class: 'menu' }, ...s.items.map((i) => h('li', {}, productArt(i, s.hue, 'menu__art'), h('p', { class: 'menu__name' }, i.name), h('p', { class: 'menu__price num' }, fmtWon(i.price)), order?.stepper(i.id, i.name), clipButton?.(i.id, i.name))))),
        order?.el,
        h('section', { class: 'sheet', id: 'st-game', 'aria-label': '게임' },
          h('div', { class: 'sheet__head' }, h('h2', {}, '이 매장 상품으로 게임')),
          h('div', { class: 'cta-row' },
            h('a', { class: 'btn btn--mint btn--block', href: `#/memory?store=${s.id}`, role: 'button' }, '카드 뒤집기'),
            h('a', { class: 'btn btn--block', href: `#/shoot?store=${s.id}`, role: 'button' }, '상품 격파'))),
        h('section', { class: 'sheet', id: 'st-info', 'aria-label': '매장 정보' },
          h('div', { class: 'sheet__head' }, h('h2', {}, '매장 정보')),
          s.intro ? h('p', {}, s.intro) : null,
          storeInfoList(s),
          s.items.some((i) => i.credit) ? h('p', { class: 'tr-credit' }, '사진: ', s.items.filter((i) => i.credit).map((i) => `${i.name} ${i.credit}`).join(' / '), ' (위키미디어 공용)') : null,
          stampSlot,
          h('p', { class: 'notice' }, `${s.registered ? '관리자가 등록한 매장이에요. ' : ''}${order ? '결제는 매장에서 해요.' : '게임 안에서는 주문할 수 없어요.'}`)),
        storeExtras(s.id));
      bar.watch(); page.dispose = bar.dispose;
    } catch { set(el, retryView(load)); }
  }
  void load();
  return page;
}
