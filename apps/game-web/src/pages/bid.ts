/**
 * 실시간 입찰 (값을 올려 부르는 경매): 닉네임으로 입찰, 입찰 기록, 자동 입찰(최대가), 관심 표시, 막판 30초 연장.
 * 입찰에는 포인트를 쓰지 않는다. 낙찰하면 낙찰 포인트만 받는다(실제 결제·배송 없음).
 */
import { trackBidRooms } from '../ui/bid-remind.ts';
import { inviteButton } from '../ui/invite-share.ts';
import { api } from '../api/index.ts';
import type { BidRoom, BidRooms } from '../api/bid-mock.ts';
import { fmtNum, h, toast, locale } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import { priceChart } from '../ui/pricechart.ts';
import { avatar, myNick, nickCard } from '../ui/nick.ts';
import { play } from '../ui/sfx.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';
import { icHeart } from '../ui/icons.ts';

const mmss = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const hms = new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

export function auctionTabs(active: 'live' | 'bid' | 'haggle' | 'deals' | 'solo' | 'results') {
  return h('nav', { class: 'lx-tabs auc-tabs', 'aria-label': '경매 종류' },
    h('a', { href: '#/live', class: 'lx-tab', 'aria-current': active === 'live' ? 'page' : undefined }, '가격 내림 경매'),
    h('a', { href: '#/haggle', class: 'lx-tab', 'aria-current': active === 'haggle' ? 'page' : undefined }, '흥정 경매'),
    h('a', { href: '#/bid', class: 'lx-tab', 'aria-current': active === 'bid' ? 'page' : undefined }, '실시간 입찰'),
    h('a', { href: '#/deals', class: 'lx-tab', 'aria-current': active === 'deals' ? 'page' : undefined }, '가격 제안·견적'),
    featureOn('auction2') ? h('a', { href: '#/auction2', class: 'lx-tab' }, '밀봉·유일가 경매') : null,
    h('a', { href: '#/game', class: 'lx-tab', 'aria-current': active === 'solo' ? 'page' : undefined }, '혼자 하는 경매'),
    h('a', { href: '#/results', class: 'lx-tab', 'aria-current': active === 'results' ? 'page' : undefined }, '결과·시세'),
    h('a', { href: '#/mybox', class: 'lx-tab' }, '♥ 내 경매함'));
}

