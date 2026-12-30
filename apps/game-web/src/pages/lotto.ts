import { luckySix } from './tops-talk.ts';
import { TALK } from '../talk/flag.ts';
import { h, prefersReducedMotion, raw, toast, tr, locale, withBusy } from '../ui/dom.ts';
import { copyBtn } from '../ui/alive.ts';
import { haptic } from '../bridge.ts';
import type { Page } from '../ui/shell.ts';
import { ballTone, draw, MAX, PICK, pickLine, pickSet, rank } from '../lotto/lotto.ts';
import { MODES, balanced, stats, statLine, top, type DrawRow, type Mode, type Stats } from '../lotto/stats.ts';
import { analyze, combos, companions, drawAfter, drawMissing, historyHits, numberInfo, tooConsecutive, parseHistoryLine, lineSummary, searchRounds } from '../lotto/analyze.ts';
import { copyLine } from '../lotto/copy.ts';
import { createDrum, drumCalm, setDrumCalm, type Drum } from '../lotto/drum.ts';
import { features, filterBy, groupBy, KEYS, type DrawFeat, type Key } from '../lotto/classify.ts';
import { buildModel, GROUPS, recommend, STYLES, type Model, type Pick, type Style } from '../lotto/ai.ts';
import { xball } from './home-top.ts';
import { play, setSfx, sfxOn } from '../ui/sfx.ts';
import { api } from '../api/index.ts';
import { parseSaved, type Saved } from '../lotto/saved.ts';
import { checkLines } from '../lotto/sim.ts';
import type { Part } from './lotto-more.ts';
import '../lotto/more.css';

type GenMode = 'random' | 'ai' | Mode;
const GEN: [GenMode, string][] = [['ai', 'AI 추천'], ['random', '무작위'], ['hot', MODES.hot[0]], ['cold', MODES.cold[0]], ['mix', MODES.mix[0]]];
const SAVE_KEY = 'kkb-lotto-saved', FEW = '고른 조건에 모두 맞는 줄이 모자라 가까운 줄로 채웠어요';
const readSaved = (): Saved[] | null => { try { return parseSaved(localStorage.getItem(SAVE_KEY)); } catch { return null; } };
const writeSaved = (v: Saved[]): boolean => { try { if (readSaved() === null) return false; localStorage.setItem(SAVE_KEY, JSON.stringify(v.slice(0, 30))); return true; } catch { return false; } };

