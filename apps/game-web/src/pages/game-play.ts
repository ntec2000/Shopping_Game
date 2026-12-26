import { play } from '../ui/sfx-game.ts';
import { adFeed } from '../ui/ads.ts';
import { api, ApiFailure, type Auction, type GameConfig, type ItemKind, type RoundView } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { acts, fmtClock, fmtWon, h, prefersReducedMotion, toast, withBusy, tr } from '../ui/dom.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { auctionDetail } from '../ui/auction-detail.ts';
import { auctionArt, everySecond, exTag, loading, participantsLine, retryView, showError } from './common.ts';

type Boost = ItemKind | 'restart';
const ITEM_LABEL: Record<Boost, [string, string]> = {
  timeCut: ['시간 단축', '대기 5초'],
  extend: ['범위 확장', '입찰가 ±0.2% 낙찰'],
  auto: ['자동 요청', '대기마다 자동'],
  restart: ['다시 시작', '새 회차로'],
  cap: ['할인 상한', '한 번에 최대 5%'],
  shield: ['가격 보호', '아웃 1번 막기'],
};
/** 포인트로 쓰는 아이템과 금액. cap·shield는 그대로 할인권 */
const POINT_COST: Partial<Record<Boost, number>> = { timeCut: 200, extend: 1000, auto: 1000, restart: 1000 };

