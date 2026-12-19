import '../auction2.css';
import { api, type Auction2Mode, type Auction2Room, type Auction2Rooms } from '../api/index.ts';
import { verifyCandy } from '../auction/auction2-proof.ts';
import { fmtNum, fmtWon, h, set, withBusy, tr, locale } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';

const modes: Auction2Mode[] = ['sealed', 'unique', 'candy'];
const names = { sealed: '봉인 입찰', unique: '최저 유일가', candy: '깜짝 마감' };
const rules = {
  sealed: '금액을 한 번만 써요. 가장 높은 사람이 이기고 두 번째 금액을 결과에 표시해요. 한 명만 참여하면 시작 금액을 표시해요. 같은 금액이면 먼저 낸 사람이 이겨요.',
  unique: '10원 단위로 서로 다른 금액을 5번까지 써요. 다른 사람과 겹치지 않은 가장 낮은 금액이 이겨요. 겹치는지는 마감 뒤 판정해요.',
  candy: '100원씩 더 높게 불러요. 마지막 1분 중 서버가 미리 정한 순간에 끝나요. 마감 시각은 끝난 뒤 확인할 수 있어요.',
};
const time = (iso: string) => new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(iso));

export function auction2Page(): Page {
  const el = h('div', { class: 'a2' });
  if (!featureOn('auction2')) return { el: h('p', {}, '지금은 쉬고 있는 기능이에요'), title: '이색 경매' };
  const panel = h('section', { id: 'a2-panel', role: 'tabpanel', 'aria-labelledby': 'a2-tab-sealed' });
  const message = h('p', { role: 'status', 'aria-live': 'polite' });
  const refresh = h('button', { class: 'btn btn--ghost', type: 'button' }, '새로고침');
  let selected: Auction2Mode = 'sealed', data: Auction2Rooms | null = null, gone = false, pending = false, sending = false;
  const drafts = new Map<string, string>(), commitments = new Map<string, string>();
  const buttons = modes.map((mode, i) => {
    const b = h('button', { class: 'btn btn--ghost', type: 'button', role: 'tab', id: `a2-tab-${mode}`, 'aria-controls': 'a2-panel', 'aria-selected': String(i === 0), tabindex: i === 0 ? 0 : -1 }, names[mode]);
    b.addEventListener('click', () => choose(mode));
    b.addEventListener('keydown', (e) => {
      const n = e.key === 'ArrowRight' ? (i + 1) % 3 : e.key === 'ArrowLeft' ? (i + 2) % 3 : e.key === 'Home' ? 0 : e.key === 'End' ? 2 : -1;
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
  function render() {
    if (!data || gone) return;
    const r = data.rooms.find((x) => x.mode === selected);
    const children: HTMLElement[] = [h('p', {}, rules[selected])];
    if (!data.nickname) children.push(nickname());
    if (r) {
      const min = r.mode === 'candy' && r.top != null ? r.top + r.step : r.startPrice;
      const full = r.mode === 'sealed' ? r.myAmounts.length >= 1 : r.mode === 'unique' ? r.myAmounts.length >= 5 : !!r.leaderMe;
      const input = h('input', { class: 'input', id: 'a2-amount', type: 'number', inputmode: 'numeric', required: true, min, max: r.maxAmount, step: r.step, value: drafts.get(r.id) ?? String(min), disabled: full || !data.nickname });
      input.addEventListener('input', () => drafts.set(r.id, input.value));
      const send = h('button', { class: 'btn', type: 'submit', disabled: full || !data.nickname || sending }, full ? '이번 입찰을 마쳤어요' : '무료로 입찰하기');
      const form = h('form', { class: 'a2-form' }, h('label', { for: 'a2-amount' }, `입찰 금액 (원) · ${fmtNum(r.step)}원 단위`), input, send);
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
      children.push(h('section', { class: 'sheet' }, h('h2', {}, `${r.item.emoji} ${r.item.name}`),
        h('p', {}, `참가자 ${fmtNum(r.participantCount)}명 · 낙찰 포인트 최대 ${fmtNum(r.winPoints)}P`),
        h('p', {}, r.mode === 'candy' ? `${time(r.windowAt)} ~ ${time(r.latestAt)} 사이 깜짝 마감 (한국 시각)` : `${time(r.latestAt)} 마감 (한국 시각)`),
        r.mode === 'candy' ? h('p', {}, r.top == null ? `시작 ${fmtWon(r.startPrice)}` : `현재 최고 ${fmtWon(r.top)} · ${r.leaderMe ? '나' : r.leader}`) : h('p', {}, '마감 전에는 남의 금액과 순위를 보여 주지 않아요.'),
        h('p', {}, r.myAmounts.length ? `내 입찰: ${r.myAmounts.map(fmtWon).join(', ')}` : '아직 입찰하지 않았어요.'), form,
        r.mode === 'candy' ? proof(r) : null));
    } else children.push(h('p', {}, '지금은 열린 상품이 없어요. 잠시 뒤 다시 확인해 주세요.'));
    children.push(h('section', { class: 'sheet' }, h('h2', {}, '지난 회차 · 최근 5개'),
      ...(data.history[selected].length ? data.history[selected].map((past) => h('article', { class: 'a2-result' },
        h('h3', {}, past.item.name), h('p', {}, time(past.endsAt!)), h('p', {}, past.winner ? `${past.winnerMe ? '나' : past.winner} · 표시 금액 ${fmtWon(past.price!)}` : '낙찰자가 없어요.'),
        past.winner ? h('p', {}, `지급 포인트 ${fmtNum(past.awardedPoints ?? 0)}P`) : null, past.mode === 'candy' ? proof(past) : null)) : [h('p', {}, '아직 지난 회차가 없어요.')])));
    set(panel, ...children);
  }
  async function load(quiet = false) {
    if (pending || gone || (quiet && (sending || panel.contains(document.activeElement)))) return;
    pending = true;
    try {
      const next = await api.auction2Rooms(); if (gone) return;
      data = next;
      for (const r of next.rooms) if (r.commitment && !commitments.has(r.id)) commitments.set(r.id, r.commitment);
      // 오래 켜 두어도 약속값을 무한히 보관하지 않는다.
      if (commitments.size > 100) commitments.delete(commitments.keys().next().value!);
      if (!quiet || !panel.contains(document.activeElement)) render();
    } catch (e) {
      if (gone) return;
      error(e); if (!data) set(panel, retryView(() => void load()));
    } finally { pending = false; }
  }
  refresh.addEventListener('click', () => void withBusy(refresh, () => load()));
  set(el, h('p', { class: 'notice' }, '입찰·참여는 무료예요. 실제 결제·배송은 없어요. 낙찰 포인트는 세 방식 합쳐 한국 날짜로 하루 한 번, 하루 적립 상한 안에서 받아요.'),
    api.mode === 'mock' ? h('p', {}, '기기 안 미리보기예요. 실제 포인트는 적립되지 않아요.') : null,
    h('div', { class: 'a2-tabs', role: 'tablist', 'aria-label': '이색 경매 방식' }, ...buttons), refresh, message, panel);
  set(panel, loading(2)); void load();
  const timer = window.setInterval(() => { if (!document.hidden) void load(true); }, 5000);
  return { el, title: '이색 경매', dispose: () => { gone = true; clearInterval(timer); } };
}