/** 로또 행운 번호: 추첨기 애니메이션 + 통계 조합 + 분석 + 지난 당첨번호 + 내 번호. 포인트·돈과 무관, 기기 안에서만 계산. */
export function lottoPage(): Page {
  type Mark = 0 | 1 | 2;
  const marks = new Array<Mark>(MAX + 1).fill(0);
  const fixed = () => marks.flatMap((m, n) => m === 1 ? [n] : []), excl = () => marks.flatMap((m, n) => m === 2 ? [n] : []);
  let rows: DrawRow[] = [], st: Stats | null = null, model: Model | null = null, feats: DrawFeat[] = [], sample = false, checked = '', mode: GenMode = 'random', busy = false, disposed = false, lines: number[][] = [], notes: (Pick | null)[] = [];

  // ───── 추첨기 ─────
  const cv = h('canvas', { role: 'img', 'aria-label': '번호 공이 구르는 추첨기' });
  let drum: Drum = createDrum(cv);
  // 3D 추첨기는 따로 내려받는다. 받는 동안·WebGL이 없을 때는 2D 추첨기를 그대로 쓴다
  void import('../lotto/drum3d.ts').then((m) => {
    if (disposed || busy) return;
    const d3 = m.createDrum3d(); if (!d3) return;
    drum.dispose(); drum = d3.drum; cv.replaceWith(d3.el);
    d3.el.addEventListener('webglcontextlost', () => { if (disposed) return; drum.dispose(); drum = createDrum(cv); d3.el.replaceWith(cv); }, { once: true }); // 그래픽이 멈추면 2D로
  }, () => { /* 2D 그대로 */ });
  const toggle = (on: () => boolean, set: (v: boolean) => void, offLabel: string, onLabel: string) => {
    const b = h('button', { class: 'lx-switch', type: 'button', 'aria-pressed': String(!on()) }, on() ? offLabel : onLabel);
    b.addEventListener('click', () => { set(!on()); b.setAttribute('aria-pressed', String(!on())); b.textContent = tr(on() ? offLabel : onLabel); }); return b; };
  // 흔들어 뽑기: 휴대폰에서만. 아이폰은 처음 한 번 움직임 허락을 묻는다
  let shakeOff = () => { /* 아직 켜지 않음 */ };
  const shake = h('button', { class: 'lx-switch', type: 'button', 'aria-pressed': 'false', hidden: typeof DeviceMotionEvent === 'undefined' || !matchMedia('(pointer: coarse)').matches }, '흔들어 뽑기');
  shake.addEventListener('click', async () => {
    if (shake.getAttribute('aria-pressed') === 'true') { shakeOff(); shake.setAttribute('aria-pressed', 'false'); return; }
    const D = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
    if (D.requestPermission && (await D.requestPermission().catch(() => 'denied')) !== 'granted') { toast('움직임 허락이 없어 단추로 뽑아요'); return; }
    if (disposed) return;
    let lastShake = 0;
    const on = (e: DeviceMotionEvent) => { const a = e.accelerationIncludingGravity; if (a && !busy && Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0) > 22 && Date.now() - lastShake > 1500) { lastShake = Date.now(); void run(); } };
    shakeOff(); addEventListener('devicemotion', on); shakeOff = () => removeEventListener('devicemotion', on);
    shake.setAttribute('aria-pressed', 'true'); toast('휴대폰을 흔들면 번호를 뽑아요');
  });
  const switches = h('div', { class: 'lx-switches' }, shake, toggle(() => !drumCalm(), (v) => setDrumCalm(!v), '움직임 끄기', '움직임 켜기'), toggle(sfxOn, setSfx, '소리 끄기', '소리 켜기'));
  const tray = h('div', { class: 'lx-tray', 'aria-live': 'polite' }, h('span', { class: 'lx-fine' }, '행운 번호를 뽑으면 공이 하나씩 나와요'));
  const count = h('select', { class: 'lcount', 'aria-label': '줄 수' }, ...[1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: n === 5 }, `${n}줄`)));
  const optBal = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  const optLast = h('input', { type: 'checkbox' }) as HTMLInputElement;
  const optCon = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  const overlap = h('select', { 'aria-label': '줄끼리 겹치는 번호' }, ...([[PICK, '제한 없음'], [3, '3개까지'], [2, '2개까지'], [1, '1개까지']] as [number, string][]).map(([n, l]) => h('option', { value: n }, l)));
  const modeBtns = GEN.map(([m, label]) => {
    const b = h('button', { type: 'button', role: 'tab', 'aria-selected': String(m === mode) }, label);
    b.addEventListener('click', () => { if (m !== 'random' && !st) { toast('당첨 기록을 불러오는 중이에요'); return; } mode = m; modeBtns.forEach((x, i) => x.setAttribute('aria-selected', String(GEN[i]![0] === m))); play('tap'); });
    return b;
  });
  const out = h('ol', { class: 'lx-list', 'aria-label': '뽑은 번호' });

  const without = () => [...excl(), ...(optLast.checked && rows.length ? (rowsLatest()!.slice(2, 8) as number[]) : [])].filter((n) => !fixed().includes(n));
  /** 고른 조건: 홀짝·합계 고르게, 연속 번호는 한 쌍까지 */
  const fits = (l: readonly number[]) => (!optBal.checked || balanced(l)) && (!optCon.checked || !tooConsecutive(l, 1));
  /** AI 추천도 위에서 고른 조건을 모두 따른다 */
  const aiPicks = (m: Model, k: number, style: Style) => { const limit = Number(overlap.value); return recommend(m, k, style, { fixed: fixed(), excluded: without(), ok: fits, ...(limit < PICK && { overlap: limit }) }); };
  function makeLine(): number[] {
    const ex = without();
    for (let t = 0; ; t++) {
      const l = mode === 'random' || mode === 'ai' || !st ? pickLine(fixed(), ex) : statLine(st, mode as Mode, { fixed: fixed(), excluded: ex, balance: false });
      if (t >= 80 || fits(l)) return l;
    }
  }
  const rowsLatest = () => rows.reduce<DrawRow | null>((m, r) => (!m || r[0] > m[0] ? r : m), null);

  function lineRow(l: number[], tag: string, note?: Pick | null) {
    const summary = lineSummary(l);
    const save = h('button', { class: 'btn btn--ghost', type: 'button', 'aria-label': `${tag}줄 저장` }, '저장');
    const copy = h('button', { class: 'btn btn--ghost', type: 'button', 'aria-label': `${tag}줄 번호 복사` }, '복사');
    copy.addEventListener('click', () => { void copyNumbers(l); });
    save.addEventListener('click', () => { const saved = readSaved(); if (saved === null || !writeSaved([{ at: new Date().toISOString(), nums: l }, ...saved])) { toast('저장된 번호를 읽을 수 없어 변경하지 않았어요.', 'err'); return; } toast('내 번호에 저장했어요'); paintSaved(); save.disabled = true; });
    // 한 줄 카드: 머리(줄 이름·합계·홀짝) → 공 6개 한 줄 → 복사·저장. 자세한 비율은 펼쳐서 본다
    return h('li', { class: 'lx-line' },
      h('div', { class: 'lx-line__head' }, h('b', {}, tag), h('span', { class: 'num' }, raw([`합계 ${summary.sum}`, `홀 ${summary.odd} : 짝 ${summary.even}`, `저 ${summary.low} : 고 ${summary.high}`, ...(summary.consecutive ? ['연속 번호'] : [])].map((x) => tr(x)).join(' · '))), h('span', { class: 'lx-res' })),
      h('span', { class: 'lx-balls lx-line__balls' }, ...l.map((n) => xball(n))),
      h('div', { class: 'lx-line__act' }, copy, save),
      note ? h('details', { class: 'lx-why' }, h('summary', {}, h('b', {}, `패턴 일치 ${note.fit}점`), ' 자세히'), h('p', {}, note.reasons.join(' · '))) : null);
  }

  /** 추첨기로 공을 하나씩 보여 준다. 도는 동안 단추는 '바로 보기'가 된다. 7번째 공은 보너스 */
  async function onStage(nums: number[]): Promise<boolean> {
    busy = true; goBtn.textContent = tr('바로 보기'); after.forEach((b) => { b.disabled = true; }); drum.reset(); tray.replaceChildren(); haptic('light', false);
    try {
      await drum.draw(nums, (n, i) => { if (i === PICK) tray.append(h('span', { class: 'lx-plus' }, '+')); const b = xball(n, 'lg'); b.classList.add('is-pop'); tray.append(b); });
      return !disposed;
    } catch { if (!disposed) toast('번호를 표시하지 못했어요. 다시 시도해 주세요.', 'err'); return false; }
    finally { busy = false; goBtn.textContent = tr('번호 다시 뽑기'); after.forEach((b) => { b.disabled = false; }); }
  }

  /** 뽑아 둔 줄을 모의 추첨 한 번과 맞춰 본다 */
  async function mock() {
    if (busy || !lines.length) return;
    const d = draw(), mine = lines;
    cardOf('.lx-stage')?.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    if (!await onStage([...d.main, d.bonus])) return;
    const res = checkLines(mine, d), best = res.reduce((m, r) => (r.rank && (!m || r.rank < m) ? r.rank : m), 0);
    [...out.children].forEach((li, i) => {
      const r = res[i]!;
      li.querySelector('.lx-res')!.textContent = tr(r.rank ? `${r.hit}개 맞음 · ${r.rank}등` : `${r.hit}개 맞음`);
      li.querySelectorAll('.xb').forEach((b, j) => { const n = mine[i]![j]!; b.classList.toggle('is-miss', !d.main.includes(n) && !(r.rank === 2 && n === d.bonus)); });
    });
    const most = Math.max(...res.map((r) => r.hit));
    mockSay.textContent = tr(best ? `모의 추첨 결과 가장 좋은 줄은 ${best}등이에요` : `모의 추첨 결과 가장 많이 맞은 줄은 ${most}개예요`);
    play(best ? 'win' : 'lose');
  }
  const cardOf = (q: string) => el.querySelector<HTMLElement>(q);

  async function run() {
    if (busy) { drum.skip(); return; }
    let even = true, met = true;
    try {
      if (mode === 'ai' && model) {
        const picks = aiPicks(model, Number(count.value), 'balance'); notes = picks; lines = picks.map((p) => p.nums); met = picks.every((p) => p.met);
      } else { const set = pickSet(Number(count.value), makeLine, Number(overlap.value), fixed()); lines = set.lines; even = set.ok; met = lines.every(fits); notes = []; }
    } catch (e) { toast((e as Error).message, 'err'); return; }
    out.replaceChildren(); mockSay.textContent = ''; result.hidden = true;
    if (!await onStage(lines[0]!)) return;
    lines.forEach((l, i) => out.append(lineRow(l, 'ABCDE'[i]!, notes[i]))); result.hidden = false;
    play('win'); if (!met) toast(FEW); else if (!even) toast('고정·제외가 많아 겹치는 번호를 다 줄이지 못했어요');
  }
  const goBtn = h('button', { class: 'btn btn--block btn--lg', type: 'button', onclick: () => void run() }, '행운 번호 뽑기');
  const mockBtn = h('button', { class: 'btn btn--block', type: 'button', onclick: () => void mock() }, '모의 추첨으로 맞춰 보기');
  const mockSay = h('p', { class: 'lt-say', role: 'status' });
  const saveAll = h('button', { class: 'btn btn--line', type: 'button', onclick: () => {
    const saved = readSaved(), when = new Date().toISOString(), had = new Set(saved?.map((s) => s.nums.join()));
    const fresh = lines.filter((l) => !had.has(l.join()));
    if (saved === null || !writeSaved([...fresh.map((nums) => ({ at: when, nums })), ...saved])) { toast('저장된 번호를 읽을 수 없어 변경하지 않았어요.', 'err'); return; }
    toast('내 번호에 저장했어요'); paintSaved(); } }, '모두 저장');
  const shareBtn = h('button', { class: 'btn btn--line', type: 'button', onclick: () => void withBusy(shareBtn, async () => {
    const color = (n: number) => { const b = xball(n); el.append(b); const c = getComputedStyle(b).getPropertyValue('--c').trim(); b.remove(); return c; };
    try { if (await (await import('../lotto/card.ts')).shareCard(lines, color) === 'saved') toast('번호 그림을 저장했어요'); }
    catch { toast('그림을 만들지 못했어요. 다시 눌러 주세요.', 'err'); } }) }, '그림 공유');
  const copyIt = copyBtn('번호 복사', () => lines.map((l, i) => `${'ABCDE'[i]} ${l.join(' ')}`).join('\n'), 'btn--line', '번호를 복사했어요', '복사할 수 없어요');
  const result = h('section', { class: 'sheet', 'aria-label': '뽑은 번호', hidden: true }, mockBtn, mockSay, out, h('div', { class: 'lt-all' }, copyIt, saveAll, shareBtn)); // 뽑기 전에는 빈 상자를 보이지 않는다
  const after = [mockBtn, saveAll, shareBtn, copyIt]; // 공이 나오는 동안 잠그는 단추
  const pickLink = h('button', { class: 'lx-switch lx-pick', type: 'button', onclick: () => { openTab('pick'); panel.scrollIntoView({ block: 'center' }); } });
  const paintPick = () => { const f = fixed().length, x = excl().length; pickLink.textContent = f || x ? `${tr(`고정 ${f}개`)} · ${tr(`제외 ${x}개`)}` : tr('고정·제외 번호 고르기'); pickLink.setAttribute('aria-pressed', String(!!(f || x))); };
  const stage = h('section', { class: 'lx-stage', 'aria-labelledby': 'lx-h' },
    h('h2', { id: 'lx-h', class: 'x-hero__t' }, '로또 ', h('em', { style: 'display:inline' }, '행운 번호')),
    cv, switches, tray,
    h('div', { class: 'lx-tabs', role: 'tablist', 'aria-label': '번호 만드는 방식' }, ...modeBtns),
    h('div', { class: 'lx-ctl' }, count, goBtn), pickLink,
    h('div', { class: 'lx-opts' },
      h('label', {}, optBal, '홀짝·합계 고르게 (홀수 2~4개, 합계 100~175)'),
      h('label', {}, optCon, '연속 번호는 한 쌍까지'),
      h('label', {}, optLast, '지난 회차 당첨번호 빼기'),
      h('label', { class: 'lt-field' }, h('span', {}, '줄끼리 겹치는 번호'), overlap)),
    h('p', { class: 'lx-fine' }, 'AI 추천·통계 조합은 지난 당첨번호 기록을 이용한 통계 기반 추천이에요. 로또는 매 회 무작위라 당첨 확률을 높여 주지 않아요. 통을 손가락으로 밀면 더 세게 돌아요.'));

  stage.addEventListener('click', (e) => { if (busy && e.target instanceof HTMLCanvasElement) drum.skip(); }); // 도는 통을 누르면 바로 보기

  // ───── 아래 탭: 분석 · 지난 번호 · 내 번호 · 고정/제외 ─────
  const panel = h('div', {});
  const TABS: [string, string][] = [['ai', 'AI 추천'], ['sim', '모의 추첨'], ['mini', '긁기·조 번호'], ['classify', '역대 분류'], ['stats', '번호 분석'], ['history', '지난 당첨번호'], ['mine', '내 번호'], ['pick', '고정·제외']];
  let tab = new URLSearchParams(location.hash.split('?')[1] ?? '').get('tab') ?? 'ai';
  if (!TABS.some(([k]) => k === tab)) tab = 'ai';
  const tabBtns = TABS.map(([k, label]) => { const b = h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === tab) }, label); b.addEventListener('click', () => openTab(k)); return b; });
  function openTab(k: string) { tab = k; tabBtns.forEach((x, i) => x.setAttribute('aria-selected', String(TABS[i]![0] === k))); paint(); }

  const bars = (list: [string, number][], total: number) => h('div', { class: 'lx-bars' }, ...list.map(([k, v]) => { const i = h('i', {}); i.style.width = `${(v / Math.max(1, Math.max(...list.map((x) => x[1])))) * 100}%`;
    return h('div', { class: 'lx-bar' }, h('span', {}, k), h('span', {}, i), h('span', {}, `${Math.round((v / Math.max(1, total)) * 100)}%`)); }));
  const kpi = (k: string, v: string) => h('div', { class: 'lx-kpi' }, h('p', {}, k), h('b', {}, v));

  function statsView() {
    if (!st) return h('p', { class: 'muted' }, '당첨 기록을 불러오는 중이에요…');
    const a = analyze(rows), s = st, max = Math.max(...s.count.slice(1)), min = Math.min(...s.count.slice(1));
    const pick = h('select', { 'aria-label': '궁합수 볼 번호' }, ...Array.from({ length: MAX }, (_, i) => h('option', { value: i + 1, selected: i + 1 === top(s.count, 1)[0] }, `${i + 1}번`)));
    const comp = h('div', { class: 'lx-balls' });
    const info = h('div', { class: 'lx-grid2' });
    const paintComp = () => { const n = Number(pick.value), f = numberInfo(rows, n);
      info.replaceChildren(kpi('나온 횟수', `${f.count}회`), kpi('마지막 당첨', f.last ? `${f.last}회` : '없음'), kpi('쉰 회차', `${f.gap}회`), kpi('보너스로', `${f.bonus}회`));
      comp.replaceChildren(...companions(rows, n).map(([x, c]) => h('span', { class: 'lx-balls' }, xball(x, 'sm'), h('small', { class: 'num' }, `${c}회`)))); };
    const comboList = (k: 2 | 3) => h('ol', { class: 'lx-combo' }, ...combos(rows, k).map(([ns, c]) => h('li', {}, h('span', { class: 'lx-balls' }, ...ns.map((x) => xball(x, 'sm'))), h('b', { class: 'num' }, `${c}회`))));
    pick.addEventListener('change', paintComp); paintComp();
    return h('div', { class: 'sheet' },
      h('p', { class: 'muted' }, `${sample ? '개발용 예시 기록' : '동행복권 공개 당첨번호'} · ${s.total}회 분석`),
      h('div', { class: 'lx-grid2' }, kpi('가장 많이 나온 번호', top(s.count, 3).join(' · ')), kpi('가장 오래 쉰 번호', top(s.gap, 3).join(' · ')),
        kpi('평균 합계', String(a.avgSum)), kpi('연속 번호 나온 회차', `${Math.round(a.consecutive * 100)}%`)),
      h('h3', { class: 'x-h' }, '번호별 출현 지도'),
      h('p', { class: 'lx-fine' }, `${Math.min(...rows.map((r) => r[0]))}~${Math.max(...rows.map((r) => r[0]))}회 · ${s.total}회 자료 · 많이 나온 번호일수록 진해요`),
      h('div', { class: 'lx-heat', role: 'img', 'aria-label': `번호별 출현 횟수. 가장 많이 나온 번호 ${top(s.count, 3).join(', ')}` },
        ...Array.from({ length: MAX }, (_, i) => { const n = i + 1, k = (s.count[n]! - min) / Math.max(1, max - min); const c = h('span', { class: `xb--${ballTone(n)}`, title: `${n}번 ${s.count[n]}회` }, h('b', {}, n), h('small', { class: 'num' }, s.count[n]!)); c.style.setProperty('--k', String(Math.round(18 + k * 82))); return c; })),
      h('h3', { class: 'x-h' }, '홀짝 비율'), bars(a.oddEven, a.total),
      h('h3', { class: 'x-h' }, '합계 구간'), bars(a.sums, a.total),
      h('h3', { class: 'x-h' }, '번호대(10단위)'), bars(a.sections.map((v, i) => [['1~10', '11~20', '21~30', '31~40', '41~45'][i]!, v]), a.total * 6),
      h('h3', { class: 'x-h' }, '번호별 기록 ', pick), info, h('p', { class: 'muted' }, '이 번호와 같은 회차에 자주 나온 번호 (궁합수)'), comp,
      h('h3', { class: 'x-h' }, '자주 나온 짝 번호 (2개)'), comboList(2),
      h('h3', { class: 'x-h' }, '자주 나온 3짝 번호 (3개)'), comboList(3),
      h('h3', { class: 'x-h' }, `최근 ${s.recentN}회 많이 나온 번호`), h('div', { class: 'lx-balls' }, ...top(s.recent, 8).map((n) => xball(n, 'sm'))));
  }

  function historyView() {
    if (!rows.length) return h('p', { class: 'muted' }, '당첨 기록을 불러오는 중이에요…');
    const q = h('input', { type: 'search', inputmode: 'numeric', placeholder: '회차 번호 (예: 1150)', 'aria-label': '회차 찾기' }) as HTMLInputElement;
    const list = h('ol', { class: 'lx-list' });
    const paintList = () => { const show = searchRounds(rows, q.value);
      list.replaceChildren(...(show.length ? show.map((r) => h('li', {}, h('b', {}, `${r[0]}회`), h('span', { class: 'lx-balls' }, ...(r.slice(2, 8) as number[]).map((x) => xball(x, 'sm')), h('span', { class: 'lx-plus' }, '+'), xball(r[8], 'sm')), h('span', { class: 'lx-res muted' }, r[1] || ''))) : [h('li', { class: 'muted', role: 'status' }, '해당 회차를 찾지 못했어요.')])); };
    q.addEventListener('input', paintList); paintList();
    // 내 번호 역대 등수 확인
    const mine = h('input', { type: 'text', inputmode: 'numeric', placeholder: '번호 6개 (예: 3 11 24 31 38 42)', 'aria-label': '확인할 번호 6개' }) as HTMLInputElement;
    const res = h('p', { class: 'muted', 'aria-live': 'polite' });
    const check = h('button', { class: 'btn', type: 'button' }, '역대 확인');
    check.addEventListener('click', () => {
      const ns = parseHistoryLine(mine.value);
      if (!ns) { res.textContent = tr('1~45 사이의 서로 다른 번호 6개를 입력해 주세요'); return; }
      const hits = historyHits(rows, ns), best = hits[0];
      res.textContent = tr(best ? `역대 ${rows.length}회 중 3개 이상 맞은 회차 ${hits.length}번 · 가장 좋은 기록 ${best.rank}등 (${best.round}회)` : `역대 ${rows.length}회 동안 3개 이상 맞은 적이 없어요`);
      play(best && best.rank <= 3 ? 'win' : 'tick');
    });
    return h('div', { class: 'sheet' },
      h('h3', { class: 'x-h' }, '내 번호 역대 당첨 확인'), h('div', { class: 'lx-search' }, mine, check), res,
      h('h3', { class: 'x-h' }, '회차별 당첨번호'), checked ? h('p', { class: 'lx-fine' }, raw(tr('최근 갱신: {0}').replace('{0}', new Date(checked).toLocaleString(locale(), { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })))) : null, h('div', { class: 'lx-search' }, q), list,
      h('p', { class: 'lx-fine' }, sample ? '지금은 개발용 예시 번호예요. 서버를 연결하면 동행복권 공개 당첨번호로 바뀌어요.' : '출처: 동행복권 공개 당첨번호 (추첨이 끝나면 저절로 새 회차를 받아요). 정확한 결과는 동행복권에서 확인하세요.'));
  }

  // ───── AI 추천: 번호 3묶음 + 패턴에 맞춘 추천 줄 ─────
  let aiStyle: Style = 'balance';
  function aiView() {
    if (!model) return h('p', { class: 'muted' }, '당첨 기록을 불러오는 중이에요…');
    const m = model, list = h('ol', { class: 'lx-list', 'aria-live': 'polite' }), few = h('p', { class: 'lx-fine', role: 'status', hidden: true }, FEW);
    const styleBtns = STYLES.map(([k, label]) => { const b = h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === aiStyle) }, label);
      b.addEventListener('click', () => { aiStyle = k; styleBtns.forEach((x, i) => x.setAttribute('aria-selected', String(STYLES[i]![0] === k))); make(); play('tap'); }); return b; });
    const make = () => {
      try { const picks = aiPicks(m, 5, aiStyle); few.hidden = picks.every((p) => p.met); list.replaceChildren(...picks.map((p, i) => lineRow(p.nums, 'ABCDE'[i]!, p))); }
      catch (e) { few.hidden = true; list.replaceChildren(h('li', {}, h('span', { class: 'muted' }, (e as Error).message))); }
    };
    const again = h('button', { class: 'btn btn--block', type: 'button' }, 'AI 추천 다시 받기'); again.addEventListener('click', () => { make(); play('flip'); });
    make();
    return h('div', { class: 'sheet' },
      h('p', { class: 'muted' }, `${sample ? '개발용 예시 기록' : '역대 당첨번호'} ${m.total}회를 기기 안에서 분석했어요`),
      h('h3', { class: 'x-h' }, '번호 3묶음 (AI 분류)'),
      ...m.groups.map((g, i) => h('div', { class: 'lx-group' }, h('b', { class: `lx-g${i}` }, GROUPS[i]), h('span', { class: 'lx-balls' }, ...g.map((n) => xball(n, 'sm'))))),
      h('p', { class: 'lx-fine' }, `강세: 역대·최근 ${m.recentN}회에 자주 나온 번호 · 휴식: 오래 쉰 번호 · 보통: 그 사이. 번호마다 나온 비율과 쉰 기간을 재서 비슷한 번호끼리 묶었어요(k-평균).`),
      h('h3', { class: 'x-h' }, '통계 기반 추천 5줄'),
      h('div', { class: 'lx-tabs', role: 'tablist', 'aria-label': '추천 방식' }, ...styleBtns), few, list, again,
      h('p', { class: 'lx-fine' }, '추첨기 아래에서 고른 조건도 함께 따라요. 조건을 바꿨으면 다시 받아 주세요.'),
      h('p', { class: 'lx-fine' }, '후보 줄을 많이 만든 뒤 역대 당첨번호의 홀짝·고저·합계·번호대·연속·이월수 모양과 닮은 줄을 골라요. "패턴 일치"는 역대 회차와 견준 모양 점수일 뿐 당첨 확률이 아니에요. 고정·제외 탭에서 고른 번호도 반영돼요.'));
  }

  // ───── 역대 분류: 회차마다 모양을 붙여 같은 모양끼리 묶기 ─────
  const where: Partial<Record<Key, string>> = {};
  function classifyView() {
    if (!feats.length) return h('p', { class: 'muted' }, '당첨 기록을 불러오는 중이에요…');
    const result = h('div', { 'aria-live': 'polite' }), groups = h('div', {});
    let by: Key = 'odd';
    const bySel = h('select', { 'aria-label': '분류 기준' }, ...KEYS.map(([k, l]) => h('option', { value: k, selected: k === by }, l)));
    const selects = KEYS.map(([k, l]) => {
      const s = h('select', { 'aria-label': l }, h('option', { value: '' }, `${l}: 전체`), ...groupBy(feats, k).map(([v, c]) => h('option', { value: v, selected: where[k] === v }, `${v} (${c})`))) as HTMLSelectElement;
      s.addEventListener('change', () => { if (s.value) where[k] = s.value; else delete where[k]; paintResult(); });
      return s;
    });
    const paintGroups = () => { const g = groupBy(feats, by); groups.replaceChildren(bars(g.slice(0, 12), feats.length)); };
    const paintResult = () => {
      const hit = filterBy(feats, where), n = Object.keys(where).length;
      result.replaceChildren(
        h('p', { class: 'lx-count' }, n ? `조건에 맞는 회차 ${hit.length}회 / ${feats.length}회 (${Math.round((hit.length / feats.length) * 100)}%)` : `전체 ${feats.length}회`),
        h('ol', { class: 'lx-list' }, ...hit.slice().reverse().slice(0, 30).map((f) => h('li', { class: 'lx-row' }, h('b', {}, `${f.round}회`, h('small', {}, `합 ${f.sum}`)),
          h('span', { class: 'lx-balls' }, ...f.nums.map((x) => xball(x, 'sm')), h('span', { class: 'lx-plus' }, '+'), xball(f.bonus, 'sm'))))));
    };
    bySel.addEventListener('change', () => { by = bySel.value as Key; paintGroups(); });
    const clear = h('button', { class: 'btn btn--ghost', type: 'button' }, '조건 지우기');
    clear.addEventListener('click', () => { for (const k of Object.keys(where)) delete where[k as Key]; selects.forEach((s) => { s.value = ''; }); paintResult(); });
    paintGroups(); paintResult();
    return h('div', { class: 'sheet' },
      h('p', { class: 'muted' }, `${sample ? '개발용 예시 기록' : '동행복권 공개 당첨번호'} ${feats.length}회 전부를 모양별로 나눴어요`),
      h('h3', { class: 'x-h' }, '모양별 분포 ', bySel), groups,
      h('h3', { class: 'x-h' }, '조건으로 회차 찾기'), h('div', { class: 'lx-filters' }, ...selects), clear, result,
      h('p', { class: 'lx-fine' }, '번호대 모양 2-2-1-1-0은 10단위 다섯 구간(1~10…41~45) 중 두 구간에서 2개씩, 두 구간에서 1개씩 나왔다는 뜻이에요. 이월수는 바로 앞 회차와 겹친 번호 수예요.'));
  }

  const savedBox = h('ol', { class: 'lx-list' });
  const copyNumbers = async (numbers: number[]) => { const clipboard = navigator.clipboard; const ok = await copyLine(numbers, clipboard?.writeText?.bind(clipboard)); toast(ok ? '번호를 복사했어요' : '번호를 복사하지 못했어요.', ok ? 'ok' : 'err'); };
  function paintSaved() {
    const v = readSaved();
    if (v === null) { savedBox.replaceChildren(h('li', {}, '저장된 번호를 읽을 수 없어 변경하지 않았어요.')); return; }
    savedBox.replaceChildren(...(v.length ? v.map((s, i) => {
      const d = drawAfter(rows, s.at), r = d ? rank(s.nums, { main: d.slice(2, 8) as number[], bonus: d[8] }) : 0; // 저장한 뒤 처음 열린 회차와 맞춘다
      const del = h('button', { class: 'btn btn--ghost', type: 'button', 'aria-label': '삭제' }, '삭제');
      const copy = h('button', { class: 'btn btn--ghost', type: 'button', 'aria-label': '저장한 번호 복사' }, '복사');
      copy.addEventListener('click', () => { void copyNumbers(s.nums); });
      del.addEventListener('click', () => { const nv = readSaved(); if (nv === null) { toast('저장된 번호를 읽을 수 없어 변경하지 않았어요.', 'err'); return; } nv.splice(i, 1); if (!writeSaved(nv)) toast('저장된 번호를 변경하지 못했어요.', 'err'); paintSaved(); });
      return h('li', {}, h('b', {}, new Date(s.at).toLocaleDateString(locale(), { month: 'numeric', day: 'numeric' })), h('span', { class: 'lx-balls' }, ...s.nums.map((n) => xball(n, 'sm'))),
        h('span', { class: 'lx-res' }, d ? (r ? `${d[0]}회 ${r}등` : `${d[0]}회 낙첨`) : rows.length && drawMissing(rows, s.at) ? '당첨 기록 없음' : '추첨 전'), copy, del);
    }) : [h('li', {}, h('span', { class: 'muted' }, '저장한 번호가 없어요. 뽑은 번호 옆 "저장"을 눌러 보세요.'))]));
  }
  const mineView = () => { paintSaved(); return h('div', { class: 'sheet' }, h('p', { class: 'muted' }, '이 기기에만 저장돼요 (최대 30줄). 저장한 뒤 처음 열린 회차와 저절로 맞춰 봐요.'), savedBox); };

  const grid = h('div', { class: 'lgrid', role: 'group', 'aria-label': '번호 고정·제외 (누를 때마다 고정 → 제외 → 해제)' },
    ...Array.from({ length: MAX }, (_, i) => {
      const n = i + 1, b = h('button', { type: 'button', class: `lcell lcell--${Math.min(4, Math.floor((n - 1) / 10))}`, 'aria-pressed': 'false', 'aria-label': `${n}번 선택 안 함` }, n);
      b.addEventListener('click', () => {
        const next = ((marks[n]! + 1) % 3) as Mark;
        if (next === 1 && fixed().length >= 5) { marks[n] = 2; toast('고정은 5개까지예요. 제외로 바꿨어요'); } else marks[n] = next;
        b.dataset.mark = ['', 'fix', 'ex'][marks[n]!]!; b.setAttribute('aria-pressed', String(marks[n] !== 0)); b.setAttribute('aria-label', tr(`${n}번 ${['선택 안 함', '고정', '제외'][marks[n]!]}`)); paintPick(); play('tap');
      });
      return b;
    }));
  const pickView = () => h('div', { class: 'sheet' }, h('p', { class: 'muted' }, '한 번 누르면 고정(꼭 넣기, 5개까지), 두 번 누르면 제외, 세 번 누르면 해제돼요. 추첨기에 바로 반영돼요.'), grid,
    h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => { marks.fill(0); [...grid.children].forEach((b, i) => { delete (b as HTMLElement).dataset.mark; b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', tr(`${i + 1}번 선택 안 함`)); }); paintPick(); } }, '모두 해제'));
  paintPick();

  // 모의 추첨·긁기는 열 때 내려받는다
  let part: Part | null = null;
  function morePart(k: 'sim' | 'mini') {
    const box = h('div', {}, h('p', { class: 'muted' }, '불러오는 중이에요…'));
    void import('./lotto-more.ts').then((m) => { if (disposed || tab !== k || !box.isConnected) return; part = k === 'sim' ? m.simPart(lines) : m.miniPart(); box.replaceChildren(part.el); },
      () => box.replaceChildren(h('p', { class: 'muted' }, '화면을 불러오지 못했어요. 탭을 다시 눌러 주세요.')));
    return box;
  }
  function paint() { part?.dispose(); part = null; panel.replaceChildren(tab === 'sim' || tab === 'mini' ? morePart(tab) : tab === 'ai' ? aiView() : tab === 'classify' ? classifyView() : tab === 'stats' ? statsView() : tab === 'history' ? historyView() : tab === 'mine' ? mineView() : pickView()); }

  void api.lottoDraws().then((d) => { rows = d.draws; sample = !!d.sample; checked = d.checkedAt ?? ''; st = rows.length ? stats(rows) : null; feats = features(rows); model = rows.length ? buildModel(rows) : null;
    if (model && mode === 'random') { mode = 'ai'; modeBtns.forEach((x, i) => x.setAttribute('aria-selected', String(GEN[i]![0] === 'ai'))); } if (!part) paint(); }, () => panel.replaceChildren(h('p', { class: 'muted' }, '당첨 기록을 불러오지 못했어요. 무작위 번호 뽑기는 그대로 쓸 수 있어요.')));
  paint();

  const el = h('div', { class: 'lx' },
    TALK ? luckySix(() => pickLine([], [])) : null,
    stage,
    result,
    h('div', { class: 'lx-tabs', role: 'tablist', 'aria-label': '로또 정보' }, ...tabBtns), panel,
    h('p', { class: 'notice' }, '재미로 보는 번호예요. 복권 판매·구매·당첨금과 관계없고 포인트도 걸지 않아요. 실제 로또는 공식 판매처에서만 살 수 있어요. 유료 "당첨 예측" 서비스에 주의하세요.'));
  return { title: '로또 행운 번호', el, dispose: () => { disposed = true; shakeOff(); part?.dispose(); drum.dispose(); } };
}
