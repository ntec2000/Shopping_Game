// 화면 규칙(engine.ts)으로 여러 판을 두고 수순과 끝 모양을 적는다. 서버 시험(CardDuelTest.php)이 같은 판이 나오는지 본다.
// 쓰는 법: node scripts/duel/cases.mjs > test/duel-cases.json
import { DATA, options, play, start, think } from '../../src/games/duel/engine.ts';
const out = [];
for (let i = 0; i < 45; i++) {
  const kind = 1 + i % 3, foe = 1 + Math.floor(i / 3) % 3, level = i % 5 === 4 ? 2 : i % 2, rule = ['basic', 'fast', 'long'][Math.floor(i / 9) % 3], seed = 1 + i * 7919 * 31;
  const s = start(seed, [kind, foe], [DATA.decks[kind], DATA.decks[foe]], rule), moves = []; let r = seed;
  while (s.win === -1) {
    if (s.p) { play(s, think(s, level)); continue; }
    // 사람 자리: 아무 수나 섞어 여러 규칙을 지나가게 한다
    r = (r * 48271) % 2147483647; const all = options(s), mv = r % 9 === 0 && !s.swap && s.hand[0].length && s.deck[0].length ? ['r', 0] : r % 7 === 0 || !all.length ? ['e'] : i % 4 === 0 ? think(s, 1) : all[r % all.length];
    moves.push(mv); play(s, mv);
  }
  out.push({ seed, kind, foe, level, rule, moves, win: s.win, t: s.t, end: s.u.map((u) => [u.c, u.x, u.y, u.a, u.h].join()).join(' '), r: s.r });
}
console.log('[\n' + out.map((c) => JSON.stringify(c)).join(',\n') + '\n]');
