import { play as sfx } from '../ui/sfx-game.ts';
import { beat } from '../ui/sfx-beat.ts';
import { api, type CardItem, type PublicItem, type QuizGame, type QuizKind } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { acts, fmtWon, h, prefersReducedMotion, set, withBusy } from '../ui/dom.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { burst, loading, retryView, showError } from './common.ts';
import { productArt } from './play.ts';

/** 문제형 게임 6종 정보 (보상·횟수는 서버 상태에서 받는다) */
export const QUIZ_GAMES: Record<QuizKind, { name: string; desc: string; icon: string }> = {
  quiz: { name: '가격 맞히기', desc: '매장 상품 가격을 4지선다로 맞혀요', icon: '₩' },
  hilo: { name: '더 비싼 상품', desc: '두 상품 중 더 비싼 쪽을 골라요', icon: '⇅' },
  cheapest: { name: '최저가 찾기', desc: '네 상품 중 가장 싼 상품을 찾아요', icon: '↓' },
  whichstore: { name: '어느 매장?', desc: '상품을 보고 파는 매장을 맞혀요', icon: '⌂' },
  budget: { name: '예산 장보기', desc: '예산 안에서 살 수 있는 상품을 골라요', icon: '◎' },
  flash: { name: '순간 기억', desc: '3초 동안 본 상품을 기억해요', icon: '◉' },
};

