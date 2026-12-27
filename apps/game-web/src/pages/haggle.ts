/**
 * 흥정 경매 (#/haggle, 테스트용): 모두가 같은 가격 내림을 보며 각자 목표가(범위)를 정해 두고,
 * 가격이 내 범위에 가장 가깝게 들어오면 낙찰. 아이템으로 범위를 넓히거나 목표를 한 번 바꾼다. 실제 결제 없음.
 */
import { api } from '../api/index.ts';
import { HG, tOf, type HgState } from '../api/haggle-mock.ts';
import { fmtNum, h, locale, toast } from '../ui/dom.ts';
import { mmss } from '../ui/live-time.ts';
import { priceChart } from '../ui/pricechart.ts';
import { play } from '../ui/sfx.ts';
import type { Page } from '../ui/shell.ts';
import { auctionTabs } from './bid.ts';
import { showError } from './common.ts';

const soon = () => h('section', { class: 'sheet' }, h('h2', { class: 'x-h' }, '흥정 경매는 업데이트 중이에요'), h('p', { class: 'muted' }, '서버 준비가 끝나면 여기서 바로 참가할 수 있어요.'));

export function hagglePage(): Page {
  const body = h('div', {});
  let st: HgState | null = null, timer = 0, lastPrice = 0, lastPhase = '', busy = false;
  const input = h('input', { type: 'number', inputmode: 'numeric', step: '100', 'aria-label': '내 목표가 (P)', placeholder: '목표가 (P)' }) as HTMLInputElement;
  const call = async (path: string, b?: object) => {
    if (busy) return; busy = true;
    try { st = await api.raw<HgState>(b ? 'POST' : 'GET', path, b); paint(); }
    catch (e) { const code = (e as { status?: number }).status; if (!b && (code === 404 || code === 403)) { clearInterval(timer); body.replaceChildren(soon()); } else showError(e); }
    finally { busy = false; }
  };
  function paint() {
    if (!st || document.activeElement === input) return;
    const s = st, now = Date.now(), me = s.me;
    if (s.price !== lastPrice && lastPrice) play('tick'); lastPrice = s.price;
    if (s.phase !== lastPhase && s.phase === 'done' && s.winner) play(s.winner.me ? 'win' : 'lose'); lastPhase = s.phase;
    const band: [number, number] | null = me ? [me.target - tOf(me.target, me.wide), me.target + tOf(me.target, me.wide)] : null;
    const hm = (t: number) => new Date(t).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
    const min = s.minPlayers ?? HG.minPlayers;
    const head = s.phase === 'aim' ? `${hm(s.dropAt)}에 시작해요 · ${mmss(s.dropAt - now)} 남았어요. ${min}명 이상 모여야 해요` : s.phase === 'drop' ? '가격 내려가는 중 · 3초마다' : s.cancelled ? `모집 미달로 취소 · 다음 회차 ${mmss(s.endsAt - now)}` : `회차 끝 · 다음 회차 ${mmss(s.endsAt - now)}`;
    const meLine = !me ? '아직 참가하지 않았어요' : me.out ? `탈락: 가격이 내 범위 아래로 내려갔어요` : `내 범위 ${fmtNum(band![0])} ~ ${fmtNum(band![1])}P${me.wide ? ' (범위 확장)' : ''}`;
    const result = s.cancelled ? h('p', { class: 'gx-msg' }, `모집 마감까지 ${fmtNum(s.players)}명이 모여 최소 ${min}명에 못 미쳤어요. 이번 회차는 취소됐고 결제는 없어요. 다음 회차에 다시 참가해 주세요.`) : s.winner ? h('p', { class: `gx-msg${s.winner.me ? ' is-win' : ''}` }, s.winner.me ? `낙찰! ${fmtNum(s.winner.price)}P (테스트라 결제는 없어요)` : `${s.winner.nick}님이 ${fmtNum(s.winner.price)}P에 낙찰했어요`) : s.phase === 'done' ? h('p', { class: 'gx-msg' }, '아무도 낙찰하지 못했어요 (유찰)') : null;
    const can = s.phase !== 'done' && (!me || s.phase === 'aim' || (!s.changed && !me.out));
    const aimBtn = h('button', { type: 'button', class: 'btn', disabled: !can }, !me ? '참가하기' : s.phase === 'aim' ? '목표가 바꾸기' : '목표 바꾸기 (아이템)');
    aimBtn.addEventListener('click', () => { const v = Number(input.value); if (!v) { toast('목표가를 적어 주세요'); return; } play('bid'); void call('/v1/haggle/aim', { target: v }); input.value = ''; });
    const wideBtn = h('button', { type: 'button', class: 'btn btn--line', disabled: !me || me.wide || me.out || s.phase === 'done' || !s.itemsLeft }, '범위 확장 (아이템)');
    wideBtn.addEventListener('click', () => { play('popup'); void call('/v1/haggle/wide', {}); });
    body.replaceChildren(
      h('section', { class: 'sheet' },
        h('div', { class: 'sheet__head' }, h('h2', { class: 'x-h' }, `${s.item.emoji} ${s.item.name}`), h('span', { class: 'pill' }, '테스트')),
        h('p', { class: 'muted' }, head),
        h('div', { class: 'lx-grid2' }, h('div', { class: 'lx-kpi' }, h('p', {}, '지금 가격'), h('b', { class: 'num' }, `${fmtNum(s.price)}P`)),
          s.phase === 'aim' || s.cancelled ? h('div', { class: 'lx-kpi' }, h('p', {}, `모인 참가자 (최소 ${min}명)`), h('b', { class: 'num' }, `${s.players} / ${min}명`))
            : h('div', { class: 'lx-kpi' }, h('p', {}, '남은 참가자'), h('b', { class: 'num' }, `${s.alive} / ${s.players}명`))),
        h('div', { class: 'pchart-wrap' }, priceChart(s.history.length > 1 ? s.history : [[s.dropAt - 1, s.startPrice], [s.dropAt, s.startPrice]], { band, floor: s.floor, label: `가격 그래프: 시작 ${fmtNum(s.startPrice)}P, 지금 ${fmtNum(s.price)}P`, color: 'var(--ink)' }),
          h('p', {}, h('span', {}, '실선: 가격'), h('span', {}, '연두 띠: 내 범위'), h('span', {}, `점선: 최저 ${fmtNum(s.floor)}P`))),
        result, h('p', { class: 'num' }, meLine),
        h('div', { class: 'lx-search' }, input, aimBtn), wideBtn,
        h('p', { class: 'lx-fine' }, `아이템 남은 개수 ${s.itemsLeft}/${HG.itemsPerDay} (오늘, 무료)`)),
      h('section', { class: 'sheet' }, h('h2', { class: 'x-h' }, '흥정 경매 방법'),
        h('ol', { class: 'hg-rules' },
          h('li', {}, `처음 60초 동안 참가자를 모으고 목표가를 정해요 (${fmtNum(s.floor)}P 이상, 시작가 미만).`),
          h('li', {}, `모집 마감까지 ${min}명 이상 모여야 시작해요. 모자라면 그 회차는 취소돼요.`),
          h('li', {}, '그다음 3초마다 가격이 0.5~3%씩 무작위로 내려가요. 모두 같은 가격을 봐요.'),
          h('li', {}, '가격이 내 범위(목표가 ±0.5%)에 들어오면 낙찰! 여러 명이면 목표가에 가장 가까운 사람이 낙찰해요.'),
          h('li', {}, '가격이 내 범위보다 아래로 내려가면 탈락이에요. 너무 낮게 노리면 남에게 뺏겨요.'),
          h('li', {}, '아이템: 범위 확장(±2%), 목표 바꾸기(내려가는 중 1번). 하루 3개 무료.')),
        h('p', { class: 'lx-fine' }, '지금은 테스트용이에요. 실제 돈을 내지 않고, 다른 참가자 일부는 시험용으로 움직여요.')));
  }
  const tickFn = () => { if (!document.hidden) void call('/v1/haggle/state'); };
  timer = window.setInterval(tickFn, 1500); tickFn();
  const el = h('div', {}, auctionTabs('haggle'), body);
  return { el, title: '흥정 경매', dispose: () => clearInterval(timer) };
}
