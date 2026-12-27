import { api } from '../api/index.ts';
import { kstDay } from '../config.ts';
import { fmtNum, h, raw, toast, withBusy, tr } from '../ui/dom.ts';
import { play } from '../ui/sfx.ts';
import { icon } from '../ui/icons.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { HEALTH_MIN, HEALTH_POINTS } from '../extras/extras.ts';
import { HEALTH_QUIZ, clamp, clearHealth, empty, doneCount, loadHealth, setGoals, updateDay, week, SLEEP_TAGS, sleepScore, tagCompare, type HealthDay } from '../health/health.ts';

const BED = 'kkb-sleep-bed';
import { showError } from './common.ts';
import { shown } from '../ui/shown.ts';
import { walkBox } from '../health/walk.ts';

// 그림: Lucide(ISC). 글 앞의 이모지는 번역 열쇠라 두고, 화면에서만 뗀다
const DROP = icon('M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z');
const STEPS = icon('M4 16v-2.4C4 11.5 3 10.5 3 8c0-2.7 1.5-6 4.5-6C9.4 2 10 3.8 10 5.5c0 3.1-2 5.7-2 8.7V16a2 2 0 1 1-4 0z', 'M20 20v-2.4c0-2.1 1-3.1 1-5.6 0-2.7-1.5-6-4.5-6C14.6 6 14 7.8 14 9.5c0 3.1 2 5.7 2 8.7V20a2 2 0 1 0 4 0z', 'M16 17h4', 'M4 13h4');
const MOON = icon('M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z');
const POSE = { stretch: icon('M12 4a1 1 0 1 0 0 2 1 1 0 0 0 0-2', 'M9 20l3-6 3 6', 'M6 8l6 2 6-2', 'M12 10v4'), meditate: icon('M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10z', 'M2 21c0-3 1.9-5.4 5.1-6 2.4-.5 4.9-2 5.9-3') };
const plain = (s: string) => tr(s).replace(/^[^\p{L}\p{N}]+/u, ''), cap = (ic: () => SVGElement, s: string) => h('b', { class: 'hl-cap' }, ic(), raw(plain(s)));

const TIMERS = [['stretch', '🧘 스트레칭', 3], ['meditate', '🌿 호흡·명상', 3]] as const;

