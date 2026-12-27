/** 미니게임 규칙 시험 자료 만들기: 자동으로 둔 판의 씨앗·기록·결과. 화면(TS)과 서버(PHP)가 같은 결과를 내는지 양쪽 시험이 본다 */
import { writeFileSync } from 'node:fs';
import { create, MINI_IDS } from '../src/games/mini/rules.ts';
import { bot } from '../test/mini-bot.ts';
const out = [];
for (const id of MINI_IDS) for (let k = 1; k <= 8; k++) {
  const seed = (k * 7919 * 104729) % 2147483646 + 1, { log, end, sim } = bot(create(id, seed), k);
  out.push({ id, seed, end, log, score: sim.score, cleared: sim.cleared, passed: sim.passed() });
}
writeFileSync(new URL('../../../data/mini-cases.json', import.meta.url), `[\n${out.map((o) => JSON.stringify(o)).join(',\n')}\n]\n`);
for (const id of MINI_IDS) console.log(id, out.filter((o) => o.id === id).map((o) => `${o.score}${o.cleared ? '*' : ''}${o.passed ? '+' : ''}@${o.end}/${o.log.length}`).join(' '));
