/** 통계 화면 한 벌: 광고주·매장·관리자·게시판·스토리·단톡방이 같이 쓴다. 큰 숫자와 지난 기간 비교, 선 그래프, 48시간 막대, 순위, 들어온 길, 보는 사람 */
import './stats.css';
import './glass.css';
import { fmtNum, h, locale, raw, set, svg, toast, tr, type Child } from '../ui/dom.ts';
import { APP_FONT } from '../ui/font.ts';
import { axis, chart, tip } from './echart.ts';
import { rise, settle } from './rise.ts';
import { change, daysFrom, goodTimes, isEmpty, knownTop, rate, sheetRows, toCsv, type Dim, type Stat } from './calc.ts';

export const NAMES: Record<string, string> = {
  view: '방문', item: '상품 보기', talk: '톡 문의', coupon: '쿠폰 받기', ask: '상품 문의', order: '주문', used: '쿠폰 사용', book: '예약', show: '노출', click: '누름', read: '글 읽기', share: '공유',
  join: '새 회원', active: '활동 회원', earned: '적립 포인트', spent: '쓴 포인트', member: '월정액 시작', msg: '쓴 글', talker: '말한 사람', joined: '들어온 사람',
};
const SRC: Record<string, string> = { '': '바로 들어옴', home: '홈', search: '검색', chat: '톡 대화', feed: '마이 스토리', story: '스토리', map: '지도', qr: 'QR', share: '공유 링크', ad: '광고', board: '게시판', mall: '쇼핑몰' };
const DIM: Record<Dim, string> = { sex: '남녀', age: '나이대', region: '지역' };
const week = (d: number, weekday: 'short' | 'long') => new Date(Date.UTC(2024, 0, 1 + d)).toLocaleDateString(locale(), { weekday, timeZone: 'UTC' }); // 0 = 월요일
/** 글 틀의 {0}, {1}을 채운다. 값은 번역하지 않는다 */
export const say = (t: string, ...v: (string | number)[]) => v.reduce<string>((s, x, i) => s.replace(`{${i}}`, String(x)), tr(t));
const cellName = (d: Dim, c: string) => d === 'sex' ? tr(c === 'f' ? '여성' : '남성') : d === 'age' ? (c === '60+' ? tr('60대 이상') : locale().startsWith('ko') ? `${c}대` : `${c}–${Number(c) + 9}`) : tr(c);
export const short = (n: number) => new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const monthName = (m: string) => new Intl.DateTimeFormat(locale(), { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));
export const dayName = (d: string) => new Intl.DateTimeFormat(locale(), { month: 'numeric', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
export const slot2 = (day: number, hour: number) => say('{0} {1}시~{2}시', week(day, 'long'), hour, hour + 2);

/** 지난 기간과 비교한 딱지. 화살표와 글로도 알 수 있게 */
export function delta(total: number, before: number | null): HTMLElement {
  const c = change(total, before);
  if (!c) return h('small', { class: 'st-delta' }, before === null ? '비교할 자료가 없어요' : total ? '지난 기간에는 없었어요' : '변화 없음');
  return h('small', { class: `st-delta is-${c.dir}` }, raw(c.dir === 'same' ? tr('지난 기간과 같아요') : say(c.dir === 'up' ? '▲ {0}% 늘었어요' : '▼ {0}% 줄었어요', c.pct)));
}

/** 선(날짜) 또는 막대(시간) 그래프 하나. 누르거나 화살표 키로 값 하나씩 본다 */
export function plot(kind: 'line' | 'bar', values: number[], labels: string[], name: string): HTMLElement {
  const top = values.reduce((a, v, i) => v > values[a]! ? i : a, 0);
  return chart(`st-chart--${kind}`, `${name}. ${say('가장 많은 때 {0}, {1}', labels[top] ?? '', fmtNum(values[top] ?? 0))}`, values.length, (l) => ({
    grid: { left: 6, right: 6, top: 14, bottom: 4, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
    tooltip: { trigger: 'axis', ...tip(l), axisPointer: { type: kind === 'line' ? 'line' : 'shadow', lineStyle: { color: l.soft } }, formatter: (p: unknown) => { const x = (p as { dataIndex: number }[])[0]!.dataIndex; return `${labels[x]}  ${fmtNum(values[x]!)}`; } },
    xAxis: { type: 'category', data: labels, boundaryGap: kind === 'bar', ...axis(l), splitLine: { show: false } },
    yAxis: { type: 'value', position: 'right', minInterval: 1, splitNumber: 3, ...axis(l), axisLabel: { color: l.soft, fontFamily: APP_FONT, fontSize: 11, formatter: short } },
    series: [kind === 'line'
      ? { type: 'line', data: values, symbol: 'circle', symbolSize: 9, showSymbol: values.length < 10, lineStyle: { color: l.ink, width: 2.5, join: 'round' }, itemStyle: { color: l.ink, borderColor: l.paper, borderWidth: 2 }, areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: l.fill }, { offset: 1, color: l.paper }] }, opacity: .8 } }
      : { type: 'bar', data: values, barCategoryGap: '20%', itemStyle: { color: l.ink, borderRadius: [3, 3, 0, 0] }, emphasis: { itemStyle: { color: l.colors[0] } } }],
  })).el;
}

