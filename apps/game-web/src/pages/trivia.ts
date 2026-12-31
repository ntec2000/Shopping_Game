import { play as sfx } from '../ui/sfx-game.ts';
import { beat } from '../ui/sfx-beat.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { quizMedia } from '../ui/quizmedia.ts';
import { api, type TriviaBank, type TriviaReportReason, type TriviaRun } from '../api/index.ts';
import { openModal } from '../ui/modal.ts';
import { haptic } from '../bridge.ts';
import { acts, fmtNum, h, prefersReducedMotion, set, toast, withBusy, tr } from '../ui/dom.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { burst, loading, retryView, showError } from './common.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (c: number, a: number) => (a ? Math.round((c / a) * 100) : 0);

/** 상식 퀴즈 분야 목록 (30분야) */
export function triviaListPage(): Page {
  const el = h('div', {});
  async function load() {
    set(el, loading(3));
    try {
      const b: TriviaBank = await api.triviaBank();
      const total = b.categories.reduce((a, c) => a + c.count, 0);
      const mine = b.categories.reduce((a, c) => ({ a: a.a + c.my.answered, c: a.c + c.my.correct }), { a: 0, c: 0 });
      set(el,
        h('section', { class: 'sheet tv-head' },
          h('div', { class: 'sheet__head' }, h('h2', {}, '상식 퀴즈'), h('span', { class: 'muted num' }, `${b.categories.length}분야 · ${fmtNum(total)}문제`)),
          h('p', { class: 'muted' }, `한 판 ${b.questionsPerRun}문제, 맞힌 문제마다 ${b.pointsPerCorrect}P. 오늘 ${Math.min(b.todayRuns, b.dailyRuns)}/${b.dailyRuns}판 보상 받음.`),
          mine.a ? h('p', { class: 'tv-mine num' }, `내 정답률 ${pct(mine.c, mine.a)}% · 푼 문제 ${fmtNum(mine.a)}개`) : null),
        h('div', { class: 'tv-grid' }, ...b.categories.map((c) => h('a', { class: 'tv-cat', href: `#/trivia/${c.id}` },
          h('span', { class: 'tv-cat__icon', 'aria-hidden': 'true' }, emoji3d(c.icon, 40)), h('b', {}, c.name),
          h('small', { class: 'num' }, c.my.answered ? `정답률 ${pct(c.my.correct, c.my.answered)}% · 최고 ${c.my.best}점` : `${c.count}문제`)))));
    } catch { set(el, retryView(load)); }
  }
  void load();
  return { el, title: '상식 퀴즈' };
}

const REASONS: [TriviaReportReason, string][] = [['wrong_answer', '정답이 틀렸어요'], ['two_answers', '정답이 둘 이상이에요'], ['typo', '글자가 틀렸어요'], ['photo', '사진이 안 맞거나 안 보여요'], ['other', '그 밖의 문제']];

/** 문제 신고: 이유를 고르면 서버에 보낸다. 같은 문제는 한 번만 센다. */
function reportQuestion(runId: string, n: number, q: string, btn: HTMLButtonElement) {
  const list = h('div', { class: 'choices' }, ...REASONS.map(([k, t]) => {
    const b = h('button', { class: 'choice', type: 'button' }, t);
    b.addEventListener('click', () => withBusy(b, async () => {
      try {
        const r = await api.triviaReport(runId, n, k);
        m.close(); btn.disabled = true; btn.textContent = tr('신고함');
        toast(r.duplicate ? '이미 신고한 문제예요' : '신고했어요. 확인 후 고칠게요');
      } catch (e) { showError(e); }
    }));
    return b;
  }));
  const m = openModal(h('div', { class: 'tv-report' }, h('h2', {}, '문제 신고'), h('p', { class: 'muted' }, q), list), { label: '문제 신고' });
}

