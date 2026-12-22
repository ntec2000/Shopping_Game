import { api } from '../api/index.ts';
import { kstDay } from '../config.ts';
import { fmtNum, h, toast, withBusy, tr } from '../ui/dom.ts';
import { play } from '../ui/sfx.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { HEALTH_MIN, HEALTH_POINTS } from '../extras/extras.ts';
import { HEALTH_QUIZ, clamp, clearHealth, empty, doneCount, loadHealth, setGoals, updateDay, week, SLEEP_TAGS, sleepScore, stepCounter, tagCompare, type HealthDay } from '../health/health.ts';

const BED = 'kkb-sleep-bed', noop = () => {};
import { showError } from './common.ts';

const TIMERS = [['stretch', '🧘 스트레칭', 3], ['meditate', '🌿 호흡·명상', 3]] as const;

/** 건강 체크: 걷기(직접 입력)·물·스트레칭·명상 타이머·수면 기록. 기록은 이 기기에만 저장. 참고용, 의학적 진단 아님 */
export function healthPage(): Page {
  const el = h('div', {});
  let timer = 0, walkOff = noop, napT = 0;
  const day = () => kstDay(Date.now());
  const save = (fn: (d: HealthDay) => HealthDay) => { updateDay(day(), fn); render(); };

  function num(label: string, value: number, step: number, max: number, unit: string, apply: (n: number) => void) {
    const input = h('input', { class: 'input hl-num', type: 'number', inputmode: 'numeric', min: '0', max: String(max), step: String(step), value: String(value), 'aria-label': label }) as HTMLInputElement;
    input.addEventListener('change', () => { const v = Number(input.value); apply(step < 1 ? Math.min(max, Math.max(0, Math.round((Number.isFinite(v) ? v : 0) / step) * step)) : clamp(v, 0, max)); });
    return h('label', { class: 'hl-field' }, h('span', {}, label), input, h('small', { class: 'muted' }, unit));
  }
  function bar(v: number, goal: number) { const i = h('i', {}); i.style.width = `${Math.min(100, (v / goal) * 100)}%`; return h('span', { class: 'hl-bar', 'aria-hidden': 'true' }, i); }

  function timerBox(key: 'stretch' | 'meditate', label: string, min: number) {
    const out = h('b', { class: 'num hl-clock', 'aria-live': 'polite' }, `${min}:00`);
    const btn = h('button', { type: 'button', class: 'btn btn--mint' }, `${tr(label)} ${min}분 시작`);
    btn.addEventListener('click', () => {
      if (timer) { clearInterval(timer); timer = 0; btn.textContent = tr(`${tr(label)} ${min}분 시작`); out.textContent = `${min}:00`; return; }
      const end = Date.now() + min * 60_000;
      btn.textContent = tr('그만하기');
      timer = window.setInterval(() => {
        const t = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        out.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
        if (!t) { clearInterval(timer); timer = 0; play('coin'); toast(`${label} 완료!`); save((d) => ({ ...d, [key]: d[key] + 1 })); }
      }, 500);
    });
    return h('div', { class: 'hl-timer' }, out, btn);
  }

  /** 걷기: 누른 동안만 휴대폰 흔들림으로 걸음을 어림한다(센서가 없으면 1분에 100보로 어림). 길·위치는 적지 않는다 */
  function walkBox() {
    const out = h('b', { class: 'num hl-clock', 'aria-live': 'polite' }, '0:00 · 0보'), btn = h('button', { type: 'button', class: 'btn btn--mint' }, '걷기 시작');
    btn.addEventListener('click', async () => {
      if (walkOff !== noop) { walkOff(); return; }
      const D = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
      if (D?.requestPermission && (await D.requestPermission().catch(() => 'denied')) !== 'granted') toast('움직임 허락이 없어 시간으로 어림해요.');
      const c = stepCounter(), t0 = Date.now(); let sensed = false;
      const on = (e: DeviceMotionEvent) => { const a = e.accelerationIncludingGravity; if (a?.x == null) return; sensed = true; c.push(Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0), e.timeStamp); };
      addEventListener('devicemotion', on); btn.textContent = tr('걷기 끝');
      const tick = window.setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000), n = sensed ? c.count : Math.floor(s / 60 * 100); out.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · ${fmtNum(n)}${tr('보')}${sensed ? '' : ` (${tr('어림')})`}`; }, 1000);
      walkOff = () => { removeEventListener('devicemotion', on); clearInterval(tick); walkOff = noop; const min = Math.round((Date.now() - t0) / 60_000), n = sensed ? c.count : min * 100; if (min >= 10) void import('../talk/talk-points.ts').then((m) => m.evt('walk', `walk:${Date.now()}`)).catch(() => {}); if (min >= 1 || n > 0) { save((d) => ({ ...d, steps: Math.min(100_000, d.steps + n), walkMin: (d.walkMin ?? 0) + min })); toast(tr('{0}분 걸었어요').replace('{0}', String(min))); } else render(); };
    });
    return h('div', { class: 'hl-timer' }, out, btn);
  }

  /** 수면: '잘게요'와 '일어났어요'로 시각을 적고, 점수·메모·주간 그래프를 보여 준다 */
  function sleepBox(s: ReturnType<typeof loadHealth>, today: string, d: HealthDay) {
    const bed = Number(localStorage.getItem(BED) ?? 0), wk = week(s, today);
    const beds = wk.flatMap((x) => (x.d.bed ? [x.d.bed] : [])), score = sleepScore(d, beds);
    const go = h('button', { type: 'button', class: 'btn btn--block' }, bed ? '일어났어요' : '잘게요');
    go.addEventListener('click', () => {
      if (!bed) { localStorage.setItem(BED, String(Date.now())); toast('잘 자요. 일어나면 눌러 주세요.'); render(); return; }
      localStorage.removeItem(BED); const hrs = (Date.now() - bed) / 3_600_000;
      if (hrs < 0.5 || hrs > 16) { toast('30분보다 짧거나 16시간보다 길어 적지 않았어요.', 'err'); render(); return; }
      save((x) => ({ ...x, bed, wake: Date.now(), sleep: Math.round(hrs * 2) / 2 })); void import('../talk/talk-points.ts').then((m) => m.evt('sleep', `sleep:${Date.now()}`)).catch(() => {});
    });
    const rate = h('div', { class: 'hl-quiz', role: 'group', 'aria-label': tr('잠 만족') }, ...[1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(d.rate === n), 'aria-label': tr('별 {0}개').replace('{0}', String(n)), onclick: () => save((x) => ({ ...x, rate: n })) }, '★'.repeat(n))));
    const tags = h('div', { class: 'hl-quiz' }, ...SLEEP_TAGS.map((t) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(!!d.tags?.includes(t)), onclick: () => save((x) => ({ ...x, tags: x.tags?.includes(t) ? x.tags.filter((y) => y !== t) : [...(x.tags ?? []), t] })) }, t)));
    const maxH = Math.max(9, ...wk.map((x) => x.d.sleep ?? 0)), graph = h('div', { class: 'hl-week', role: 'img', 'aria-label': `${tr('최근 7일 잠')}: ${wk.map((x) => `${x.day.slice(5)} ${x.d.sleep ?? 0}${tr('시간')}`).join(', ')}` },
      ...wk.map((x) => { const col = h('i', {}); col.style.height = `${Math.max(4, ((x.d.sleep ?? 0) / maxH) * 100)}%`; if ((x.d.sleep ?? 0) >= 7) col.className = 'is-goal'; return h('span', { 'aria-hidden': 'true' }, col, h('small', {}, x.day.slice(8))); }));
    const cmp = tagCompare(wk.map((x) => ({ d: x.d, score: sleepScore(x.d, beds) })));
    const nap = h('button', { type: 'button', class: 'btn btn--line btn--sm' }, napT ? '낮잠 그만' : '낮잠 20분');
    nap.addEventListener('click', () => { if (napT) { clearTimeout(napT); napT = 0; render(); return; } napT = window.setTimeout(() => { napT = 0; play('win'); toast('20분 지났어요. 일어날 시간이에요.'); render(); }, 20 * 60_000); toast('20분 뒤에 알려 드릴게요(이 화면을 열어 두세요).'); render(); });
    return h('section', { class: 'sheet', 'aria-labelledby': 'hl-s' }, h('div', { class: 'sheet__head' }, h('h2', { id: 'hl-s' }, '잠'), score === null ? null : h('span', { class: 'num hl-score' }, `${score}${tr('점')}`)),
      bed ? h('p', { class: 'muted' }, `${tr('잠든 시각')} ${new Date(bed).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`) : null, go,
      h('p', { class: 'muted' }, '잘 잤나요?'), rate, h('p', { class: 'muted' }, '어제 있었던 일'), tags, graph,
      cmp.length ? h('ul', { class: 'hl-cmp' }, ...cmp.map((x) => h('li', {}, `${tr(x.tag)}: ${tr('있던 날')} ${x.on}${tr('점')} · ${tr('없던 날')} ${x.off}${tr('점')}`))) : null,
      h('div', { class: 'club-row' }, nap, h('a', { class: 'btn btn--line btn--sm', href: '#/music' }, '잠들 때 음악')),
      h('p', { class: 'muted' }, '점수는 잔 시간·잠든 시각이 고른지·만족으로 낸 참고 값이에요. 진단이 아니에요.'));
  }

  function quiz() {
    const q = HEALTH_QUIZ[Math.floor(Date.now() / 86_400_000) % HEALTH_QUIZ.length]!;
    const res = h('p', { class: 'muted', 'aria-live': 'polite' });
    const btns = q.a.map((a, i) => {
      const b = h('button', { type: 'button', class: 'chip' }, a);
      b.addEventListener('click', () => { for (const x of btns) x.disabled = true; b.setAttribute('aria-pressed', 'true'); res.textContent = tr(`${i === q.ok ? '⭕ 정답' : '❌ 아쉬워요'} · ${q.why}`); });
      return b;
    });
    return h('section', { class: 'sheet', 'aria-labelledby': 'hl-q' }, h('div', { class: 'sheet__head' }, h('h2', { id: 'hl-q' }, '오늘의 건강 상식')), h('p', {}, q.q), h('div', { class: 'hl-quiz' }, ...btns), res,
      h('a', { class: 'link', href: '#/trivia' }, '상식 퀴즈 더 풀기 (몸·음식·스포츠 분야)'));
  }

  function render() {
    const s = loadHealth(), today = day(), d: HealthDay = { ...empty(), ...s.days[today] }, g = s.goals, n = doneCount(d, g);
    const claim = h('button', { type: 'button', class: 'btn btn--block btn--lg', disabled: n < HEALTH_MIN }, n < HEALTH_MIN ? `${HEALTH_MIN}개 달성하면 +${HEALTH_POINTS}P (${n}/${HEALTH_MIN})` : `건강 미션 ${HEALTH_POINTS}P 받기`);
    claim.addEventListener('click', () => void withBusy(claim, async () => {
      try { const r = await api.healthClaim(n); play('coin'); toast(`건강 미션 ${fmtNum(r.credited)}P`); void refreshPoints(r.balance); claim.textContent = tr('오늘 보상 받음'); claim.disabled = true; } catch (e) { showError(e); }
    }));
    const cups = h('div', { class: 'hl-cups', role: 'group', 'aria-label': `물 ${d.water}/${g.water}잔` }, ...Array.from({ length: Math.max(g.water, d.water) }, (_, i) => {
      const b = h('button', { type: 'button', class: `hl-cup${i < d.water ? ' is-on' : ''}`, 'aria-label': `물 ${i + 1}잔`, 'aria-pressed': String(i < d.water) }, '💧');
      b.addEventListener('click', () => save((x) => ({ ...x, water: i < x.water ? i : i + 1 })));
      return b;
    }));
    const wk = week(s, today), maxSteps = Math.max(g.steps, ...wk.map((x) => x.d.steps));
    const chart = h('div', { class: 'hl-week', role: 'img', 'aria-label': `최근 7일 걸음 수: ${wk.map((x) => `${x.day.slice(5)} ${x.d.steps}보`).join(', ')}` },
      ...wk.map((x) => { const col = h('i', {}); col.style.height = `${Math.max(4, (x.d.steps / maxSteps) * 100)}%`; if (x.d.steps >= g.steps) col.className = 'is-goal';
        return h('span', { 'aria-hidden': 'true' }, col, h('small', {}, x.day.slice(8))); }));
    const reset = h('button', { type: 'button', class: 'link' }, '이 기기의 건강 기록 지우기');
    reset.addEventListener('click', () => { clearHealth(); toast('건강 기록을 지웠어요'); render(); });

    el.replaceChildren(h('div', {},
      h('p', { class: 'hl-note', role: 'note' }, '⚕️ 참고용 기록이에요. 의학적 진단이나 치료를 대신하지 않아요. 몸이 불편하면 전문가와 상담하세요. 기록은 이 기기에만 저장돼요.'),
      h('section', { class: 'sheet', 'aria-labelledby': 'hl-h' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'hl-h' }, '오늘의 건강 체크'), h('span', { class: 'muted num' }, `${n}/5`)),
        h('div', { class: 'hl-grid' },
          h('div', { class: 'hl-card' }, h('b', {}, '🚶 걷기'), num('오늘 걸음 수', d.steps, 500, 100000, `목표 ${fmtNum(g.steps)}보`, (v) => save((x) => ({ ...x, steps: v }))), bar(d.steps, g.steps)),
          h('div', { class: 'hl-card' }, h('b', {}, `💧 물 ${d.water}/${g.water}잔`), cups),
          h('div', { class: 'hl-card' }, h('b', {}, `😴 수면 ${d.sleep ?? '-'}시간`), num('어젯밤 잠잔 시간', d.sleep ?? 0, 0.5, 16, '7시간 이상이면 달성', (v) => save((x) => ({ ...x, sleep: v })))),
          ...TIMERS.map(([k, label, min]) => h('div', { class: 'hl-card' }, h('b', {}, `${label} ${d[k]}회`), timerBox(k, label, min)))),
        claim),
      h('section', { class: 'sheet', 'aria-labelledby': 'hl-w' }, h('div', { class: 'sheet__head' }, h('h2', { id: 'hl-w' }, '최근 7일 걸음')), chart, h('div', { class: 'hl-card' }, h('b', {}, `🚶 ${tr('걷기')} ${d.walkMin ?? 0}${tr('분')}`), walkBox()),
        num('오늘 체중', d.weight ?? 0, 0.1, 300, 'kg (적고 싶을 때만)', (v) => save((x) => ({ ...x, weight: v || undefined })))),
      sleepBox(s, today, d),
      quiz(),
      h('details', { class: 'sheet hl-goals' }, h('summary', {}, '목표 바꾸기'),
        num('하루 걸음 목표', g.steps, 500, 30000, '보', (v) => { setGoals({ ...g, steps: v }); render(); }),
        num('하루 물 목표', g.water, 1, 15, '잔', (v) => { setGoals({ ...g, water: v }); render(); })),
      h('p', { class: 'notice' }, '걸음 수는 휴대폰 건강 앱에서 보고 직접 넣어 주세요(센서 연동은 다음 후보). 서버에는 "오늘 3개 이상 달성"만 보내고, 기록 자체는 보내지 않아요.', ' ', reset)));
  }
  render();
  return { el, title: '건강 체크', dispose: () => { clearInterval(timer); walkOff(); clearTimeout(napT); } };
}