const asCard = (i: PublicItem) => ({ ...i, price: i.price ?? 0, storeName: i.storeName ?? '' }) as CardItem;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function quizPage(kind: QuizKind = 'quiz'): Page {
  const el = h('div', { class: 'qz' });
  const meta = QUIZ_GAMES[kind], drum = beat('bounce');

  async function intro() {
    drum.stop();
    set(el, loading(2));
    try {
      const all = await api.miniStatus();
      const st = kind === 'quiz' ? { ...all.quiz } : { ...all.easy.find((e) => e.kind === kind)!, questions: 5, passScore: 4 };
      const left = Math.max(0, st.dailyLimit - st.rewardedToday);
      const start = h('button', { class: 'btn btn--mint btn--block btn--lg', type: 'button' }, '게임 시작');
      start.addEventListener('click', () => withBusy(start, async () => { try { play(await api.quizStart(kind)); } catch (e) { showError(e); } }));
      set(el, h('section', { class: 'sheet setup qz__intro' },
        h('div', { class: 'qz__badge', 'aria-hidden': 'true' }, meta.icon),
        h('h2', {}, meta.name),
        h('p', { class: 'muted' }, `${meta.desc}. ${st.questions}문제 중 ${st.passScore}개 이상 맞히면 ${st.reward}P를 드려요.`),
        h('ul', { class: 'qz__facts num' },
          h('li', {}, h('b', {}, `${st.reward}P`), '성공 보상'),
          h('li', {}, h('b', {}, `${left}회`), '오늘 남은 보상'),
          h('li', {}, h('b', {}, '2분'), '제한 시간')),
        start,
        h('p', { class: 'notice' }, '문제는 동네 매장 상품으로 만들어져요.')));
    } catch { set(el, retryView(intro)); }
  }

  function play(g: QuizGame) {
    let q = 0, score = 0;
    const deadline = Date.parse(g.startedAt) + g.timeLimitMs;
    const steps = g.questions.map(() => h('i', {}));
    const timeBar = h('div', { class: 'qz__time' }, h('span', {}));
    (timeBar.firstChild as HTMLElement).style.animationDuration = `${Math.max(0, deadline - Date.now())}ms`;
    const scoreEl = h('b', { class: 'num' }, '0');
    const hud = h('div', { class: 'qz__hud' }, h('div', { class: 'qz__steps', 'aria-hidden': 'true' }, ...steps), h('p', { class: 'num' }, '맞힌 수 ', scoreEl), timeBar);
    const stage = h('section', { class: 'sheet qz__stage', 'aria-live': 'polite' });
    set(el, hud, stage); drum.start();

    const show = async () => {
      const qq = g.questions[q]!;
      steps.forEach((s, i) => s.className = i < q ? 'is-done' : i === q ? 'is-now' : '');
      if (qq.show) { // 순간 기억: 잠깐 보여 주고 가린다
        const bar = h('div', { class: 'qz__flashbar' }, h('span', {}));
        (bar.firstChild as HTMLElement).style.animationDuration = `${qq.showMs ?? 3000}ms`;
        set(stage, h('h2', { class: 'qz__q' }, '이 상품들을 기억하세요'), bar,
          h('div', { class: 'qz__grid' }, ...qq.show.map((it) => tile(it))));
        await wait(qq.showMs ?? 3000);
      }
      const buttons = qq.choices.map((c) => c.item
        ? h('button', { class: 'qz__pick', type: 'button' }, productArt(asCard(c.item), c.item.hue, 'qz__pickart'), h('span', { class: 'qz__pickname' }, c.item.name), c.item.storeName ? h('small', {}, c.item.storeName) : null)
        : h('button', { class: 'choice', type: 'button' }, c.label));
      const itemChoices = !!qq.choices[0]?.item;
      buttons.forEach((b, i) => b.addEventListener('click', async () => {
        buttons.forEach((x) => { x.disabled = true; });
        b.classList.add('is-picked');
        try {
          const r = await api.quizAnswer(g.id, q, i);
          score = r.score; scoreEl.textContent = String(score);
          buttons[r.answer]!.classList.add('is-right');
          if (!r.correct) b.classList.add('is-wrong'); else if (!prefersReducedMotion()) burst(b);
          steps[q]!.classList.add(r.correct ? 'is-ok' : 'is-no');
          haptic(r.correct ? 'success' : 'error', false); sfx(r.correct ? 'correct' : 'wrong');
          await wait(850);
          if (r.done) return done(r.reward, r.limitReached);
          q++; void show();
        } catch (e) { showError(e); void intro(); }
      }));
      set(stage,
        h('p', { class: 'qz__no num' }, `${q + 1} / ${g.questions.length}`),
        h('h2', { class: 'qz__q' }, qq.prompt),
        qq.item ? h('div', { class: 'qz__item' }, productArt(asCard(qq.item), qq.item.hue, 'quiz__art'),
          qq.item.storeName ? h('p', { class: 'muted' }, qq.item.storeName) : null,
          qq.item.price !== undefined ? h('p', { class: 'qz__price num' }, `${qq.item.name} · ${fmtWon(qq.item.price)}`) : null) : null,
        h('div', { class: itemChoices ? `qz__grid qz__grid--${buttons.length}` : 'choices' }, ...buttons));
    };
    const tile = (it: PublicItem) => h('div', { class: 'qz__tile' }, productArt(asCard(it), it.hue, 'qz__pickart'), h('span', { class: 'qz__pickname' }, it.name));

    const done = (reward: number, limit: boolean) => {
      drum.stop();
      if (reward > 0) void refreshPoints();
      const card = h('div', { class: `result__card${reward > 0 ? ' is-win' : ''}` },
        h('div', { class: 'result__ring num', style: `--p:${score / g.questions.length}` }, h('b', {}, String(score)), h('small', {}, `/ ${g.questions.length}`)),
        h('p', { class: 'result__big num', id: 'rt' }, reward > 0 ? `+${reward}P` : score >= g.passScore ? '성공!' : '아쉬워요'),
        h('p', { class: 'muted' }, reward > 0 ? `${score}개를 맞혀 포인트를 받았어요.` : limit ? '오늘 이 게임 보상은 이미 받았어요.' : `${g.passScore}개 이상 맞히면 포인트를 받아요.`),
        acts(h('button', { class: 'btn btn--mint btn--block', type: 'button', onclick: () => void intro() }, '다시 하기'),
        h('a', { class: 'btn btn--line btn--block', href: '#/play', role: 'button' }, '다른 게임')));
      el.append(h('div', { class: 'result', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'rt' }, card));
      sfx(reward > 0 ? 'win' : 'lose');
      if (reward > 0 && !prefersReducedMotion()) burst(card, 18);
    };
    void show();
  }

  void intro();
  return { el, title: meta.name, dispose: drum.stop };
}
