/** 탄생석·탄생화: 달을 누르면 위 카드가 바뀐다. 생일을 넣어 둔 사람은 태어난 달부터 보인다 */
import { h, set, tr } from '../ui/dom.ts';
import { actBtn } from '../talk/session.ts';
import { kstYmd } from '../fortune/calc.ts';
import { readProfile } from '../fortune/profile.ts';
import { flowerPic, gemPic, GIFTS, MONTHS, signsOf, SOURCES } from '../fortune/birth.ts';

const pic = (src: string, size: number) => h('img', { src, alt: '', width: size, height: size, decoding: 'async' });

export function birthView(seen: () => void): HTMLElement {
  const mine = readProfile()?.m, now = kstYmd(new Date())[1];
  let m = mine ?? now;
  const card = h('section', { class: 'sheet bs', 'aria-labelledby': 'bs-t' }), grid = h('div', { class: 'bs-grid' });

  function paint() {
    const x = MONTHS[m - 1]!, [a, b] = signsOf(m), when = m === mine ? '내가 태어난 달이에요.' : m === now ? '이번 달이에요.' : '';
    const row = (k: string, v: string) => h('div', {}, h('dt', {}, k), h('dd', {}, v));
    set(card,
      h('h2', { id: 'bs-t', tabindex: -1 }, `${m}월의 탄생석과 탄생화`), when ? h('p', { class: 'bs-when' }, when) : null,
      h('div', { class: 'bs-pair' },
        h('figure', {}, pic(gemPic(m), 132), h('figcaption', {}, h('b', {}, x.stone), h('span', {}, '탄생석'))),
        h('figure', {}, pic(flowerPic(m), 132), h('figcaption', {}, h('b', {}, x.flower), h('span', {}, '탄생화')))),
      h('p', { class: 'bs-means' }, h('span', {}, '꽃말'), h('b', {}, x.means)),
      h('p', { class: 'bs-about' }, x.about),
      h('dl', { class: 'bs-more' },
        x.stones.length ? row('함께 꼽는 탄생석', x.stones.map(tr).join(', ')) : null,
        ...x.flowers.map(([name, means]) => row('함께 꼽는 탄생화', `${tr(name!)} (${tr(means!)})`)),
        h('div', {}, h('dt', {}, '이 달의 별자리'), h('dd', {}, h('a', { href: '#/fortune/star' }, `${tr(a)}, ${tr(b)}`)))),
      actBtn('카드 그림 만들기', 'btn--block', async () => {
        await (await import('../fortune/result-card.ts')).openResult({ kind: `${m}월의 탄생석과 탄생화`, title: `${tr(x.stone)}, ${tr(x.flower)}`,
          cards: [{ src: gemPic(m), name: x.stone, text: x.about, mark: true, plate: true }, { src: flowerPic(m), name: x.flower, text: `${tr('꽃말')}: ${tr(x.means)}`, mark: true, plate: true }] });
      }));
    [...grid.children].forEach((e, i) => e.setAttribute('aria-pressed', String(i + 1 === m)));
  }

  grid.append(...MONTHS.map((x, i) => h('button', { type: 'button', onclick: () => {
    m = i + 1; paint(); seen();
    card.scrollIntoView({ block: 'start' }); card.querySelector('h2')!.focus({ preventScroll: true });
  } }, h('b', {}, `${i + 1}월`), h('span', { class: 'bs-duo' }, pic(gemPic(i + 1), 44), pic(flowerPic(i + 1), 44)), h('span', {}, x.stone), h('span', {}, x.flower))));
  paint(); if (mine) seen();

  return h('div', {}, card,
    h('section', { class: 'sheet', 'aria-labelledby': 'bs-all' }, h('h2', { id: 'bs-all' }, '열두 달 한눈에 보기'), h('p', { class: 'muted' }, '태어난 달이나 궁금한 달을 누르세요.'), grid),
    h('section', { class: 'sheet', 'aria-labelledby': 'bs-gift' }, h('h2', { id: 'bs-gift' }, '꽃을 선물할 때'),
      h('p', { class: 'muted bs-about' }, '아쉬운 뜻으로 적은 책도 있는 꽃이에요. 같은 꽃도 색과 나라, 책마다 뜻이 달라요. 받는 분이 좋아하는 꽃이라면 걱정하지 않아도 돼요.'),
      h('dl', { class: 'bs-more' }, ...GIFTS.map(([name, means]) => h('div', {}, h('dt', {}, name!), h('dd', {}, means!)))),
      h('p', { class: 'tr-credit bs-src' }, '재미로 보는 이야기예요. 나라와 책마다 조금씩 달라요. 고른 달은 저장하지 않아요. 그림은 직접 그렸어요.', ' ', tr('참고'), ': ',
        ...SOURCES.flatMap((s, i) => [i ? ', ' : '', h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.name)]))));
}
