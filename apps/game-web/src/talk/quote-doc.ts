/** 정식 견적서 화면: 양식 고르기 → 품목·조건·칸 고치기 → 인쇄(PDF로 저장)·톡으로 보내기. 대화 속 카드는 docCard */
import { acts, fmtWon, h, raw, set, toast, tr } from '../ui/dom.ts';
import { actBtn, dataUrl, roomHref, talkPage, txnId } from './session.ts';
import { roomTitle, type MatrixClient, type Msg, type Room } from './matrix.ts';
import { newNo, QDOC, QDOC_ANS, QFORMS, readDoc, statusOf, TEMPLATES, totals, type Act, type Field, type FieldKind, type QuoteDoc } from './app/quote-doc.ts';

const KIND_NAME: Record<FieldKind, string> = { text: '글', number: '숫자', date: '날짜', choice: '고르기', photo: '사진', check: '체크', sign: '서명란' };
const STATE: Record<string, string> = { sent: '보냄', ok: '승인', fix: '고쳐 달라', no: '거절', expired: '만료' };
const ACT_SAY: Record<Act, string> = { ok: '견적서를 승인했어요', fix: '견적서를 고쳐 달라고 했어요', no: '견적서를 거절했어요' };
const NEXT = 'kkb-qdoc-next'; // 고쳐서 새 판: 다음 화면으로 넘기는 값(이 탭에서만)
type Form = { name: string; doc: QuoteDoc };
const formsOf = (c: MatrixClient): Form[] => { const v = c.account.get(QFORMS)?.forms; return Array.isArray(v) ? (v as Form[]).filter((f) => typeof f?.name === 'string' && readDoc(f.doc)).slice(0, 30) : []; };

const blank = (tpl: string, now: number): QuoteDoc => { const t = TEMPLATES[tpl] ?? TEMPLATES.blank!; return { no: newNo(now), rev: 1, title: `${tr(t.name)} ${tr('견적서')}`, tpl, items: t.items.map((i) => ({ ...i })), vat: 'excl', round: 10, off: 0, rush: 0, validDays: 14, pay: '', deliver: '', as: '', fields: t.fields.map((f) => ({ ...f })), supplier: { name: '', ceo: '', bizNo: '', addr: '', tel: '' }, at: now }; };

