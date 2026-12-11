// 성명학용 한자 표 만들기: KS X 1001 한자 4,888자 + 음(hanja 패키지, MIT) + 원획(unicode-han-radical-stroke, MIT, Unihan)
// 사용: node scripts/gen-hanja.mjs <hanja 패키지 폴더> <unicode-han-radical-stroke 패키지 폴더>
import { readFileSync, writeFileSync } from 'node:fs';
const [hjDir, rsDir] = process.argv.slice(2);
const eum = JSON.parse(readFileSync(`${hjDir}/lib/data/hanjaeum.json`, 'utf8'));
const { getRadicalStroke } = await import(`${rsDir}/index.mjs`);
// 강희 부수 번호별 획수 (1~214)
const RAD = [[1, 6, 1], [7, 29, 2], [30, 60, 3], [61, 94, 4], [95, 117, 5], [118, 146, 6], [147, 166, 7], [167, 175, 8], [176, 184, 9],
  [185, 194, 10], [195, 200, 11], [201, 204, 12], [205, 208, 13], [209, 210, 14], [211, 211, 15], [212, 213, 16], [214, 214, 17]];
const radStrokes = (r) => RAD.find(([a, b]) => r >= a && r <= b)[2];
const NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }; // 수 글자는 뜻의 수로 센다
const dec = new TextDecoder('euc-kr');
const by = {}; let n = 0;
for (let a = 0xca; a <= 0xfd; a++) for (let b = 0xa1; b <= 0xfe; b++) {
  const ch = dec.decode(new Uint8Array([a, b]));
  if (ch.length !== 1 || ch.codePointAt(0) < 0x4e00 || ch.codePointAt(0) > 0x9fff) continue;
  const rs = getRadicalStroke(ch.codePointAt(0)), r = eum[ch];
  if (!rs || !r) continue;
  const w = NUM[ch] ?? radStrokes(rs.radical) + Math.max(0, rs.residualStrokes);
  ((by[r] ??= {})[ch] ??= w); n++;
}
// 한 글자에 음이 여럿인 것 중 이름에 자주 쓰는 음 (패키지 표에는 음이 하나뿐)
const EXTRA = { 金: ['김'], 車: ['차', '거'], 樂: ['악', '요'], 復: ['복', '부'], 更: ['갱'], 參: ['삼'], 北: ['배'], 宅: ['댁'], 度: ['탁'], 洞: ['통'] };
for (const [ch, rs] of Object.entries(EXTRA)) {
  const all = Object.values(by).find((v) => ch in v);
  if (all) for (const r of rs) (by[r] ??= {})[ch] = all[ch];
}
// 음절 → "글자획수글자획수..." 로 줄여 저장 (예: "金8 今4")
const out = Object.fromEntries(Object.entries(by).sort().map(([k, v]) => [k, Object.entries(v).map(([c, w]) => c + w).join(' ')]));
writeFileSync(new URL('../apps/game-web/src/fortune/hanja-name.json', import.meta.url), JSON.stringify(out));
console.log(n, 'hanja,', Object.keys(out).length, 'syllables');