/** 가로 막대 목록. 길이는 가장 큰 값에 맞추고 숫자는 글자색으로 적는다. full을 주면 그 값이 끝까지다 */
export function bars(rows: { name: string; n: number; text?: string; href?: string }[], ranked = false, full = 0): HTMLElement {
  const top = full || Math.max(1, ...rows.map((r) => r.n));
  return h(ranked ? 'ol' : 'ul', { class: 'st-rows' }, ...rows.map((r) => {
    const fill = h('i', { 'aria-hidden': 'true' }); fill.style.setProperty('--w', String(r.n / top));
    return h('li', {}, r.href ? h('a', { href: r.href }, raw(r.name)) : h('span', {}, raw(r.name)), h('b', { class: 'num' }, raw(r.text ?? fmtNum(r.n))), fill);
  }));
}
const card = (title: string, ...body: Child[]) => h('section', { class: 'sheet st-panel' }, h('h3', {}, title), ...body);
export const note = (t: string) => h('p', { class: 'muted' }, t);

function heat(s: Stat): HTMLElement {
  const two = s.busy.grid.map((r) => Array.from({ length: 12 }, (_, i) => (r[i * 2] ?? 0) + (r[i * 2 + 1] ?? 0))), top = Math.max(1, ...two.flat()), tell = h('p', { class: 'st-tell num', role: 'status' }, '칸을 누르면 수를 볼 수 있어요.');
  const cell = (d: number, i: number, n: number) => { const b = h('button', { type: 'button', 'aria-label': `${slot2(d, i * 2)} ${n}`, tabindex: d + i ? -1 : 0 }); b.style.setProperty('--o', String(n ? .14 + .86 * n / top : .05)); b.onclick = b.onfocus = b.onpointerenter = () => set(tell, raw(`${slot2(d, i * 2)} · `), h('b', {}, raw(fmtNum(n)))); return b; };
  const grid = h('div', { class: 'st-heat' }, ...two.flatMap((r, d) => [h('span', {}, raw(week(d, 'short'))), ...r.map((n, i) => cell(d, i, n))]), h('span', {}), ...[0, 6, 12, 18].map((x) => h('small', {}, raw(String(x)))));
  grid.addEventListener('keydown', (e) => { const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -12, ArrowDown: 12 }[e.key]; if (!by) return; const all = [...grid.querySelectorAll('button')], to = all[all.indexOf(document.activeElement as HTMLButtonElement) + by]; if (to) { e.preventDefault(); to.focus(); } });
  return h('div', {}, grid, tell);
}

export type Tab = 'sum' | 'path' | 'who' | 'ads';
export interface StatOpts {
  /** 요약 위에 붙일 안내 */ lead?: (s: Stat) => Child[]; tab?: Tab; /** 광고 칸(가게만) */ ads?: (s: Stat) => Child[];
  /** 요약 끝에 붙일 것(성적표 받기 등) */ foot?: (s: Stat) => Child[]; /** 서버가 이름을 모르는 글·상품의 제목과 주소 */ titleOf?: (id: string) => { title: string; href?: string } | null;
  empty: string; file: string;
}