/** 견적서 한 장(카드·인쇄 같이 씀). 금액은 품목으로 다시 계산한다 */
function sheet(d: QuoteDoc, stamp: string | null) {
  const t = totals(d), won = (n: number) => fmtWon(n), until = new Date(d.at + d.validDays * 86_400_000).toLocaleDateString();
  return h('div', { class: 'qd' }, h('div', { class: 'qd-top' }, h('h3', {}, raw(d.title)), h('small', { class: 'num' }, `${d.no} · ${tr('{0}판').replace('{0}', String(d.rev))}`)),
    h('dl', { class: 'qd-sup' }, ...([['상호', d.supplier.name], ['대표', d.supplier.ceo], ['사업자번호', d.supplier.bizNo], ['주소', d.supplier.addr], ['전화', d.supplier.tel]] as const).filter(([, v]) => v).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, raw(v))])),
    stamp ? h('img', { class: 'qd-stamp', src: stamp, alt: tr('도장') }) : null,
    h('table', { class: 'qd-items' }, h('thead', {}, h('tr', {}, ...['품목', '수량', '단가', '금액'].map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, ...d.items.map((i) => h('tr', {}, h('td', {}, raw(i.name + (i.free ? ` (${tr('면세')})` : ''))), h('td', { class: 'num' }, raw(`${i.qty.toLocaleString()}${i.unit}`)), h('td', { class: 'num' }, won(i.price)), h('td', { class: 'num' }, won(i.qty * i.price)))))),
    h('dl', { class: 'qd-sum' }, h('dt', {}, '공급가액'), h('dd', { class: 'num' }, won(t.supply)), h('dt', {}, d.vat === 'excl' ? '부가세(10%, 별도)' : '부가세(10%, 포함)'), h('dd', { class: 'num' }, won(t.vat)),
      t.free ? h('dt', {}, '면세') : null, t.free ? h('dd', { class: 'num' }, won(t.free)) : null, d.off ? h('dt', {}, '할인') : null, d.off ? h('dd', {}, `${d.off}%`) : null, d.rush ? h('dt', {}, '급한 일 할증') : null, d.rush ? h('dd', {}, `${d.rush}%`) : null,
      t.cut ? h('dt', {}, '끝자리 절사') : null, t.cut ? h('dd', { class: 'num' }, `-${won(t.cut)}`) : null, h('dt', { class: 'qd-total' }, '합계'), h('dd', { class: 'qd-total num' }, won(t.total))),
    ...d.fields.filter((f) => !f.hidden).map((f) => h('p', { class: 'qd-field' }, h('b', {}, raw(f.label)), ' ', f.customer || f.kind === 'sign' ? h('span', { class: 'qd-blank' }, f.kind === 'check' ? '□' : '') : raw(f.kind === 'check' ? (f.value ? '✓' : '□') : f.value))),
    ...([['결제 조건', d.pay], ['납품 조건', d.deliver], ['A/S', d.as]] as const).filter(([, v]) => v).map(([k, v]) => h('p', { class: 'qd-field' }, h('b', {}, k), ' ', raw(v))),
    h('p', { class: 'muted' }, `${tr('유효기간')} ${until}`));
}
async function stampSrc(c: MatrixClient, mxc?: string) { if (!mxc) return null; try { return await dataUrl(await c.image(mxc)); } catch { return null; } }
/** 인쇄 창에서 'PDF로 저장'을 고르면 PDF가 된다 */
async function printDoc(c: MatrixClient, d: QuoteDoc) {
  const box = h('div', { class: 'qd-print' }, sheet(d, await stampSrc(c, d.stamp))); document.body.append(box); document.documentElement.classList.add('qd-printing');
  const done = () => { box.remove(); document.documentElement.classList.remove('qd-printing'); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done); window.print(); setTimeout(done, 60_000);
}

/** 대화 속 견적서 카드와 답 */
export function docCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  const ans = m.content?.[QDOC_ANS] as { no?: unknown; rev?: unknown; act?: unknown } | undefined;
  if (ans && typeof ans.no === 'string') return h('p', { class: 'is-gone' }, raw(`${ans.no} · ${tr(ACT_SAY[ans.act as Act] ?? '')}`));
  const d = m.deleted ? null : readDoc(m.content?.[QDOC]); if (!d) return null;
  const me = c.session.userId, answers = r.msgs.flatMap((x) => { const a = x.content?.[QDOC_ANS] as { no?: unknown; rev?: unknown; act?: unknown } | undefined; return a && typeof a.no === 'string' && typeof a.rev === 'number' && ['ok', 'fix', 'no'].includes(a.act as string) ? [{ sender: x.sender, no: a.no, rev: a.rev, act: a.act as Act }] : []; });
  const st = statusOf(d, answers, m.sender, Date.now()), newer = r.msgs.some((x) => { const y = x.content?.[QDOC] as { no?: unknown; rev?: unknown } | undefined; return y?.no === d.no && typeof y.rev === 'number' && y.rev > d.rev; });
  const answer = (act: Act) => actBtn(STATE[act]!, act === 'ok' ? 'btn--sm' : 'btn--line btn--sm', async () => { await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `${d.no} ${tr(ACT_SAY[act])}`, [QDOC_ANS]: { no: d.no, rev: d.rev, act } }, txnId()); });
  const box = h('div', { class: 'talk-file qd-card' }, h('span', { class: 'qd-st', 'data-s': newer ? 'old' : st }, newer ? tr('새 판이 있어요') : tr(STATE[st]!)), sheet(d, null),
    h('div', { class: 'ml-qty' }, actBtn('인쇄·PDF', 'btn--line btn--sm', async () => printDoc(c, d)),
      !newer && m.sender !== me && st === 'sent' ? answer('ok') : null, !newer && m.sender !== me && st === 'sent' ? answer('fix') : null, !newer && m.sender !== me && st === 'sent' ? answer('no') : null,
      !newer && m.sender === me ? actBtn('고쳐서 새 판 보내기', 'btn--line btn--sm', async () => { sessionStorage.setItem(NEXT, JSON.stringify({ doc: { ...d, rev: d.rev + 1 }, room: r.id })); location.hash = '#/quote-doc'; }) : null));
  if (d.stamp) void stampSrc(c, d.stamp).then((src) => { if (src) box.querySelector('.qd-sup')?.after(h('img', { class: 'qd-stamp', src, alt: tr('도장') })); });
  return box;
}

