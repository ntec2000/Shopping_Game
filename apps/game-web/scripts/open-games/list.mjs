/**
 * 묶은 공개 게임의 화면용 목록(src/games/open-list.ts)과 출처 표(docs/OPEN-GAMES-LIST.md)를 games.json에서 만든다.
 * 쓰는 법: node scripts/open-games/list.mjs   (pack.mjs 뒤에, 파일과 그림이 모두 있어야 목록에 들어간다)
 */
import { gameVersion } from './version.mjs';
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname, app = path.resolve(here, '../..'), dir = path.join(app, 'public/open-games');
const games = JSON.parse(fs.readFileSync(path.join(here, 'games.json'), 'utf8'));
const has = (g) => ['html', 'webp', 'txt'].every((e) => fs.existsSync(path.join(dir, `${g.id}.${e}`)));
const by = (g) => g.by || g.repo.split('/')[0];
const rows = games.filter(has).map((g) => {
  const b = fs.readFileSync(path.join(dir, `${g.id}.html`));
  const size = Buffer.byteLength(b.toString().replaceAll('\r\n', '\n'));
  return { id: g.id, name: g.name, tag: g.tag, desc: g.desc, how: g.how, by: by(g), license: g.license, mb: Math.max(0.1, Math.round(size / 1e5) / 10), v: gameVersion(b, fs.readFileSync(path.join(dir, `${g.id}.webp`))), ...(g.land ? { land: true } : {}) };
});
const q = (v) => JSON.stringify(v).replace(/"((?:[^"\\]|\\.)*)"/g, (_, s) => `'${s.replaceAll('\\"', '"').replaceAll("'", "\\'")}'`);
fs.writeFileSync(path.join(app, 'src/games/open-list.ts'), `/** 자동으로 만든 파일: scripts/open-games/list.mjs. 직접 고치지 말고 games.json을 고친다. */
export interface OpenGame { id: string; name: string; tag: string; desc: string; how: string[]; by: string; license: string; mb: number; v: string; land?: boolean }
export const LIST: OpenGame[] = [
${rows.map((r) => `  { ${Object.entries(r).map(([k, v]) => `${k}: ${q(v)}`).join(', ')} },`).join('\n')}
];
`);
fs.writeFileSync(path.resolve(app, '../../docs/OPEN-GAMES-LIST.md'), `# 공개 게임 출처 표

자동으로 만든 표입니다(\`apps/game-web/scripts/open-games/list.mjs\`). 라이선스 전문은 \`public/open-games/<id>.txt\`에 있습니다.

| 번호 | id | 이름 | 갈래 | 원작 | 커밋 | 라이선스 | 그림·소리 |
|---|---|---|---|---|---|---|---|
${games.filter(has).map((g, i) => `| ${i + 1} | \`${g.id}\` | ${g.name} | ${g.tag} | [${g.repo}](https://github.com/${g.repo}) | \`${g.commit.slice(0, 7)}\` | ${g.license} | ${g.art || '코드로 그림(자료 파일 없음)'} |`).join('\n')}
`);
console.log(`${rows.length}종, 모두 ${rows.reduce((a, r) => a + r.mb, 0).toFixed(1)}MB · 빠짐: ${games.filter((g) => !has(g)).map((g) => g.id).join(' ') || '없음'}`);