export function gamePlayPage(auctionId: string): Page {
  const el = h('div', {});
  let auction: Auction | undefined, cfg: GameConfig, round: RoundView | null = null;
  let lastSeq = 0;
  const tickers: (() => void)[] = [];
  let ad: HTMLElement | null = null, adAt = -1; // 기다리는 동안 보이는 광고. 요청할 때마다 다음 광고로 넘긴다
  const waitAd = (n: number) => { if (n !== adAt || !ad) { adAt = n; ad = adFeed(n); } return ad; };

  async function load() {
    el.replaceChildren(loading(3));
    try {
      const [a, c, active] = await Promise.all([api.auction(auctionId).catch((e) => { if (e instanceof ApiFailure && e.status === 404) return undefined; throw e; }), api.gameConfig(), api.activeRound()]);
      auction = a;
      cfg = c;
      if (!auction) { el.replaceChildren(h('div', { class: 'empty' }, h('h2', {}, '끝났거나 없는 경매예요'), h('a', { class: 'btn', href: '#/game' }, '다른 상품 보기'))); return; }
      round = active && active.auctionId === auctionId ? active : null;
      lastSeq = round?.requestCount ?? 0;
      if (active && active.auctionId !== auctionId) { toast('진행 중인 다른 경매가 있어요'); location.hash = `#/game/${active.auctionId}`; return; }
      render();
    } catch { el.replaceChildren(retryView(load)); }
  }

  function header(a: Auction) {
    return h('div', { class: 'stage__head' },
      h('div', { class: 'stage__item' }, auctionArt(a, 'aart aart--sm'),
        h('div', {}, h('p', { class: 'stage__cat' }, a.category), h('h1', {}, a.name), h('p', { class: 'num' }, `시작가 ${fmtWon(a.startPrice)} · 낙찰 시 ${a.purchaseRatePermille / 10}% 가격에 구매`))),
      participantsLine(a),
      a.spec ? auctionDetail(a) : a.detail ? h('details', { class: 'detail' }, h('summary', {}, '상품 상세'), h('p', {}, a.detail), h('p', { class: 'muted' }, '게임용 예시 상품이에요.')) : null);
  }

  /** 입찰가 정하기 */
  function bidView(a: Auction) {
    const P = BigInt(a.startPrice);
    const input = h('input', { class: 'input num', id: 'bid', inputmode: 'numeric', autocomplete: 'off', 'aria-describedby': 'bid-hint bid-err' });
    const err = h('p', { class: 'err', id: 'bid-err', role: 'alert' });
    const presets = [90, 70, 50, 30].filter((p) => p * 10 >= cfg.minBidPermille).map((pct) => {
      const chip = h('button', { class: 'chip', type: 'button', 'aria-pressed': 'false' }, `${pct}%`);
      chip.addEventListener('click', () => {
        input.value = ((P * BigInt(pct)) / 100n).toString();
        presets.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
        err.textContent = '';
      });
      return chip;
    });
    const go = h('button', { class: 'btn btn--block', type: 'button' }, '이 가격으로 시작');
    go.addEventListener('click', () => withBusy(go, async () => {
      const raw = input.value.replace(/[^\d]/g, '');
      if (!raw) { err.textContent = tr('입찰가를 입력하세요'); input.focus(); return; }
      const B = BigInt(raw);
      const min = (P * BigInt(cfg.minBidPermille)) / 1000n;
      if (B < min || B >= P) { err.textContent = tr(`${fmtWon(min)}부터 ${fmtWon(P - 1n)} 사이로 입력하세요`); input.focus(); return; }
      try { round = await api.createRound(a.id, raw); lastSeq = 0; haptic('light', false); play('whoosh'); render(); }
      catch (e) { if (e instanceof ApiFailure) err.textContent = e.message; else showError(e); }
    }));
    return h('section', { class: 'stage stage--bid' }, header(a),
      h('div', { class: 'bid-form' },
        h('label', { for: 'bid' }, '얼마에 사고 싶나요?'),
        input,
        h('div', { class: 'chips', role: 'group', 'aria-label': '시작가 대비 빠른 선택' }, ...presets),
        h('p', { class: 'hint', id: 'bid-hint' }, `입찰가는 시작가의 ${cfg.minBidPermille / 10}% 이상이에요. 입찰가 ±0.2% 안이면 맞힌 것으로 보고, 원 미만은 버려요.`),
        err, go));
  }

  /** 가격 막대: 왼쪽이 높은 가격(시작가), 오른쪽이 0원. 깎일 때마다 막대 왼쪽 끝이 오른쪽으로 줄고, 지난 가격 자리에 구분선이 남는다. */
  function rail(r: RoundView) {
    const P = Number(r.startPrice), C = Math.max(0, Number(r.currentPrice)), B = Number(r.bidPrice), T = Number(r.tolerance);
    const x = (v: number) => Math.max(0, Math.min(100, (1 - v / P) * 100)); // 가격 → 왼쪽에서의 위치(%)
    const cur = h('div', { class: 'rail__cur' }); cur.style.left = `${x(C)}%`;
    const band = h('div', { class: 'rail__band' }); band.style.left = `${x(B + T)}%`; band.style.width = `max(6px, ${(2 * T / P) * 100}%)`;
    const bid = h('div', { class: 'rail__bid' }, h('span', { class: 'num' }, `입찰 ${fmtWon(r.bidPrice)}`)); bid.style.left = `${x(B)}%`;
    const cuts = r.events.slice(-30).map((e) => { const t = h('i', { class: 'rail__cut' }); t.style.left = `${x(Number(e.after))}%`; return t; });
    const cls = r.status === 'WON' ? ' rail--won' : r.status === 'BUSTED' ? ' rail--busted' : '';
    return h('div', { class: `rail${cls}`, role: 'img', 'aria-label': `현재가 ${fmtWon(r.currentPrice)}, 입찰가 ${fmtWon(r.bidPrice)}, 깎은 횟수 ${r.events.length}번` },
      h('div', { class: 'rail__bar' }), cur, ...cuts, T > 0 ? band : null, bid,
      h('div', { class: 'rail__ends num', 'aria-hidden': 'true' }, h('span', {}, `높은 가격 ${fmtWon(r.startPrice)}`), h('span', {}, '0원 낮은 가격')));
  }

  /** 돋보기: 입찰가 주변만 크게 본다. 배율을 고르면 낙찰 범위와 현재가 사이를 원 단위로 볼 수 있다. */
  let zoom = 20;
  function magnifier(r: RoundView) {
    const P = Number(r.startPrice), C = Math.max(0, Number(r.currentPrice)), B = Number(r.bidPrice), T = Number(r.tolerance);
    const box = h('div', { class: 'mag' });
    const paint = () => {
      const half = Math.max(T * 3, P / zoom / 2);           // 보이는 범위의 절반
      const hi = B + half, lo = Math.max(0, B - half);
      const x = (v: number) => Math.max(0, Math.min(100, ((hi - v) / (hi - lo)) * 100));
      const band = h('div', { class: 'mag__band' }); band.style.left = `${x(B + T)}%`; band.style.width = `${x(B - T) - x(B + T)}%`;
      const bid = h('div', { class: 'mag__bid' }); bid.style.left = `${x(B)}%`;
      const cur = h('div', { class: `mag__cur${C > hi ? ' is-out' : ''}` }, h('span', { class: 'num' }, C > hi ? `현재가 ${fmtWon(C)} ◀` : `현재가 ${fmtWon(C)}`)); cur.style.left = `${x(C)}%`;
      const ticks = Array.from({ length: 11 }, (_, i) => { const t = h('i', { class: 'mag__tick' }); t.style.left = `${i * 10}%`; return t; });
      box.replaceChildren(
        h('div', { class: 'mag__head' }, h('b', {}, '돋보기'), h('div', { class: 'mag__zoom', role: 'group', 'aria-label': '배율' },
          ...[5, 20, 100].map((z) => { const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(z === zoom) }, `×${z}`); b.addEventListener('click', () => { zoom = z; paint(); }); return b; }))),
        h('div', { class: 'mag__rail', role: 'img', 'aria-label': `입찰가 ${fmtWon(B)} 주변 ${fmtWon(lo)}~${fmtWon(hi)}, 낙찰 범위 ±${fmtWon(T)}` }, h('div', { class: 'mag__bar' }), ...ticks, band, bid, cur),
        h('div', { class: 'mag__ends num' }, h('span', {}, fmtWon(Math.round(hi))), h('span', {}, `낙찰 범위 ${fmtWon(B - T)} ~ ${fmtWon(B + T)}`), h('span', {}, fmtWon(Math.round(lo)))));
    };
    paint();
    return box;
  }


  function playView(a: Auction, r: RoundView) {
    const last = r.events.at(-1);
    const fresh = r.requestCount > lastSeq;
    lastSeq = r.requestCount;
    const delta = h('p', { class: `price__delta num${fresh && !prefersReducedMotion() ? ' is-pop' : ''}`, 'aria-live': 'polite' },
      last ? `−${fmtWon(last.decrease)} (${last.ratePermille / 10}%)${last.auto ? ' 자동' : ''}` : '');
    const gap = BigInt(r.currentPrice) - BigInt(r.bidPrice);
    const facts = h('dl', { class: 'facts' },
      h('div', {}, h('dt', {}, '입찰가까지'), h('dd', { class: 'num' }, gap > 0n ? fmtWon(gap) : '-')),
      h('div', {}, h('dt', {}, '요청 횟수'), h('dd', { class: 'num' }, `${r.requestCount}번`)),
      h('div', {}, h('dt', {}, '낙찰 범위'), h('dd', { class: 'num' }, r.tolerance === '0' ? '정확히' : `±${fmtWon(r.tolerance)}`)));

    let bottom: HTMLElement;
    if (r.status === 'ACTIVE') {
      const btn = h('button', { class: 'btn btn--block', type: 'button' });
      const fill = h('span', { class: 'cut__fill', 'aria-hidden': 'true' });
      const paint = () => {
        const left = Date.parse(r.nextRequestAt) - Date.now();
        const total = r.cooldownSec * 1000;
        if (left > 0) { btn.disabled = true; btn.textContent = tr(`다음 요청까지 ${fmtClock(left)}`); fill.style.width = `${(1 - left / total) * 100}%`; }
        else { btn.disabled = false; btn.textContent = tr(r.items.auto ? '자동으로 깎는 중 · 직접 요청' : '할인 요청'); fill.style.width = '0'; }
        btn.append(fill);
      };
      paint(); tickers.push(paint);
      btn.addEventListener('click', () => withBusy(btn, async () => {
        try { round = await api.discount(r.id); haptic('light', false); play('bid'); render(); }
        catch (e) { if (e instanceof ApiFailure && e.code === 'COOLDOWN') { toast('조금만 기다려 주세요'); round = await api.getRound(r.id); render(); } else showError(e); }
      }));
      const items = (Object.keys(ITEM_LABEL) as Boost[]).map((k) => {
        const used = k !== 'restart' && !!r.items[k], pts = POINT_COST[k];
        const state = k === 'shield' && used ? (r.shieldArmed ? '준비됨' : '사용함') : '사용 중';
        const cost = pts !== undefined ? `${pts.toLocaleString('ko-KR')}P` : `할인권 ${cfg.itemCost[k as ItemKind]}장`;
        // 서버가 같은 포인트 값을 알려 주지 않으면 구 서버라 할인권이 빠질 수 있어 막는다
        const stale = pts !== undefined && cfg.pointCost?.[k] !== pts;
        const b = h('button', { class: 'item', type: 'button', 'aria-pressed': String(used), disabled: used || stale },
          h('b', {}, ITEM_LABEL[k][0]), h('small', {}, used ? state : stale ? '업데이트 중' : `${ITEM_LABEL[k][1]} · ${cost}`));
        b.addEventListener('click', () => withBusy(b, async () => {
          if (stale) return;
          if (pts !== undefined && !confirm(`${ITEM_LABEL[k][0]}에 ${cost}를 써요. 계속할까요?`)) return;
          try {
            round = await api.boost(r.id, k, pts); // restart면 새 회차가 온다
            if (k === 'restart') lastSeq = 0;
            haptic('success'); toast(`${ITEM_LABEL[k][0]} 아이템을 썼어요`); render(); void refreshPoints();
          }
          catch (e) { showError(e); }
        }));
        return b;
      });
      bottom = h('div', { class: 'cut' }, btn, waitAd(r.requestCount), h('div', { class: 'items', role: 'group', 'aria-label': '아이템 (포인트·할인권 사용)' }, ...items));
    } else {
      const won = r.status === 'WON';
      if (fresh) { haptic(won ? 'success' : 'error', false); play(won ? 'win' : 'lose'); }
      bottom = h('div', { class: 'result', role: 'status' },
        h('span', { class: `badge badge--${won ? 'won' : 'busted'}` }, won ? '낙찰' : '아웃'),
        h('h2', {}, won ? '입찰가를 맞췄어요' : '입찰가 아래로 내려갔어요'),
        h('p', { class: 'num' }, won ? `${fmtWon(r.purchasePrice ?? '0')}에 구매할 수 있어요 (정가의 ${a.purchaseRatePermille / 10}%)` : '다른 입찰가로 다시 도전해 보세요.'),
        acts(won ? h('button', { class: 'btn btn--block btn--mint', type: 'button', onclick: () => toast('구매 연결은 까까바 앱 연동 후 열립니다') }, '구매하러 가기') : null,
        h('button', { class: `btn btn--block${won ? ' btn--ghost' : ''}`, type: 'button', style: undefined, onclick: () => { round = null; render(); } }, '다시 도전')));
      (bottom.lastElementChild as HTMLElement | null)?.style.setProperty('margin-top', '8px');
      if (won) void refreshPoints();
    }

    const log = r.events.length ? h('section', { class: 'sheet', 'aria-labelledby': 'log' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'log' }, '깎은 기록')),
      h('ol', { class: 'log' }, ...r.events.slice().reverse().slice(0, 10).map((e) =>
        h('li', { class: 'num' }, h('span', {}, `${e.seq}번`), h('span', {}, fmtWon(e.after)), e.shielded ? h('em', {}, '보호됨') : h('em', {}, `−${e.ratePermille / 10}%`))))) : null;

    return h('div', {},
      h('section', { class: 'stage stage--play' },
        h('div', { class: 'price' }, h('p', { class: 'price__label' }, '현재 최저가'),
          h('p', { class: `price__now num${fresh && !prefersReducedMotion() ? ' is-tick' : ''}` }, fmtWon(r.currentPrice)), delta,
          h('p', { class: 'price__mine num' }, `내 입찰가 ${fmtWon(r.bidPrice)}`, exTag('예시 가격'))),
        rail(r), r.items.extend && r.status === 'ACTIVE' ? magnifier(r) : null, facts, bottom, header(a)),
      log);
  }

  function render() {
    tickers.length = 0;
    if (!auction) return;
    el.replaceChildren(round ? playView(auction, round) : bidView(auction));
  }

  const onAuto = async () => { if (round?.status === 'ACTIVE') { round = await api.getRound(round.id); render(); } };
  window.addEventListener('mock:round-updated', onAuto);
  const stop = everySecond(() => tickers.forEach((f) => f()));
  void load();
  return { el, title: '경매 게임', dispose: () => { stop(); window.removeEventListener('mock:round-updated', onAuto); } };
}
