/**
 * 이미 묶은 공개 게임의 소리 부분만 새로 바꾼다. (저장소를 다시 받지 않고 shim.js의 소리 부분과 games.json의 cue를 넣는다)
 * 쓰는 법: node scripts/open-games/sound.mjs && node scripts/open-games/list.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname, dir = path.resolve(here, '../../public/open-games'), FROM = '  // ── 소리:', TO = '  // ── 글:';
const cut = (s, id) => { const a = s.indexOf(FROM), b = s.indexOf(TO, a); if (a < 0 || b < 0) throw new Error(`${id}: 소리 부분을 찾지 못했어요`); return [a, b]; };
const js = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const shim = fs.readFileSync(path.join(here, 'shim.js'), 'utf8'), part = js(shim.slice(...cut(shim, 'shim')));
let n = 0;
for (const g of JSON.parse(fs.readFileSync(path.join(here, 'games.json'), 'utf8'))) {
  const f = path.join(dir, `${g.id}.html`); if (!fs.existsSync(f)) continue;
  let s = fs.readFileSync(f, 'utf8'); const [a, b] = cut(s, g.id); s = s.slice(0, a) + part + s.slice(b);
  if (g.cue) { // 설정은 window.__KKB={…};/* 공개 게임 한 판을 … 모양으로 들어 있다
    const i = s.indexOf('window.__KKB=') + 13, j = s.indexOf(';/* 공개 게임 한 판을', i); if (i < 13 || j < 0) throw new Error(`${g.id}: 설정을 찾지 못했어요`);
    s = s.slice(0, i) + js(JSON.stringify({ ...JSON.parse(s.slice(i, j).replaceAll('<\\!--', '<!--')), cue: g.cue })) + s.slice(j);
  }
  fs.writeFileSync(f, s); n++;
}
console.log(`${n}종의 소리를 바꿨어요`);