/** 한 판 풀기: 4지선다, 고르면 바로 정답·오답을 보여 주고 끝나면 통계 */
export function triviaPlayPage(category: string): Page {
  const el = h('div', { class: 'qz' }), drum = beat('bounce');
  async function start() {
    set(el, loading(2));
    try { play(await api.triviaStart(category)); } catch (e) { showError(e); set(el, retryView(start)); }
  }
  function play(run: TriviaRun) {
    document.querySelector('.topbar__title')?.replaceChildren(`${run.category.icon} ${run.category.name}`);
    let q = 0;
    const wrong: { q: string; mine: string; right: string }[] = [];
    const seen: { n: number; q: string }[] = [];
    const steps = run.questions.map(() => h('i', {}));
    const scoreEl = h('b', { class: 'num' }, '0'), earnEl = h('b', { class: 'num' }, '0P');
    const hud = h('div', { class: 'qz__hud' }, h('div', { class: 'qz__steps', 'aria-hidden': 'true' }, ...steps),
      h('p', { class: 'num' }, '맞힘 ', scoreEl, ' · ', earnEl));
    const stage = h('section', { class: 'sheet qz__stage', 'aria-live': 'polite' });
    set(el, hud, stage); drum.start();
    let earned = 0;
    const show = () => {
      const qq = run.questions[q]!;
      steps.forEach((s, i) => { if (i === q) s.classList.add('is-now'); });
      const buttons = qq.choices.map((c) => h('button', { class: 'choice', type: 'button' }, c));
      buttons.forEach((b, i) => b.addEventListener('click', async () => {
        buttons.forEach((x) => { x.disabled = true; });
        b.classList.add('is-picked');
        try {
          const r = await api.triviaAnswer(run.id, qq.n, i);
          seen.push({ n: qq.n, q: qq.q });
          buttons[r.answer]!.classList.add('is-right');
          if (!r.correct) { b.classList.add('is-wrong'); wrong.push({ q: qq.q, mine: qq.choices[i]!, right: qq.choices[r.answer]! }); }
          else if (!prefersReducedMotion()) burst(b);
          earned += r.credited; scoreEl.textContent = String(r.score); earnEl.textContent = `${fmtNum(earned)}P`;
          steps[q]!.classList.remove('is-now'); steps[q]!.classList.add(r.correct ? 'is-ok' : 'is-no');
          haptic(r.correct ? 'success' : 'error', false); sfx(r.correct ? 'correct' : 'wrong');
          await wait(r.correct ? 700 : 1300);
          if (r.done && r.result) return done(r.result);
          q++; show();
        } catch (e) { showError(e); }
      }));
      set(stage, h('p', { class: 'qz__no num' }, `${q + 1} / ${run.questions.length}`), qq.media ? quizMedia(qq.media) : null, h('h2', { class: 'qz__q' }, qq.q), h('div', { class: 'choices' }, ...buttons));
    };
    const done = (r: NonNullable<Awaited<ReturnType<typeof api.triviaAnswer>>['result']>) => {
      drum.stop();
      if (r.earned > 0) void refreshPoints();
      const again = h('button', { class: 'btn btn--mint btn--block', type: 'button' }, '한 판 더');
      again.addEventListener('click', () => withBusy(again, start));
      const card = h('div', { class: `result__card${r.score >= r.total * 0.7 ? ' is-win' : ''}` },
        h('div', { class: 'result__ring num', style: `--p:${r.score / r.total}` }, h('b', {}, String(r.score)), h('small', {}, `/ ${r.total}`)),
        h('p', { class: 'result__big num', id: 'tv-rt' }, r.earned > 0 ? `+${fmtNum(r.earned)}P` : r.score ? '수고했어요' : '다음엔 맞힐 거예요'),
        h('ul', { class: 'tv-stats num' },
          h('li', {}, h('b', {}, `${pct(r.category.correct, r.category.answered)}%`), '이 분야 정답률'),
          h('li', {}, h('b', {}, `${r.category.best}점`), '최고 점수'),
          h('li', {}, h('b', {}, fmtNum(r.category.answered)), '푼 문제')),
        wrong.length ? h('details', { class: 'tv-wrong' }, h('summary', {}, `틀린 문제 ${wrong.length}개 다시 보기`),
          h('ol', {}, ...wrong.map((w) => h('li', {}, h('p', {}, w.q), h('small', {}, '내 답 ', h('s', {}, w.mine), ' · 정답 ', h('b', {}, w.right)))))) : null,
        h('details', { class: 'tv-wrong' }, h('summary', {}, '이상한 문제가 있었나요? 신고하기'),
          h('ol', {}, ...seen.map((x) => {
            const b = h('button', { class: 'btn btn--line btn--small', type: 'button' }, '신고');
            b.addEventListener('click', () => reportQuestion(run.id, x.n, x.q, b));
            return h('li', { class: 'tv-rep' }, h('p', {}, x.q), b);
          }))),
        acts(again, h('a', { class: 'btn btn--line btn--block', href: '#/trivia', role: 'button' }, '다른 분야')));
      el.append(h('div', { class: 'result', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tv-rt' }, card));
      sfx(r.score >= r.total * 0.7 ? 'win' : r.score ? 'coin' : 'lose');
      if (r.score >= r.total * 0.7 && !prefersReducedMotion()) burst(card, 18);
    };
    show();
  }
  void start();
  return { el, title: '상식 퀴즈', dispose: drum.stop };
}
