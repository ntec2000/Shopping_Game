import { api } from '../api/index.ts';
import { h, tr, locale } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { addDays, badge, kstDate, REGIONS, safeHref, type EventItem, type EventKind, type EventsQuery } from '../events/events.ts';

const WEEK = '일월화수목금토';
const KIND_ICON: Record<EventKind, string> = { show: '🎭', festival: '🎪' };

/** 전국 공연·행사: 날짜 띠 + 지역 + 종류로 고르고, 표는 원래 사이트(KOPIS·대한민국 구석구석)로 이어 준다 */
export function eventsPage(): Page {
  const today = kstDate();
  const q: EventsQuery & { day?: string } = {};
  let seq = 0;

  // 날짜 띠: "30일 전체" + 오늘부터 14일. 주말은 민트
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const dayBtn = (d: string | null) => {
    const w = d ? new Date(`${d}T12:00:00Z`).getUTCDay() : -1; // 날짜만 쓰므로 시간대 영향 없음
    const b = h('button', { type: 'button', class: `evday${w === 0 || w === 6 ? ' evday--wkend' : ''}`, 'aria-pressed': String(d === null), 'data-day': d ?? '' },
      d ? h('small', {}, d === today ? '오늘' : WEEK[w]!) : h('small', {}, '앞으로'),
      h('b', { class: 'num' }, d ? String(Number(d.slice(8))) : '30일'));
    b.addEventListener('click', () => { q.day = d ?? undefined; q.from = d ?? undefined; q.to = d ?? undefined; mark(strip, b); void load(); });
    return b;
  };
  const strip = h('div', { class: 'evstrip', role: 'group', 'aria-label': '날짜 고르기' }, dayBtn(null), ...days.map(dayBtn));

  const chip = (label: string, on: boolean, fn: () => void) => {
    const b = h('button', { type: 'button', class: 'evchip', 'aria-pressed': String(on) }, label);
    b.addEventListener('click', () => { fn(); mark(b.parentElement!, b); void load(); });
    return b;
  };
  const regions = h('div', { class: 'evchips', role: 'group', 'aria-label': '지역' },
    chip('전국', true, () => { q.region = undefined; }), ...REGIONS.map((r) => chip(r, false, () => { q.region = r; })));
  const kinds = h('div', { class: 'evseg', role: 'group', 'aria-label': '종류' },
    chip('전체', true, () => { q.kind = undefined; }), chip('🎭 공연', false, () => { q.kind = 'show'; }), chip('🎪 축제·행사', false, () => { q.kind = 'festival'; }));

  const note = h('p', { class: 'evnote', hidden: true });
  const count = h('span', { class: 'muted num', 'aria-live': 'polite' });
  const list = h('ul', { class: 'evlist' });
  const foot = h('footer', { class: 'evfoot' });

  async function load() {
    const my = ++seq;
    list.setAttribute('aria-busy', 'true');
    try {
      const f = await api.events({ region: q.region, kind: q.kind, from: q.from, to: q.to });
      if (my !== seq) return; // 늦게 온 옛 응답은 버림
      if (!f.on) { list.replaceChildren(h('li', { class: 'evempty' }, '지금은 공연·행사 소식을 쉬고 있어요.')); count.textContent = ''; return; }
      note.hidden = !f.sample;
      note.textContent = tr('지금은 예시 데이터예요. 실제 공연·행사가 아니에요.');
      count.textContent = tr(`${f.total ?? f.items.length}개`);
      list.replaceChildren(...(f.items.length ? f.items.map((e) => card(e, today)) : [h('li', { class: 'evempty' }, '고른 조건에 맞는 공연·행사가 없어요. 날짜를 "30일"로 넓혀 보세요.')]));
      const at = f.updatedAt ? new Date(f.updatedAt).toLocaleString(locale(), { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      foot.replaceChildren(
        h('p', {}, at ? `${at} 기준 정보예요. 일정은 바뀔 수 있으니 예매 전에 원래 사이트에서 확인하세요.` : ''),
        ...(f.credits ?? []).map((c) => h('p', {}, '출처: ', safeHref(c.href) ? h('a', { href: c.href, target: '_blank', rel: 'noopener noreferrer' }, c.name) : c.name)));
    } catch {
      if (my === seq) list.replaceChildren(h('li', { class: 'evempty' }, '불러오지 못했어요. 잠시 후 다시 열어 주세요.'));
    } finally { if (my === seq) list.removeAttribute('aria-busy'); }
  }
  void load();

  const el = h('div', { class: 'evpage' },
    h('section', { class: 'sheet evhead', 'aria-labelledby': 'ev-h' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'ev-h' }, '전국 공연·행사'), count),
      strip, regions, kinds, note),
    list, foot);
  return { title: '공연·행사', el, dispose: () => { seq++; } };
}

function mark(group: Element, on: Element) { for (const b of group.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === on)); }

const md = (d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8))}`;

/** 티켓 모양 카드: 왼쪽 꼬리표에 시작일·D-day, 오른쪽에 이름·장소 */
function card(e: EventItem, today: string) {
  const href = safeHref(e.href), b = badge(e, today), live = b === '진행 중' || b.startsWith('오늘');
  const body = [
    h('div', { class: `evstub${live ? ' evstub--live' : ''}` }, h('b', { class: 'num' }, live ? `~${md(e.end)}` : md(e.start)), h('small', {}, b)), // 진행 중이면 끝나는 날
    h('div', { class: 'evmain' },
      h('p', { class: 'evtitle' }, h('span', { 'aria-hidden': 'true' }, KIND_ICON[e.kind] ?? '📍', ' '), e.title),
      h('p', { class: 'evmeta' }, e.place || e.region),
      h('p', { class: 'evtags' }, h('span', { class: 'evtag' }, e.region), e.genre ? h('span', { class: 'evtag' }, e.genre) : null,
        h('span', { class: 'evdates num' }, e.start === e.end ? md(e.start) : `${md(e.start)} ~ ${md(e.end)}`))),
  ];
  if (!href) return h('li', {}, h('div', { class: 'evcard' }, ...body));
  const a = h('a', { class: 'evcard', href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${e.title}, 원래 사이트에서 자세히 보기` }, ...body);
  a.addEventListener('click', (ev) => { const o = window.KakkabaBridge?.openUrl; if (o) { ev.preventDefault(); o(href); } }); // 앱 안에서는 바깥 브라우저로
  return h('li', {}, a);
}