export function statsBox(load: (days: number) => Promise<Stat>, o: StatOpts): HTMLElement {
  let days = 28, tab: Tab = o.tab ?? 'sum', key = '', group = '', stat: Stat | null = null, turn = 0;
  const head = h('div', { class: 'st-head' }), body = h('div', { class: 'st-body', 'aria-live': 'off' }), root = h('div', { class: 'st st-glass' }, head, body);
  const topName = (x: Stat['top'][number]) => x.title ?? o.titleOf?.(x.id)?.title ?? tr('지금은 볼 수 없는 것');

  const sum = (s: Stat): Child[] => {
    const m = s.metrics.find((x) => x.key === key) ?? s.metrics[0]!, labels = daysFrom(s.from, s.days).map(dayName), name = tr(NAMES[m.key] ?? m.key), v = (k: string) => s.metrics.find((x) => x.key === k)?.total ?? 0;
    const pct = s.kind === 'ad' ? rate(v('click'), v('show')) : null, h0 = new Date(s.now), hour = (i: number) => new Intl.DateTimeFormat(locale(), { weekday: 'short', hour: 'numeric', timeZone: 'Asia/Seoul' }).format(h0.getTime() - (47 - i) * 3_600_000);
    return [...(o.lead?.(s) ?? []),
      h('section', { class: 'sheet st-panel st-main' }, h('span', { class: 'st-name' }, raw(name)), rise(h('b', { class: 'st-big num' }, raw(fmtNum(m.total))), `stat:${s.kind}`, m.total, fmtNum), delta(m.total, m.before), plot('line', m.daily, labels, name),
        h('div', { class: 'st-tiles', role: 'group', 'aria-label': '볼 숫자 고르기' }, ...s.metrics.map((x) => h('button', { type: 'button', 'aria-pressed': String(x === m), onclick: () => { key = x.key; draw(); root.querySelector<HTMLElement>('.st-tiles [aria-pressed="true"]')?.focus({ preventScroll: true }); } }, h('span', {}, NAMES[x.key] ?? x.key), h('b', { class: 'num' }, raw(x.total > 99999 ? short(x.total) : fmtNum(x.total))), delta(x.total, x.before)))),
        s.kind === 'ad' ? h('p', { class: 'st-say' }, pct === null ? '노출이 30번을 넘으면 본 사람 가운데 몇 %가 눌렀는지 알려 드려요.' : raw(say('본 사람 100명 가운데 {0}명쯤이 눌렀어요.', pct))) : null,
        h('details', { class: 'st-table' }, h('summary', {}, '표로 보기'), h('div', {}, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '날짜'), ...s.metrics.map((x) => h('th', {}, NAMES[x.key] ?? x.key)))), h('tbody', {}, ...labels.map((d, i) => h('tr', {}, h('th', { class: 'num' }, raw(d)), ...s.metrics.map((x) => h('td', { class: 'num' }, raw(fmtNum(x.daily[i] ?? 0)))))).reverse()))))),
      card('최근 48시간', h('b', { class: 'st-mid num' }, raw(fmtNum(s.hours.reduce((a, b) => a + b, 0)))), plot('bar', s.hours, s.hours.map((_, i) => i === 47 ? tr('지금') : hour(i)), tr('최근 48시간'))),
      ...(o.foot?.(s) ?? [])];
  };
  const path = (s: Stat): Child[] => {
    const all = s.src.reduce((a, x) => a + x.n, 0);
    return [card('많이 본 것', s.top.length ? bars(s.top.map((x) => ({ name: topName(x), n: x.n, href: o.titleOf?.(x.id)?.href })), true) : note('아직 순위를 보여 드릴 만큼 본 사람이 없어요.')),
      card('들어온 길', all ? bars(s.src.map((x) => ({ name: tr(SRC[x.src] ?? x.src), n: x.n, text: `${Math.round(x.n / all * 100)}%` }))) : note('사람들이 들어오면 어디서 왔는지 여기에 보여요.'))];
  };
  const who = (s: Stat): Child[] => {
    const good = goodTimes(s.busy), gs = Object.keys(s.people?.groups ?? {}), g = gs.includes(group) ? group : gs[0] ?? '', dims = s.people?.groups[g], any = dims && (['sex', 'age', 'region'] as const).some((d) => dims[d].cells.length);
    return [card('올리기 좋은 시간', good.length ? h('ol', { class: 'st-good' }, ...good.map((x) => h('li', {}, raw(slot2(x.day, x.hour))))) : null, note(good.length ? '최근에 사람들이 가장 많이 본 때예요. 조금 앞서 올리면 좋아요.' : '아직 알 수 없어요. 14일 넘게, 100번 넘게 모이면 알려 드려요.')),
      card('요일과 시간', s.busy.total ? heat(s) : note('아직 모인 자료가 없어요.')),
      s.people ? card('보는 사람', note(say('{0}까지 모인 정보예요. 이번 달 것은 달이 끝나면 보여요.', monthName(s.people.month))), gs.length > 1 ? pills('무엇을 한 사람', gs.map((x) => [x, NAMES[x]!]), g, (x) => { group = x; draw(); }) : null,
        ...(any ? (['sex', 'age', 'region'] as const).flatMap((d) => dims[d].cells.length ? [h('h4', {}, DIM[d]), bars(dims[d].cells.map((c) => ({ name: cellName(d, c.cell), n: c.n, text: say('{0}명 이상', c.n) })))] : []) : [note('지난달에는 보여 드릴 만큼 모이지 않았어요. 정보를 넣고 동의한 회원이 한 칸에 10명 넘게 모이면 보여요.')]),
        note('동의한 회원의 정보만 합쳐서 보여요. 10명보다 적은 칸은 숨기고, 누가 봤는지는 알 수 없어요.')) : null];
  };
  const draw = () => {
    const s = stat; if (!s) return;
    const tabs: [Tab, string][] = [['sum', '한눈에'], ...(s.src.length || s.top.length || !['admin', 'room'].includes(s.kind) ? [['path', '인기와 길'] as [Tab, string]] : []), ['who', s.people ? '사람과 시간' : '시간'], ...(o.ads ? [['ads', '광고'] as [Tab, string]] : [])];
    if (!tabs.some(([k]) => k === tab)) tab = 'sum';
    set(head, pills('기간', [7, 28, 90].map((d) => [String(d), say('최근 {0}일', d)]), String(days), (d) => { days = Number(d); void go(); }),
      h('div', { class: 'clk-tabs', role: 'tablist' }, ...tabs.map(([k, t]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === tab), onclick: () => { tab = k; draw(); settle(body); } }, t))));
    const none = isEmpty(s) && tab !== 'ads';
    set(body, ...(none ? [h('section', { class: 'sheet st-empty' }, emptyArt(), h('b', {}, '아직 모인 숫자가 없어요'), h('p', {}, o.empty)), ...(o.foot?.(s) ?? [])] : tab === 'sum' ? sum(s) : tab === 'path' ? path(s) : tab === 'who' ? who(s) : o.ads!(s)),
      none ? null : h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => save(s) }, '엑셀로 내려받기'),
      s.kind === 'room' ? null : note(s.kind === 'admin' ? '활동 회원과 광고 숫자는 하루에 한 사람을 한 번만 세요. 오늘 숫자는 최근 48시간에만 나와요.' : '하루에 한 사람은 한 번만 세고, 내가 본 것은 빼요. 오늘 숫자는 최근 48시간에만 나와요.'));
  };
  const save = (s: Stat) => {
    const rows = sheetRows(s, { metric: (k) => tr(NAMES[k] ?? k), src: (k) => tr(SRC[k] ?? k), cell: cellName, group: (g) => tr(NAMES[g] ?? g), dim: (d) => tr(DIM[d]), top: topName }, tr);
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' })), a = h('a', { href: url, download: `${o.file}-${s.from}_${s.to}.csv` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000); toast('엑셀에서 열 수 있는 파일로 저장했어요.');
  };
  const go = async () => {
    const t = ++turn, again = !!stat; root.setAttribute('aria-busy', 'true'); if (!stat) set(body, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' }));
    try { const s = await load(days); if (t !== turn) return; stat = { ...s, top: knownTop(s.top, (id) => !!o.titleOf?.(id)) }; draw(); if (again) settle(body); }
    catch (e) { if (t !== turn) return; const off = (e as { code?: string }).code === 'FEATURE_OFF', gone = !off && [403, 404].includes((e as { status?: number }).status ?? 0); stat = null; set(head); set(body, h('section', { class: 'sheet st-empty' }, h('b', {}, off ? '업데이트 중이에요' : gone ? '통계를 볼 수 없어요' : '통계를 불러오지 못했어요'), h('p', {}, off ? '조금 뒤에 다시 이용해 주세요.' : gone ? '주인만 볼 수 있어요. 가게를 닫았거나 주인이 바뀌면 보이지 않아요.' : '잠시 후 다시 시도해 주세요.'), off || gone ? null : h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => void go() }, '다시 시도'))); }
    finally { if (t === turn) root.removeAttribute('aria-busy'); }
  };
  void go(); return root;
}
export const pills = (label: string, list: (readonly [string, string])[], on: string, pick: (k: string) => void) => h('div', { class: 'pc-pills', role: 'group', 'aria-label': label }, ...list.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === on), onclick: () => pick(k) }, t)));
const emptyArt = () => svg('svg', { viewBox: '0 0 96 56', 'aria-hidden': 'true', class: 'st-art' }, ...[14, 26, 20, 38, 30].map((v, i) => svg('rect', { x: 8 + i * 17, y: 48 - v, width: 11, height: v, rx: 3 })), svg('line', { x1: 2, x2: 94, y1: 50, y2: 50 })) as unknown as HTMLElement;
