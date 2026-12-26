import '../auction2.css';
import { api, type Auction2Mode, type Auction2Room, type Auction2Rooms } from '../api/index.ts';
import { verifyCandy } from '../auction/auction2-proof.ts';
import { fmtNum, fmtWon, h, set, withBusy, tr, locale } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';

const modes: Auction2Mode[] = ['sealed', 'unique', 'candy', 'reverse', 'japan'];
const names = { sealed: '봉인 입찰', unique: '최저 유일가', candy: '깜짝 마감', reverse: '역경매', japan: '버티기' };
const rules = {
  sealed: '금액을 한 번만 써요. 가장 높은 사람이 이기고 두 번째 금액을 결과에 표시해요. 한 명만 참여하면 시작 금액을 표시해요. 같은 금액이면 먼저 낸 사람이 이겨요.',
  unique: '10원 단위로 서로 다른 금액을 5번까지 써요. 다른 사람과 겹치지 않은 가장 낮은 금액이 이겨요. 겹치는지는 마감 뒤 판정해요.',
  candy: '100원씩 더 높게 불러요. 마지막 1분 중 서버가 미리 정한 순간에 끝나요. 마감 시각은 끝난 뒤 확인할 수 있어요.',
  reverse: '가장 낮게 부른 사람이 이겨요. 100원 단위로 앞사람보다 낮게 부르고, 한 번에 너무 많이 내릴 수는 없어요. 마지막 1분 중 서버가 미리 정한 순간에 끝나요.',
  japan: '2분 동안 모인 뒤 15초마다 값이 올라요. 단계마다 버티기를 눌러야 남고, 놓치면 빠져요. 마지막까지 남은 한 사람이 이겨요.',
};
const secret = (m: Auction2Mode) => m === 'candy' || m === 'reverse';
const time = (iso: string) => new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(iso));

