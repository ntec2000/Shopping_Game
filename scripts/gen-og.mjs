import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = '/home/user/shopping_game/apps/game-web/public';
const sym = readFileSync(`${root}/kkakkaba-symbol.svg`, 'utf8');
const fontDir = createRequire(import.meta.url).resolve('pretendard/dist/web/variable/pretendardvariable.css', { paths: [`${root}/..`] }).replace(/\/[^/]+$/, '');
const woff = readFileSync(`${fontDir}/woff2/PretendardVariable.woff2`).toString('base64');
const css = `@font-face{font-family:'Pretendard Variable';font-weight:45 920;src:url(data:font/woff2;base64,${woff}) format('woff2')}`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await p.setContent(`<style>${css} *{margin:0;box-sizing:border-box} body{width:1200px;height:630px;font-family:'Pretendard Variable';background:linear-gradient(135deg,#7950EA 0%,#5b34d6 55%,#30D1B4 140%);color:#fff;display:grid;grid-template-columns:1fr 360px;align-items:center;padding:0 90px;overflow:hidden}
h1{font-size:76px;font-weight:900;letter-spacing:-.03em;line-height:1.05} p{font-size:34px;font-weight:600;opacity:.92;margin-top:22px;line-height:1.35} .chips{display:flex;gap:12px;margin-top:34px} .chips span{font-size:24px;font-weight:800;padding:10px 20px;border-radius:99px;background:rgba(255,255,255,.18)}
.logo{width:340px;height:340px;border-radius:84px;background:#fff;display:grid;place-items:center;box-shadow:0 30px 60px rgba(20,10,60,.35)} .logo svg{width:230px;height:230px}</style>
<div><h1>까까바<br>흥정 게임쇼핑</h1><p>게임하고 포인트 모아<br>동네 매장 할인권으로</p><div class="chips"><span>실시간 경매</span><span>무료 게임 15종</span><span>매장 경품</span></div></div><div class="logo">${sym}</div>`);
await p.waitForTimeout(400);
await p.screenshot({ path: `${root}/og-image.jpg`, type: 'jpeg', quality: 88 });
for (const [n, s] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180], ['favicon-32.png', 32]]) {
  const q = await b.newPage({ viewport: { width: s, height: s }, deviceScaleFactor: 1 });
  await q.setContent(`<style>*{margin:0}body{width:${s}px;height:${s}px;display:grid;place-items:center;background:#fff}svg{width:${Math.round(s * .78)}px;height:${Math.round(s * .78)}px}</style>${sym}`);
  await q.screenshot({ path: `${root}/${n}` }); await q.close();
}
await b.close();
