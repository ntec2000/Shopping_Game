import { api, type QuizGame } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { fmtWon, h, set, withBusy } from '../ui/dom.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';
import { productArt } from './play.ts';

export function quizPage(): Page {
  const el = h('div', {});

  async function intro() {
    set(el, loading(2));
    try {
      const st = (await api.miniStatus()).quiz;
      const start = h('button', { class: 'btn btn--mint btn--block', type: 'button' }, '퀴즈 시작');
      start.addEventListener('click', () => withBusy(start, async () => { try { play(await api.quizStart()); } catch (e) { showError(e); } }));
      set(el, h('section', { class: 'sheet setup' },
        h('div', { class: 'sheet__head' }, h('h2', {}, '가격 맞히기')),
        h('p', { class: 'muted' }, `동네 매장 상품 ${st.questions}개의 가격을 맞혀 보세요. ${st.passScore}개 이상 맞히면 ${st.reward}P를 드려요.`),
        h('p', { class: 'muted num' }, `오늘 보상 ${st.rewardedToday}/${st.dailyLimit}회 · 2분 안에 풀어야 해요`),
        start));
    } catch { set(el, retryView(intro)); }
  }

  function play(g: QuizGame) {
    let q = 0, score = 0;
    const show = () => {
      const { item, choices } = g.questions[q]!;
      const buttons = choices.map((p, i) => h('button', { class: 'choice num', type: 'button' }, fmtWon(p)));
      buttons.forEach((b, i) => b.addEventListener('click', async () => {
        buttons.forEach((x) => { x.disabled = true; });
        try {
          const r = await api.quizAnswer(g.id, q, i);
          score = r.score;
          buttons[r.answer]!.classList.add('is-right');
          if (!r.correct) b.classList.add('is-wrong');
          haptic(r.correct ? 'success' : 'error');
          await new Promise((res) => setTimeout(res, 900));
          if (r.done) return done(r.reward, r.limitReached);
          q++; show();
        } catch (e) { showError(e); void intro(); }
      }));
      set(el,
        h('div', { class: 'hud hud--2' }, h('p', {}, '문제', h('b', { class: 'num' }, `${q + 1}/${g.questions.length}`)), h('p', {}, '맞힌 수', h('b', { class: 'num' }, String(score)))),
        h('section', { class: 'sheet quiz' },
          productArt({ ...item, price: 0 }, item.hue, 'quiz__art'),
          h('p', { class: 'muted' }, item.storeName),
          h('h2', { class: 'quiz__q' }, `${item.name}, 얼마일까요?`),
          h('div', { class: 'choices' }, ...buttons)));
    };
    const done = (reward: number, limit: boolean) => {
      if (reward > 0) void refreshPoints();
      el.append(h('div', { class: 'result', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'rt' },
        h('div', { class: 'result__card' },
          h('p', { class: 'result__big num', id: 'rt' }, reward > 0 ? `${reward}P 받았어요` : `${g.questions.length}문제 중 ${score}개`),
          h('p', { class: 'muted' }, reward > 0 ? `${score}개를 맞혔어요.` : limit ? '오늘 퀴즈 보상은 이미 받았어요.' : `${g.passScore}개 이상 맞히면 포인트를 받아요.`),
          h('button', { class: 'btn btn--mint btn--block', type: 'button', onclick: () => void intro() }, '다시 풀기'),
          h('a', { class: 'btn btn--line btn--block', href: '#/play', role: 'button' }, '게임 목록'))));
    };
    show();
  }

  void intro();
  return { el, title: '가격 맞히기' };
}
