/** 내 경매함 (#/mybox): 관심·입찰한 방, 신청한 가격 내림 경매, 경매로 받은 포인트 기록. 포인트만, 돈 없음. */
import { api, type LiveRound } from '../api/index.ts';
import type { BidRoom, BidRooms } from '../api/bid-mock.ts';
import { auctionRecords, isMine, recordSummary } from '../auction/mybox.ts';
import { trackBidRooms } from '../ui/bid-remind.ts';
import { fmtNum, fmtPoint, fmtWon, h, locale } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { loading } from './common.ts';

const hm = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' });
const md = new Intl.DateTimeFormat(locale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' });
const left = (ms: number) => ms <= 0 ? '마감' : ms < 60_000 ? `${Math.ceil(ms / 1000)}초 남음` : `${Math.floor(ms / 60_000)}분 남음`;

export function myboxPage(): Page {
  const el = h('div', { class: 'mybox' }, loading(3));
  let gone = false, timer = 0;

  async function load() {
    const [bid, live, led] = await Promise.allSettled([api.raw<BidRooms>('GET', '/v1/bid/rooms'), api.live(), api.ledger()]);
    if (gone) return;
    if (bid.status === 'fulfilled') trackBidRooms(bid.value);
    el.replaceChildren(
      bidSection(bid.status === 'fulfilled' ? bid.value : null),
      liveSection(live.status === 'fulfilled' ? [live.value.current, live.value.next] : []),
      recordSection(led.status === 'fulfilled' ? led.value : null));
  }

  function bidSection(d: BidRooms | null) {
    const head = h('div', { class: 'sheet__head' }, h('h2', { id: 'mb-bid' }, '관심 경매'), h('a', { class: 'link', href: '#/bid' }, '입찰하러 가기'));
    const box = h('section', { class: 'sheet', 'aria-labelledby': 'mb-bid' }, head);
    if (!d) { box.append(h('p', { class: 'muted' }, '실시간 입찰은 업데이트 중이에요.')); return box; }
    const mine = d.rooms.filter(isMine), now = Date.parse(d.now);
    if (!mine.length) { box.append(h('p', { class: 'muted' }, '입찰 화면에서 ♡를 누르면 여기에 모이고, 마감 1분 전과 내 1등이 밀렸을 때 알려 드려요.')); return box; }
    box.append(h('ul', { class: 'mybox__list' }, ...mine.map((r) => bidRow(r, now))));
    return box;
  }
  function bidRow(r: BidRoom, now: number) {
    const myTop = Math.max(0, ...r.bids.filter((b) => b.me).map((b) => b.amount));
    const state = r.status !== 'live' ? (r.leaderMe ? '낙찰' : '마감') : r.leaderMe ? '내가 1등' : myTop ? '밀렸어요' : '관심';
    return h('li', { class: 'mybox__row' },
      h('span', { class: 'mybox__emoji', 'aria-hidden': 'true' }, r.item.emoji),
      h('div', { class: 'mybox__main' }, h('b', {}, r.item.name),
        h('small', { class: 'muted num' }, `최고 ${fmtNum(r.top || r.startPrice)}P${myTop ? ` · 내 입찰 ${fmtNum(myTop)}P` : ''} · ${r.status === 'live' ? left(Date.parse(r.endsAt) - now) : '마감'}`)),
      h('span', { class: `mybox__tag is-${state === '내가 1등' || state === '낙찰' ? 'good' : state === '밀렸어요' ? 'warn' : 'plain'}` }, state));
  }

  function liveSection(rounds: LiveRound[]) {
    const reg = rounds.filter((r) => r.registered);
    return h('section', { class: 'sheet', 'aria-labelledby': 'mb-live' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'mb-live' }, '신청한 가격 내림 경매'), h('a', { class: 'link', href: '#/live' }, '경매 보기')),
      reg.length ? h('ul', { class: 'mybox__list' }, ...reg.map((r) => h('li', { class: 'mybox__row' },
        h('span', { class: 'mybox__emoji', 'aria-hidden': 'true' }, r.item.emoji ?? '🎁'),
        h('div', { class: 'mybox__main' }, h('b', {}, r.item.name), h('small', { class: 'muted num' }, `${hm.format(new Date(r.startsAt))} 시작 · 시작가 ${fmtWon(r.startPrice)}`)),
        h('span', { class: `mybox__tag is-${r.winner?.kind === 'ME' ? 'good' : 'plain'}` }, r.winner?.kind === 'ME' ? '낙찰' : r.status === 'live' ? '진행 중' : r.status === 'ended' ? '끝남' : '알림 켜짐'))))
        : h('p', { class: 'muted' }, '미리 신청하면 시작 5분 전, 1분 전, 시작할 때 알려 드려요.'));
  }

  function recordSection(led: Awaited<ReturnType<typeof api.ledger>> | null) {
    const recs = led ? auctionRecords(led) : [], s = recordSummary(recs);
    return h('section', { class: 'sheet', 'aria-labelledby': 'mb-rec' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'mb-rec' }, '내 경매 기록'), h('a', { class: 'link', href: '#/history' }, '전체 내역')),
      h('div', { class: 'mybox__stats' },
        stat('낙찰', `${fmtNum(s.wins)}번`), stat('참가', `${fmtNum(s.joins)}번`), stat('경매로 받은 포인트', fmtPoint(s.points))),
      recs.length ? h('ul', { class: 'mybox__log' }, ...recs.slice(0, 20).map((r) => h('li', {},
        h('span', { class: 'muted num' }, md.format(new Date(r.at))), h('span', {}, r.text), h('b', { class: 'num' }, `+${fmtNum(r.points)}P`))))
        : h('p', { class: 'muted' }, '아직 기록이 없어요. 경매에 참가하면 여기에 쌓여요.'),
      h('p', { class: 'muted mybox__note' }, '최근 90일 포인트 내역에서 모았어요.'));
  }
  const stat = (k: string, v: string) => h('div', {}, h('small', { class: 'muted' }, k), h('b', { class: 'num' }, v));

  void load().catch(() => {});
  timer = window.setInterval(() => void load().catch(() => {}), 15_000);
  return { el, title: '내 경매함', dispose: () => { gone = true; clearInterval(timer); } };
}