export function auction2Page(): Page {
  const el = h('div', { class: 'a2' });
  if (!featureOn('auction2')) return { el: h('p', {}, '업데이트 중이에요'), title: '이색 경매' };
  const panel = h('section', { id: 'a2-panel', role: 'tabpanel', 'aria-labelledby': 'a2-tab-sealed' });
  const message = h('p', { role: 'status', 'aria-live': 'polite' });
  const refresh = h('button', { class: 'btn btn--ghost btn--sm', type: 'button' }, '새로고침');
  let selected: Auction2Mode = 'sealed', data: Auction2Rooms | null = null, gone = false, pending = false, sending = false;
  const drafts = new Map<string, string>(), commitments = new Map<string, string>(); let skew = 0;
  const buttons = modes.map((mode, i) => {
    const b = h('button', { class: 'btn btn--ghost', type: 'button', role: 'tab', id: `a2-tab-${mode}`, 'aria-controls': 'a2-panel', 'aria-selected': String(i === 0), tabindex: i === 0 ? 0 : -1 }, names[mode]);
    b.addEventListener('click', () => choose(mode));
    b.hidden = i > 2; // 서버에 새 방식이 있을 때만 보인다
    b.addEventListener('keydown', (e) => {
      const on = modes.filter((_, k) => !buttons[k]!.hidden), len = on.length;
      const n = e.key === 'ArrowRight' ? (i + 1) % len : e.key === 'ArrowLeft' ? (i + len - 1) % len : e.key === 'Home' ? 0 : e.key === 'End' ? len - 1 : -1;
      if (n < 0) return; e.preventDefault(); choose(modes[n]!); buttons[n]!.focus();
    }); return b;
  });
  function choose(mode: Auction2Mode) {
    selected = mode;
    buttons.forEach((b, i) => { b.setAttribute('aria-selected', String(modes[i] === mode)); b.tabIndex = modes[i] === mode ? 0 : -1; });
    panel.setAttribute('aria-labelledby', `a2-tab-${mode}`); render();
  }
  const error = (e: unknown) => { message.textContent = tr(e instanceof Error ? e.message : '다시 시도해 주세요'); };
  function nickname() {
    const input = h('input', { class: 'input', id: 'a2-nickname', maxlength: 10, autocomplete: 'nickname', required: true });
    const save = h('button', { class: 'btn', type: 'submit' }, '닉네임 정하기');
    const form = h('form', { class: 'sheet a2-form' }, h('label', { for: 'a2-nickname' }, '닉네임 (2~10자 한글·영문·숫자·밑줄)'), input, save);
    form.addEventListener('submit', (e) => { e.preventDefault(); if (sending) return; sending = true; void withBusy(save, async () => {
      try {
        const saved = await api.raw<{ nickname: string }>('POST', '/v1/me/nickname', { nickname: input.value.trim() });
        try { localStorage.setItem('kkb-nick', saved.nickname); } catch { /* 서버 응답을 기준으로 표시 */ }
        sending = false; await load(); // 먼저 풀어야 다시 그린 입찰 단추가 바로 눌린다
      }
      catch (err) { error(err); } finally { sending = false; }
    }); }); return form;
  }
  function proof(r: Auction2Room) {
    const detail = h('details', { class: 'a2-proof' }, h('summary', {}, '마감 약속 확인'),
      h('p', {}, '약속값 (SHA-256)'), h('code', {}, r.commitment ?? ''));
    if (r.reveal) {
      const raw = `${r.id}:${r.reveal.endMs}:${r.reveal.nonce}`;
      const out = h('p', { role: 'status' }), check = h('button', { class: 'btn btn--ghost', type: 'button' }, '약속과 같은지 확인');
      check.addEventListener('click', () => void withBusy(check, async () => {
        try { const old = commitments.get(r.id); out.textContent = tr((!old || old === r.commitment) && await verifyCandy(r) ? '공개된 시각과 약속값이 같아요.' : '약속값이 맞지 않아요. 고객센터에 알려 주세요.'); }
        catch { out.textContent = tr('이 브라우저에서는 확인하지 못했어요.'); }
      }));
      detail.append(h('p', {}, '공개 원문 · 회차번호:UTC 밀리초:무작위 값'), h('code', {}, raw), h('p', {}, '이 원문을 UTF-8로 SHA-256 계산하면 위 약속값이 나와야 해요.'), check, out);
    } else detail.append(h('p', {}, '마감 뒤 원문을 공개해요. 이 약속값을 미리 보관해 두세요.'));
    return detail;
  }
  /** 버티기: 단계마다 단추 하나 */
  function holding(r: Auction2Room) {
    const entry = r.stage === 0, can = !!data!.nickname && !r.pressed && (entry || !!r.meIn);
    const press = h('button', { class: 'btn btn--block btn--primary', id: 'a2-hold', type: 'button', disabled: !can || sending }, r.pressed ? (entry ? '들어왔어요. 곧 시작해요' : '버텼어요. 다음 단계를 기다려요') : entry ? '참여하기' : r.meIn ? '버티기' : '이번 회차에서는 빠졌어요');
    press.addEventListener('click', () => { if (sending) return; sending = true; void withBusy(press, async () => {
      try { await api.auction2Bid(r.id, r.stagePrice!); message.textContent = ''; } catch (err) { error(err); } finally { sending = false; await load(true); }
    }); });
    return h('div', { class: 'a2-hold' }, h('p', { class: 'a2-hold__price num' }, fmtWon(r.stagePrice!)),
      h('div', { class: 'a2-hold__steps', role: 'img', 'aria-label': tr(`${r.stages}단계 중 ${r.stage}단계`) }, ...Array.from({ length: r.stages! }, (_, i) => h('i', { class: i < r.stage! ? 'is-on' : '' }))),
      h('p', {}, entry ? '시작까지 ' : '이 단계 끝까지 ', h('b', { class: 'num', id: 'a2-left' }), h('span', {}, ` · ${fmtNum(r.alive!)}명 남음`)), press);
  }
  function count() {
    const out = panel.querySelector('#a2-left'), r = data?.rooms.find((x) => x.mode === 'japan'); if (!out || !r?.stageEndsAt) return;
    const n = Math.max(0, Math.ceil((Date.parse(r.stageEndsAt) - Date.now() - skew) / 1000)); out.textContent = tr(n >= 60 ? `${Math.floor(n / 60)}분 ${n % 60}초` : `${n}초`);
  }
  function render() {
    if (!data || gone) return; const focus = document.activeElement?.id;
    const r = data.rooms.find((x) => x.mode === selected);
    const children: HTMLElement[] = [h('p', {}, rules[selected])];
    if (!data.nickname) children.push(nickname());
    if (r) {
      const last = r.mode === 'reverse', min = last ? Math.max(100, (r.top ?? r.startPrice) - r.drop!) : r.mode === 'candy' && r.top != null ? r.top + r.step : r.startPrice;
      const max = last ? (r.top == null ? r.startPrice : r.top - r.step) : r.maxAmount, first = last ? max : min;
      const full = r.mode === 'sealed' ? r.myAmounts.length >= 1 : r.mode === 'unique' ? r.myAmounts.length >= 5 : !!r.leaderMe;
      const input = h('input', { class: 'input', id: 'a2-amount', type: 'number', inputmode: 'numeric', required: true, min, max, step: r.step, value: drafts.get(r.id) ?? String(first), disabled: full || !data.nickname });
      input.addEventListener('input', () => drafts.set(r.id, input.value));
      const send = h('button', { class: 'btn', type: 'submit', disabled: full || !data.nickname || sending }, full ? (last ? '지금 내가 가장 낮아요' : '이번 입찰을 마쳤어요') : '무료로 입찰하기');
      const form = h('form', { class: 'a2-form' }, h('label', { for: 'a2-amount' }, last && max >= min ? `입찰 금액 (원) · ${fmtNum(min)}원부터 ${fmtNum(max)}원까지` : `입찰 금액 (원) · ${fmtNum(r.step)}원 단위`), input, send);
      form.addEventListener('submit', (e) => {
        e.preventDefault(); if (sending) return;
        const amount = Number(input.value); if (!Number.isSafeInteger(amount) || !input.checkValidity()) { input.reportValidity(); return; }
        sending = true;
        void withBusy(send, async () => {
          try { await api.auction2Bid(r.id, amount); drafts.delete(r.id); message.textContent = tr('입찰했어요. 돈이나 포인트는 쓰지 않아요.'); }
          catch (err) { error(err); }
          finally { sending = false; await load(); }
        });
      });
      children.push(h('section', { class: 'sheet' }, h('h2', {}, `${r.item.emoji} ${r.item.name}`), h('div', { class: 'a2-facts' },
        h('p', {}, `참가자 ${fmtNum(r.participantCount)}명 · 낙찰 포인트 최대 ${fmtNum(r.winPoints)}P`),
        r.mode === 'japan' ? null : h('p', {}, secret(r.mode) ? `${time(r.windowAt)} ~ ${time(r.latestAt)} 사이 깜짝 마감 (한국 시각)` : `${time(r.latestAt)} 마감 (한국 시각)`),
        r.mode === 'japan' ? null : secret(r.mode) ? h('p', {}, r.top == null ? `시작 ${fmtWon(r.startPrice)}` : last ? `지금 가장 낮은 값 ${fmtWon(r.top)} · ${r.leaderMe ? '나' : r.leader}` : `현재 최고 ${fmtWon(r.top)} · ${r.leaderMe ? '나' : r.leader}`) : h('p', {}, '마감 전에는 남의 금액과 순위를 보여 주지 않아요.'),
        r.mode === 'japan' ? null : h('p', {}, r.myAmounts.length ? `내 입찰: ${r.myAmounts.map(fmtWon).join(', ')}` : '아직 입찰하지 않았어요.')), r.mode === 'japan' ? holding(r) : form,
        secret(r.mode) ? proof(r) : null));
    } else children.push(h('p', {}, '지금은 열린 상품이 없어요. 잠시 뒤 다시 확인해 주세요.'));
    children.push(h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '지난 회차 · 최근 5개'), refresh),
      ...(data.history[selected]?.length ? data.history[selected]!.map((past) => h('article', { class: 'a2-result' },
        h('h3', {}, past.item.name), h('p', {}, time(past.endsAt!)), h('p', {}, past.winner ? `${past.winnerMe ? '나' : past.winner} · 표시 금액 ${fmtWon(past.price!)}` : '낙찰자가 없어요.'),
        past.winner ? h('p', {}, `지급 포인트 ${fmtNum(past.awardedPoints ?? 0)}P`) : null, secret(past.mode) ? proof(past) : null)) : [h('p', {}, '아직 지난 회차가 없어요.')])));
    set(panel, ...children); count(); if (focus === 'a2-hold') panel.querySelector<HTMLElement>('#a2-hold')?.focus();
  }
  const typing = () => { const a = document.activeElement; return a instanceof HTMLInputElement && panel.contains(a); };
  async function load(quiet = false) {
    if (pending || gone || (quiet && (sending || typing()))) return;
    pending = true;
    try {
      const next = await api.auction2Rooms(); if (gone) return;
      data = next; skew = Date.parse(next.now) - Date.now(); modes.forEach((m, i) => { buttons[i]!.hidden = !next.history[m]; });
      for (const r of next.rooms) if (r.commitment && !commitments.has(r.id)) commitments.set(r.id, r.commitment);
      // 오래 켜 두어도 약속값을 무한히 보관하지 않는다.
      if (commitments.size > 100) commitments.delete(commitments.keys().next().value!);
      if (!quiet || !typing()) render();
    } catch (e) {
      if (gone) return;
      error(e); if (!data) set(panel, retryView(() => void load()));
    } finally { pending = false; }
  }
  refresh.addEventListener('click', () => void withBusy(refresh, () => load()));
  set(el, h('p', { class: 'notice' }, '입찰·참여는 무료예요. 실제 결제·배송은 없어요. 낙찰 포인트는 모든 방식을 합쳐 한국 날짜로 하루 한 번, 하루 적립 상한 안에서 받아요.'),
    api.mode === 'mock' ? h('p', {}, '기기 안 미리보기예요. 실제 포인트는 적립되지 않아요.') : null,
    h('div', { class: 'a2-tabs', role: 'tablist', 'aria-label': '이색 경매 방식' }, ...buttons), message, panel);
  set(panel, loading(2)); void load(); let beats = 0;
  const timer = window.setInterval(() => { count(); if (!document.hidden && ++beats % (selected === 'japan' ? 2 : 5) === 0) void load(true); }, 1000);
  return { el, title: '이색 경매', dispose: () => { gone = true; clearInterval(timer); } };
}