export function bidPage(): Page {
  const el = h('div', { class: 'bd' });
  let data: BidRooms | null = null, skew = 0, sel = 0, poll = 0, tick = 0, gone = false, lastTop = '';
  const clocks: [HTMLElement, () => number][] = [];

  async function load(first = false) {
    if (first) el.replaceChildren(loading(3));
    try { const t0 = Date.now(), d = await api.raw<BidRooms>('GET', '/v1/bid/rooms'); if (gone) return; skew = Date.parse(d.now) - Math.round((t0 + Date.now()) / 2); data = d; trackBidRooms(d);
      const a = document.activeElement; if (!first && a instanceof HTMLInputElement && el.contains(a)) return; render(); }
    catch (e) { if (!first) return; const code = (e as { status?: number }).status;
      el.replaceChildren(auctionTabs('bid'), code === 404 || code === 403 ? h('section', { class: 'sheet' }, h('h2', { class: 'x-h' }, '실시간 입찰은 업데이트 중이에요'), h('p', { class: 'muted' }, '서버 준비가 끝나면 닉네임으로 입찰할 수 있어요. 지금은 가격 내림 경매를 즐겨 보세요.'), h('a', { class: 'btn btn--block', href: '#/live', role: 'button' }, '가격 내림 경매 보기'))
        : retryView(() => load(true))); }
  }
  async function send(r: BidRoom, body: object, ok?: string) {
    try { const nr = await api.raw<BidRoom>('POST', `/v1/bid/${r.id}`, body); data!.rooms = data!.rooms.map((x) => (x.id === nr.id ? nr : x)); if (ok) { toast(ok); play('bid'); } render(); }
    catch (e) { showError(e); play('wrong'); }
  }

  function render() {
    if (!data) return;
    const nick = myNick();
    clocks.length = 0;
    const r = data.rooms[sel] ?? data.rooms[0]!;
    const topKey = `${r.id}:${r.top}`; if (lastTop && topKey !== lastTop && !r.leaderMe) play('tick'); lastTop = topKey;
    const min = (r.top || r.startPrice - r.step) + r.step;
    const ends = Date.parse(r.endsAt), clock = h('b', { class: 'num bd__clock' });
    clocks.push([clock, () => ends - (Date.now() + skew)]);
    const quick = [1, 5, 10].map((k) => {
      const v = min + r.step * (k - 1), b = h('button', { class: 'btn btn--ghost', type: 'button', disabled: r.status !== 'live' || r.leaderMe || !nick }, `+${fmtNum(r.step * k)}`);
      b.addEventListener('click', () => void send(r, { amount: v }, `${fmtNum(v)}P 입찰했어요`)); return b;
    });
    const bidBtn = h('button', { class: 'btn btn--block btn--lg', type: 'button', disabled: r.status !== 'live' || r.leaderMe || !nick },
      r.status !== 'live' ? '마감됐어요' : r.leaderMe ? '내가 최고 입찰자예요' : `${fmtNum(min)}P 입찰하기`);
    bidBtn.addEventListener('click', () => void send(r, { amount: min }, `${fmtNum(min)}P 입찰했어요`));
    const maxIn = h('input', { class: 'input', type: 'number', inputmode: 'numeric', step: String(r.step), min: String(min), placeholder: `최대 ${fmtNum(min * 2)}`, 'aria-label': '자동 입찰 최대가', value: r.myMax ? String(r.myMax) : '' }) as HTMLInputElement;
    const autoBtn = h('button', { class: 'btn btn--line', type: 'button', disabled: r.status !== 'live' || !nick }, r.myMax ? '자동 입찰 끄기' : '자동 입찰 켜기');
    autoBtn.addEventListener('click', () => void send(r, { max: r.myMax ? null : Number(maxIn.value) || null }, r.myMax ? '자동 입찰을 껐어요' : '최대가까지 대신 입찰해 드려요'));
    const watch = h('button', { class: 'icon-btn bd__watch', type: 'button', 'aria-pressed': String(r.watching), 'aria-label': r.watching ? '관심 해제' : '관심 경매로' }, icHeart());
    watch.addEventListener('click', () => void send(r, { watch: !r.watching }));
    const pic = h('div', { class: 'bd__pic' }, r.item.img ? h('img', { src: r.item.img, alt: '', loading: 'lazy' }) : h('span', {}, r.item.emoji), h('span', { class: 'bd__live' }, r.status === 'live' ? 'LIVE' : '마감'), watch);

    el.replaceChildren(
      auctionTabs('bid'),
      ...(nick ? [] : [nickCard(() => render())]),
      h('div', { class: 'bd__rooms', role: 'tablist', 'aria-label': '입찰 상품' }, ...data.rooms.map((x, i) => {
        const b = h('button', { type: 'button', role: 'tab', class: 'bd__room', 'aria-selected': String(i === sel) }, h('span', {}, x.item.emoji), h('b', {}, x.item.name), h('small', { class: 'num' }, x.top ? `${fmtNum(x.top)}P` : '입찰 전'));
        b.addEventListener('click', () => { sel = i; render(); }); return b;
      })),
      h('section', { class: 'bd__card', 'aria-labelledby': 'bd-name' },
        pic,
        h('div', { class: 'bd__body' },
          h('h2', { id: 'bd-name', class: 'x-card__t' }, r.item.name),
          h('div', { class: 'bd__stat' },
            h('div', {}, h('small', {}, '현재 최고가'), h('b', { class: 'num bd__top' }, r.top ? `${fmtNum(r.top)}P` : `시작 ${fmtNum(r.startPrice)}P`)),
            h('div', {}, h('small', {}, '남은 시간'), clock),
            h('div', {}, h('small', {}, '지켜보는 중'), h('b', { class: 'num' }, `${fmtNum(r.watchers)}명`))),
          r.leader ? h('p', { class: `bd__leader${r.leaderMe ? ' is-me' : ''}` }, avatar(r.leader, 26), h('span', {}, r.leaderMe ? '내가 최고 입찰자예요' : `${r.leader}님이 앞서고 있어요`)) : h('p', { class: 'muted' }, '첫 입찰자가 되어 보세요'),
          h('div', { class: 'lx-ctl bd__quick' }, ...quick), bidBtn,
          r.status === 'live' && ends - (Date.now() + skew) < 120_000 ? inviteButton('#/bid', r.item.name, '곧 마감돼요', r.endsAt) : null,
          h('div', { class: 'lx-search bd__auto' }, maxIn, autoBtn),
          r.myMax ? h('p', { class: 'lx-fine' }, `자동 입찰 중 · 최대 ${fmtNum(r.myMax)}P까지 한 단위씩 대신 불러요`) : null)),
      h('section', { class: 'sheet', 'aria-labelledby': 'bd-log' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'bd-log' }, '입찰 기록'), h('span', { class: 'muted num' }, `${fmtNum(r.bids.length)}건`)),
        r.bids.length ? h('div', { class: 'pchart-wrap' }, priceChart([[Date.parse(r.startsAt), r.startPrice], ...[...r.bids].reverse().map((b) => [Date.parse(b.at), b.amount] as [number, number])],
          { label: `입찰가 그래프: 시작 ${fmtNum(r.startPrice)}P에서 지금 ${fmtNum(r.top)}P`, marks: r.bids.filter((b) => b.me).map((b) => ({ t: Date.parse(b.at), v: b.amount, me: true })) }),
          h('p', {}, h('span', {}, '보라 선: 최고가'), h('span', {}, '라임 점: 내 입찰'))) : null,
        r.bids.length ? h('ol', { class: 'lx-list bd__log' }, ...r.bids.map((b, i) => h('li', { class: b.me ? 'is-me' : undefined },
          avatar(b.nick, 28), h('span', {}, h('b', {}, b.me ? `${b.nick} (나)` : b.nick), b.auto ? h('small', { class: 'muted' }, ' 자동') : null, h('br', {}), h('small', { class: 'muted num' }, hms.format(new Date(b.at)))),
          h('b', { class: `lx-res num${i === 0 ? ' is-top' : ''}` }, `${fmtNum(b.amount)}P`))))
          : h('p', { class: 'muted' }, '아직 입찰이 없어요.')),
      h('section', { class: 'sheet' }, h('h2', { class: 'x-h' }, '이렇게 진행돼요'),
        h('ul', { class: 'how' },
          h('li', {}, '5분 동안 가장 높은 값을 부른 닉네임이 낙찰돼요. 입찰할 때 포인트는 쓰지 않아요.'),
          h('li', {}, `낙찰하면 ${fmtNum(r.winPoints)}P를 받아요. 실제 결제·배송은 없어요.`),
          h('li', {}, '마감 30초 안에 입찰이 들어오면 마감이 30초 늘어나요.'),
          h('li', {}, '자동 입찰을 켜 두면 정한 최대가까지 다른 사람보다 한 단위씩 높게 대신 불러 줘요.')),
        data.sample ? h('p', { class: 'lx-fine' }, '개발용 화면이에요. 다른 참여자는 흉내 낸 닉네임이에요.') : null));
    paintClock();
  }
  function paintClock() { for (const [c, left] of clocks) { const ms = left(); c.textContent = mmss(ms); c.classList.toggle('is-hot', ms < 30_000); } }

  void load(true);
  poll = window.setInterval(() => { if (!document.hidden) void load(); }, 2000);
  tick = window.setInterval(paintClock, 250);
  return { el, title: '실시간 입찰', dispose: () => { gone = true; clearInterval(poll); clearInterval(tick); } };
}
