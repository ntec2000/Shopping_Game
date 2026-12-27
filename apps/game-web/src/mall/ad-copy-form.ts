/** 광고 문구 8칸 입력. 규칙과 잇는 순서는 ad-copy.ts, 여기는 칸과 미리 보기만 */
import { fmtNum, h, raw, set, toast, tr } from '../ui/dom.ts';
import { blankCopy, GUIDES, makeCopy, offRate, type Made, type Money } from './ad-copy.ts';
import { pickOne } from './editor.ts';
import { btn } from './ui.ts';
import './ad-copy.css';

export function copyForm(firstDay: string, lastDay: () => string) {
  let c = blankCopy(firstDay), ownFrom = false; const cells: HTMLElement[] = [], says: HTMLElement[] = [];
  const say = (bad: { say: string; word?: string }) => bad.word ? `${tr(bad.say)} (${bad.word})` : tr(bad.say);
  type Text = 'hook' | 'tell' | 'item' | 'limit' | 'end';
  const text = (key: Text, label: string, max: number, hint: string) => { const e = h('input', { class: 'inp', maxlength: max, 'aria-label': label, placeholder: hint }); e.oninput = () => { c[key] = e.value; paint(); }; return e; };
  const cash = (key: 'price' | 'was') => { const e = h('input', { class: 'inp', type: 'number', min: 1, step: 1, inputmode: 'numeric' }); e.oninput = () => { c[key] = Number(e.value) || 0; paint(); }; return e; };
  const date = (key: 'from' | 'to') => { const e = h('input', { class: 'inp', type: 'date', value: c[key] }); e.onchange = () => { c[key] = e.value; if (key === 'from') ownFrom = true; paint(); }; return e; };
  const tick = (key: 'open' | 'wasOk', label: string) => { const e = h('input', { type: 'checkbox' }); e.onchange = () => { c[key] = e.checked; paint(); }; return { e, el: h('label', { class: 'ml-check' }, e, h('span', {}, label)) }; };
  const guide = (key: 'guide1' | 'guide2', label: string) => { const e = pickOne(label, [...GUIDES.map((g) => [g, g] as const), ['', '넣지 않기']], c[key]); e.onchange = () => { c[key] = e.value; paint(); }; return e; };
  const field = (label: string, e: HTMLElement) => h('label', { class: 'field' }, label, e);

  const hook = text('hook', '첫 줄', 40, '예: 갓 구운 소금빵 나오는 시간'), tell = text('tell', '예고', 60, '예: 아침마다 굽는 빵과 가격을 알려 드려요'), end = text('end', '마무리', 60, '예: 가게 화면에서 오늘 메뉴를 보세요');
  const item = text('item', '상품이나 소식', 30, '예: 소금빵'), limit = text('limit', '조건', 40, '예: 한 사람 2개까지, 포장만');
  const money = pickOne('가격 종류', [['won', '가격 있음'], ['free', '무료'], ['none', '가격 없는 소식']], c.money), price = cash('price'), was = cash('was'), sure = tick('wasOk', '최근 20일 동안 실제로 판 가장 낮은 가격이 맞아요');
  const off = h('small', { class: 'adc-off', role: 'status' }), prices = h('div', { class: 'ml-two' }, field('지금 가격 (원)', price), field('원래 가격 (선택)', was));
  money.onchange = () => { c.money = money.value as Money; paint(); };
  const from = date('from'), to = date('to'), open = tick('open', '끝나는 날 없이 계속해요'), toField = field('끝나는 날', to), g1 = guide('guide1', '첫째 안내'), g2 = guide('guide2', '둘째 안내');
  const fact = h('input', { type: 'checkbox' });

  const cell = (name: string, help: string, must: boolean, ...body: HTMLElement[]) => {
    const err = h('p', { class: 'adc-bad', role: 'alert', hidden: true }), n = cells.length + 1;
    const li = h('li', { class: must ? 'is-must' : '' }, h('div', { class: 'adc-h' }, h('i', { class: 'num', 'aria-hidden': 'true' }, String(n)), h('b', {}, name), h('small', {}, must ? '꼭 적기' : '선택')), h('p', { class: 'muted' }, help), ...body, err);
    cells.push(li); says.push(err); return li;
  };
  const list = h('ol', { class: 'adc' },
    cell('첫 줄', '띠 광고의 제목이에요. 손님에게 가장 쓸모 있는 사실 하나만 적어요.', true, hook),
    cell('예고', '이 광고에서 무엇을 알려 주는지 한 줄로 적어요.', false, tell),
    cell('본문 1: 상품과 가격', '할인율은 두 가격으로 앱이 셈해요.', true, item, money, prices, sure.el, off),
    cell('첫째 안내', '궁금하게만 만드는 말 대신, 어디서 확인하는지 알려요.', false, g1),
    cell('본문 2: 기간', '이 가격이나 소식이 맞는 날이에요.', true, h('div', { class: 'ml-two' }, field('시작하는 날', from), toField), open.el),
    cell('둘째 안내', '더 물어볼 곳을 알려요.', false, g2),
    cell('본문 3: 조건', '수량, 요일, 포장 같은 조건이에요. 없으면 \'조건 없음\'이라고 적어요.', true, limit),
    cell('마무리', '손님이 할 일을 하나만 적어요.', false, end));

  const title = h('b', { class: 'adsl__t' }), body = h('small', { class: 'adsl__s' }), full = h('p', { class: 'adc-full' });
  const copy = btn('전체 글 복사', 'btn--ghost btn--block', async () => { const m = read(); await navigator.clipboard.writeText(m.full).catch(() => { throw new Error('복사하지 못했어요. 글을 길게 눌러 복사해 주세요.'); }); toast('복사했어요.'); });
  const look = h('div', { class: 'adc-look' }, h('h4', {}, '미리 보기'), h('div', { class: 'adsl' }, h('span', { class: 'adsl__label' }, '광고'), title, body),
    h('details', { class: 'adc-more' }, h('summary', {}, '8칸을 모두 이은 전체 글'), h('p', { class: 'muted' }, '띠 광고에는 첫 줄과 상품, 가격, 기간, 조건만 나와요. 전체 글은 복사해서 가게 소식이나 짧은 영상 대본으로 쓰세요.'), full, copy));

  const mark = (n: number, word = '') => cells.forEach((li, i) => { const on = i + 1 === n; li.classList.toggle('is-bad', on); says[i]!.hidden = !on; set(says[i]!, on ? raw(word) : null); });
  function paint() {
    const m = makeCopy(c, lastDay()), pct = offRate(c), sale = c.money === 'won' && c.was > 0;
    prices.hidden = c.money !== 'won'; sure.el.hidden = !sale; off.hidden = !sale;
    set(off, pct ? raw(tr('{0}% 할인으로 보여요.').replace('{0}', fmtNum(pct))) : '원래 가격을 확인하기 전에는 할인율이 보이지 않아요.');
    toField.hidden = c.open;
    set(title, m.title ? raw(m.title) : '첫 줄이 여기에 보여요'); set(body, m.body ? raw(m.body) : null); set(full, raw(m.full)); mark(0);
  }
  /** 빠진 칸이 있으면 그 칸을 보여 주고 멈춘다 */
  function read(): Made {
    const m = makeCopy(c, lastDay()); if (!m.bad) { mark(0); return m; }
    const word = say(m.bad), li = cells[m.bad.cell - 1]!; mark(m.bad.cell, word); li.querySelector<HTMLElement>('.inp')?.focus({ preventScroll: true }); li.scrollIntoView({ block: 'center' });
    throw new Error(word);
  }
  const clear = () => {
    c = blankCopy(from.value); for (const e of [hook, tell, item, limit, end, price, was, to]) e.value = '';
    money.value = c.money; g1.value = c.guide1; g2.value = c.guide2; sure.e.checked = open.e.checked = fact.checked = false; paint();
  };
  paint();
  return {
    el: h('div', { class: 'adc-box' }, list, look, h('label', { class: 'ml-check' }, fact, h('span', {}, '가격, 기간, 조건이 모두 사실이에요'))),
    value: () => { const m = read(); if (!fact.checked) { fact.focus(); throw new Error('가격, 기간, 조건이 사실인지 확인하고 표시해 주세요.'); } return m; },
    /** 광고 날을 바꾸면 손대지 않은 시작하는 날도 따라간다 */
    start: (d: string) => { if (!ownFrom) { c.from = from.value = d; } paint(); }, clear,
  };
}