/** 건강 체크: 걷기(직접 입력)·물·스트레칭·명상 타이머·수면 기록. 기록은 이 기기에만 저장. 참고용, 의학적 진단 아님 */
export function healthPage(): Page {
  const el = h('div', {});
  let timer = 0, napT = 0;
  const day = () => kstDay(Date.now());
  const save = (fn: (d: HealthDay) => HealthDay) => { updateDay(day(), fn); render(); };

  function num(label: string, value: number, step: number, max: number, unit: string, apply: (n: number) => void) {
    const input = h('input', { class: 'input hl-num', type: 'number', inputmode: 'numeric', min: '0', max: String(max), step: String(step), value: String(value), 'aria-label': label }) as HTMLInputElement;
    input.addEventListener('change', () => { const v = Number(input.value); apply(step < 1 ? Math.min(max, Math.max(0, Math.round((Number.isFinite(v) ? v : 0) / step) * step)) : clamp(v, 0, max)); });
    return h('label', { class: 'hl-field' }, h('span', {}, label), input, h('small', { class: 'muted' }, unit));
  }
  function bar(v: number, goal: number) { const i = h('i', {}); i.style.width = `${Math.min(100, (v / goal) * 100)}%`; return h('span', { class: 'hl-bar', 'aria-hidden': 'true' }, i); }

  const walk = walkBox((n, min) => save((d) => ({ ...d, steps: Math.min(100_000, d.steps + n), walkMin: (d.walkMin ?? 0) + min })), () => {});
  function timerBox(key: 'stretch' | 'meditate', label: string, min: number) {
    const out = h('b', { class: 'num hl-clock', 'aria-live': 'polite' }, `${min}:00`);
    const btn = h('button', { type: 'button', class: 'btn btn--mint' }, raw(plain(`${tr(label)} ${min}분 시작`)));
    btn.addEventListener('click', () => {
      if (timer) { clearInterval(timer); timer = 0; btn.textContent = plain(`${tr(label)} ${min}분 시작`); out.textContent = `${min}:00`; return; }
      const end = Date.now() + min * 60_000;
      btn.textContent = tr('그만하기');
      timer = window.setInterval(() => {
        const t = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        out.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
        if (!t) { clearInterval(timer); timer = 0; play('coin'); toast(plain(`${label} 완료!`)); save((d) => ({ ...d, [key]: d[key] + 1 })); }
      }, 500);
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
    const min = shown('rules.healthMin', HEALTH_MIN), pts = shown('rules.healthPoints', HEALTH_POINTS); // 관리자가 정한 값, 서버 판정과 같게
    const claim = h('button', { type: 'button', class: 'btn btn--block btn--lg', disabled: n < min }, n < min ? `${min}개 달성하면 +${pts}P (${n}/${min})` : `건강 미션 ${pts}P 받기`);
    claim.addEventListener('click', () => void withBusy(claim, async () => {
      try { const r = await api.healthClaim(n); play('coin'); toast(`건강 미션 ${fmtNum(r.credited)}P`); void refreshPoints(r.balance); claim.textContent = tr('오늘 보상 받음'); claim.disabled = true; } catch (e) { showError(e); }
    }));
    const cups = h('div', { class: 'hl-cups', role: 'group', 'aria-label': `물 ${d.water}/${g.water}잔` }, ...Array.from({ length: Math.max(g.water, d.water) }, (_, i) => {
      const b = h('button', { type: 'button', class: `hl-cup${i < d.water ? ' is-on' : ''}`, 'aria-label': `물 ${i + 1}잔`, 'aria-pressed': String(i < d.water) }, DROP());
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
      h('p', { class: 'hl-note', role: 'note' }, raw(plain('⚕️ 참고용 기록이에요. 의학적 진단이나 치료를 대신하지 않아요. 몸이 불편하면 전문가와 상담하세요. 기록은 이 기기에만 저장돼요.'))),
      h('section', { class: 'sheet', 'aria-labelledby': 'hl-h' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'hl-h' }, '오늘의 건강 체크'), h('span', { class: 'muted num' }, `${n}/5`)),
        h('div', { class: 'hl-grid' },
          h('div', { class: 'hl-card' }, cap(STEPS, '🚶 걷기'), num('오늘 걸음 수', d.steps, 500, 100000, `목표 ${fmtNum(g.steps)}보`, (v) => save((x) => ({ ...x, steps: v }))), bar(d.steps, g.steps)),
          h('div', { class: 'hl-card' }, cap(DROP, `💧 물 ${d.water}/${g.water}잔`), cups),
          h('div', { class: 'hl-card' }, cap(MOON, `😴 수면 ${d.sleep ?? '-'}시간`), num('어젯밤 잠잔 시간', d.sleep ?? 0, 0.5, 16, '7시간 이상이면 달성', (v) => save((x) => ({ ...x, sleep: v })))),
          ...TIMERS.map(([k, label, min]) => h('div', { class: 'hl-card' }, cap(POSE[k], `${label} ${d[k]}회`), timerBox(k, label, min)))),
        claim),
      h('section', { class: 'sheet', 'aria-labelledby': 'hl-w' }, h('div', { class: 'sheet__head' }, h('h2', { id: 'hl-w' }, '최근 7일 걸음')), chart, h('div', { class: 'hl-card' }, cap(STEPS, `${tr('걷기')} ${d.walkMin ?? 0}${tr('분')}`), walk.el, h('a', { class: 'btn btn--line btn--sm', href: '#/steps' }, '걸음 기록 보기')),
        num('오늘 체중', d.weight ?? 0, 0.1, 300, 'kg (적고 싶을 때만)', (v) => save((x) => ({ ...x, weight: v || undefined })))),
      sleepBox(s, today, d),
      quiz(),
      h('details', { class: 'sheet hl-goals' }, h('summary', {}, '목표 바꾸기'),
        num('하루 걸음 목표', g.steps, 500, 30000, '보', (v) => { setGoals({ ...g, steps: v }); render(); }),
        num('하루 물 목표', g.water, 1, 15, '잔', (v) => { setGoals({ ...g, water: v }); render(); })),
      h('p', { class: 'notice' }, tr('걸음 수는 휴대폰 건강 앱에서 보고 직접 넣어 주세요(센서 연동은 다음 후보). 서버에는 "오늘 3개 이상 달성"만 보내고, 기록 자체는 보내지 않아요.').replace('3', String(min)), ' ', reset)));
  }
  render();
  return { el, title: '건강 체크', dispose: () => { clearInterval(timer); walk.stop(); clearTimeout(napT); } };
}