/** #/quote-doc: 견적서 만들기 */
export function quoteDocPage() {
  let d: QuoteDoc | null = null, to = '';
  const body = h('div', { class: 'qd-build' }), sum = h('div', { class: 'qd-live', 'aria-live': 'polite' });
  const live = () => { if (!d) return; const t = totals(d); set(sum, h('span', {}, tr('공급가액'), ' ', h('b', { class: 'num' }, fmtWon(t.supply))), h('span', {}, tr('부가세'), ' ', h('b', { class: 'num' }, fmtWon(t.vat))), h('span', {}, tr('합계'), ' ', h('strong', { class: 'num' }, fmtWon(t.total)))); };
  const inp = (v: string | number, on: (s: string) => void, attrs: Record<string, unknown> = {}) => { const el = h('input', { class: 'inp', value: String(v), ...attrs }) as HTMLInputElement; el.addEventListener('input', () => { on(el.value); live(); }); return el; };
  const area = (label: string, v: string, on: (s: string) => void) => { const el = h('textarea', { class: 'inp', rows: 2, maxlength: 200, 'aria-label': label }) as HTMLTextAreaElement; el.value = v; el.addEventListener('input', () => on(el.value)); return h('label', { class: 'field' }, label, el); };
  const draw = (c: MatrixClient) => {
    if (!d) return; const x = d;
    const pick = h('select', { class: 'inp', 'aria-label': '양식' }, h('option', { value: '' }, '양식 바꾸기'), ...Object.entries(TEMPLATES).map(([k, t]) => h('option', { value: `t:${k}` }, t.name)), ...formsOf(c).map((f, i) => h('option', { value: `m:${i}` }, `${tr('내 양식')} · ${f.name}`))) as HTMLSelectElement;
    pick.addEventListener('change', () => { const v = pick.value; if (!v) return; const keep = { no: x.no, rev: x.rev, at: Date.now() }; d = v.startsWith('t:') ? { ...blank(v.slice(2), Date.now()), supplier: x.supplier, ...keep } : { ...formsOf(c)[Number(v.slice(2))]!.doc, ...keep }; draw(c); });
    const items = h('div', { class: 'qd-rows' }, ...x.items.map((i, k) => h('div', { class: 'qd-row' }, inp(i.name, (s) => { i.name = s; }, { 'aria-label': '품목', maxlength: 80, placeholder: tr('품목') }), inp(i.qty, (s) => { i.qty = Math.max(0, Number(s) || 0); }, { type: 'number', min: 0, 'aria-label': '수량', class: 'inp qd-n' }),
      inp(i.unit, (s) => { i.unit = s; }, { 'aria-label': '단위', maxlength: 10, class: 'inp qd-u', placeholder: tr('단위') }), inp(i.price, (s) => { i.price = Math.max(0, Number(s) || 0); }, { type: 'number', min: 0, 'aria-label': '단가', class: 'inp qd-p' }),
      h('label', { class: 'ml-check' }, (() => { const el = h('input', { type: 'checkbox', checked: !!i.free }) as HTMLInputElement; el.addEventListener('change', () => { if (el.checked) i.free = true; else delete i.free; live(); }); return el; })(), '면세'),
      h('button', { type: 'button', class: 'btn btn--line btn--sm', 'aria-label': tr('품목 지우기'), onclick: () => { x.items.splice(k, 1); draw(c); } }, '✕'))),
      h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: () => { if (x.items.length < 100) x.items.push({ name: '', qty: 1, unit: '', price: 0 }); draw(c); } }, '+ 품목'));
    const kind = h('select', { class: 'inp', 'aria-label': '칸 종류' }, ...Object.entries(KIND_NAME).map(([k, n]) => h('option', { value: k }, n))) as HTMLSelectElement;
    const fields = h('div', { class: 'qd-rows' }, ...x.fields.map((f: Field, k) => h('div', { class: 'qd-row' }, inp(f.label, (s) => { f.label = s; }, { 'aria-label': '칸 이름', maxlength: 40 }), h('small', {}, KIND_NAME[f.kind]),
      f.customer || f.kind === 'sign' || f.kind === 'photo' ? h('small', { class: 'muted' }, '고객이 채움') : inp(f.value, (s) => { f.value = s; }, { 'aria-label': '값', maxlength: 300, type: f.kind === 'number' ? 'number' : f.kind === 'date' ? 'date' : 'text' }),
      h('label', { class: 'ml-check' }, (() => { const el = h('input', { type: 'checkbox', checked: !!f.hidden }) as HTMLInputElement; el.addEventListener('change', () => { if (el.checked) f.hidden = true; else delete f.hidden; }); return el; })(), '숨기기'),
      h('button', { type: 'button', class: 'btn btn--line btn--sm', 'aria-label': tr('위로'), disabled: k === 0, onclick: () => { [x.fields[k - 1], x.fields[k]] = [x.fields[k]!, x.fields[k - 1]!]; draw(c); } }, '↑'),
      h('button', { type: 'button', class: 'btn btn--line btn--sm', 'aria-label': tr('칸 지우기'), onclick: () => { x.fields.splice(k, 1); draw(c); } }, '✕'))),
      h('div', { class: 'qd-row' }, kind, h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: () => { if (x.fields.length < 40) x.fields.push({ id: `f${Date.now() % 1e6}`, label: tr(KIND_NAME[kind.value as FieldKind]), kind: kind.value as FieldKind, value: '', ...(['sign', 'photo'].includes(kind.value) ? { customer: true } : {}) }); draw(c); } }, '+ 칸')));
    const sel = (label: string, v: string | number, opts: [string, string][], on: (s: string) => void) => { const el = h('select', { class: 'inp', 'aria-label': label }, ...opts.map(([k, n]) => h('option', { value: k, selected: String(v) === k }, n))) as HTMLSelectElement; el.addEventListener('change', () => { on(el.value); live(); }); return h('label', { class: 'field' }, label, el); };
    const rooms = [...c.rooms.values()].filter((r) => !r.invite).sort((a, b) => (b.msgs.at(-1)?.ts ?? 0) - (a.msgs.at(-1)?.ts ?? 0)).slice(0, 30);
    const room = h('select', { class: 'inp', 'aria-label': '보낼 대화' }, h('option', { value: '' }, '보낼 대화 고르기'), ...rooms.map((r) => h('option', { value: r.id, selected: r.id === to }, roomTitle(r, c.session.userId)))) as HTMLSelectElement;
    room.addEventListener('change', () => { to = room.value; });
    const stampIn = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' }) as HTMLInputElement;
    stampIn.addEventListener('change', () => void (async () => { const f = stampIn.files?.[0]; if (!f) return; if (f.size > 2_000_000) { toast('도장 이미지는 2MB까지예요.', 'err'); return; } x.stamp = await c.upload(f, 'stamp.png'); toast('도장을 넣었어요.'); })().catch(() => toast('도장을 올리지 못했어요.', 'err')));
    set(body, h('section', { class: 'sheet' }, h('div', { class: 'qd-top' }, pick, h('small', { class: 'num' }, `${x.no} · ${tr('{0}판').replace('{0}', String(x.rev))}`)), h('label', { class: 'field' }, '제목', inp(x.title, (s) => { x.title = s; }, { maxlength: 80 }))),
      h('section', { class: 'sheet' }, h('h2', {}, '공급자'), ...([['상호', 'name', 60], ['대표', 'ceo', 30], ['사업자번호', 'bizNo', 12], ['주소', 'addr', 100], ['전화', 'tel', 20]] as const).map(([l, k, n]) => h('label', { class: 'field' }, l, inp(x.supplier[k], (s) => { x.supplier[k] = s; }, { maxlength: n }))), h('label', { class: 'field' }, '도장 이미지', stampIn), h('p', { class: 'muted' }, '공급자 정보는 견적서에서 숨길 수 없어요.')),
      h('section', { class: 'sheet' }, h('h2', {}, '품목'), items),
      h('section', { class: 'sheet qd-opts' }, sel('부가세', x.vat, [['excl', '별도'], ['incl', '포함']], (s) => { x.vat = s as QuoteDoc['vat']; }), sel('끝자리 절사', x.round, [['1', '안 함'], ['10', '10원'], ['100', '100원'], ['1000', '1,000원']], (s) => { x.round = Number(s) as QuoteDoc['round']; }),
        h('label', { class: 'field' }, '할인(%)', inp(x.off, (s) => { x.off = Math.min(90, Math.max(0, Number(s) || 0)); }, { type: 'number', min: 0, max: 90 })), h('label', { class: 'field' }, '급한 일 할증(%)', inp(x.rush, (s) => { x.rush = Math.min(100, Math.max(0, Number(s) || 0)); }, { type: 'number', min: 0, max: 100 })),
        h('label', { class: 'field' }, '유효기간(일)', inp(x.validDays, (s) => { x.validDays = Math.min(365, Math.max(1, Number(s) || 14)); }, { type: 'number', min: 1, max: 365 }))),
      h('section', { class: 'sheet' }, h('h2', {}, '조건'), area('결제 조건', x.pay, (s) => { x.pay = s; }), area('납품 조건', x.deliver, (s) => { x.deliver = s; }), area('A/S', x.as, (s) => { x.as = s; })),
      h('section', { class: 'sheet' }, h('h2', {}, '칸'), h('p', { class: 'muted' }, '칸을 더하거나 숨기고 순서를 바꿔요. 합계와 부가세 식은 바꿀 수 없어요.'), fields),
      sum,
      h('section', { class: 'sheet qd-acts' }, acts(actBtn('내 양식으로 저장', 'btn--line', async () => {
        const name = prompt(tr('양식 이름'), x.title)?.trim(); if (!name) return;
        await c.setAccount(QFORMS, { forms: [...formsOf(c).filter((f) => f.name !== name), { name: name.slice(0, 30), doc: { ...x, fields: x.fields.map((f) => ({ ...f, value: f.customer ? '' : f.value })) } }].slice(-30) }); toast('내 양식으로 저장했어요.'); draw(c);
      }), actBtn('인쇄·PDF', 'btn--line', async () => printDoc(c, x))), room, actBtn('톡으로 보내기', 'btn--block', async () => {
        if (!to) throw new Error(tr('보낼 대화를 골라 주세요.')); if (!x.items.length || x.items.some((i) => !i.name.trim())) throw new Error(tr('품목 이름을 넣어 주세요.'));
        const send = { ...x, at: Date.now() }; if (!readDoc(send)) throw new Error(tr('견적서 값을 다시 확인해 주세요.'));
        await c.event(to, 'm.room.message', { msgtype: 'm.text', body: `${tr('견적서')} ${send.no} · ${fmtWon(totals(send).total)}`, [QDOC]: send }, txnId());
        toast('견적서를 보냈어요.'); location.hash = roomHref(to);
      })));
    live();
  };
  return talkPage('견적서 만들기', (c) => {
    if (!d) { const next = sessionStorage.getItem(NEXT); sessionStorage.removeItem(NEXT); const v = next ? JSON.parse(next) as { doc?: unknown; room?: string } : null, got = readDoc(v?.doc); d = got ? { ...got, at: Date.now() } : blank('clean', Date.now()); to = v?.room ?? ''; draw(c); }
    return [body];
  });
}
