import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { publicPages } from './src/talk/public-pages.ts';

// 까까바톡 시험: MATRIX_TARGET(예: http://서버:18008)이 있으면 회원용 API만 넘긴다. 관리자 API(/_synapse)는 넘기지 않는다.
const target = process.env.MATRIX_TARGET;
const proxy = target ? { '/_matrix/client': { target }, '/_matrix/media/v3/upload': { target } } : undefined;

/** 검색에 보이는 이름·설명·주소. 톡 앱과 쇼핑게임은 다른 사이트라 따로 적는다 */
const talk = process.env.VITE_TALK === '1';
const HEAD = talk ? {
  N: '까까바톡', T: '까까바톡 | 톡하다 한 판, 친구와 함께!', U: 'https://kkakkabatalk.com/', C: 'CommunicationApplication',
  D: '친구와 톡하고, 무료 게임으로 한 판! 단톡방, 동네 장터, 공동구매, 1:1 견적까지 앱 하나로 해결해요. 설치 없이 링크로 바로 열려요. 지금은 초대받은 분들과 시험 운영 중이에요.',
  K: '까까바톡, 까까바톡 게임쇼핑, 메신저, 단톡방, 무료 게임, 포인트 적립, 동네 가게, 공동구매, 1:1 견적, 실시간 경매, 동네 장터',
} : {
  N: '까까바톡', T: '까까바톡 · 무료 게임과 동네 장터', U: 'https://kkakkaba.com/reward/', C: 'GameApplication',
  D: '출석, 상식 퀴즈, 실시간 경매, 무료 게임을 한곳에서 즐기고 활동 포인트를 모아요. 동네 매장 소식과 장터도 함께 볼 수 있어요.',
  K: '까까바, 까까바톡 게임쇼핑, 포인트 적립, 앱테크, 동네 매장, 실시간 경매, 상식 퀴즈, 출석체크, 룰렛, 오늘의 운세, 무료 게임',
};
const WASM = talk ? " 'wasm-unsafe-eval'" : ''; // 비밀 대화 부품(WebAssembly)만 허용한다. 글자를 코드로 실행하는 eval은 계속 막힌다
// 그림이 바뀌면 주소도 바뀌어 카카오톡 같은 곳이 옛 그림을 쓰지 않는다
const OG = `og-talk-v2.jpg?v=${createHash('sha256').update(readFileSync(resolve(import.meta.dirname, 'public/og-talk-v2.jpg'))).digest('hex').slice(0, 8)}`;
const head = { name: 'kkb-head',
  transformIndexHtml: { order: 'pre' as const, handler: (html: string) => html.replace('%WASM%', WASM).replaceAll('og-talk-v2.jpg', OG).replace(/%([NTUCDK])%/g, (_, k: keyof typeof HEAD) => HEAD[k]) },
  generateBundle(this: { emitFile: (f: { type: 'asset'; fileName: string; source: string }) => void }) {
    this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${HEAD.U}</loc></url></urlset>\n` });
    // robots.txt는 도메인 맨 위에서만 읽힌다. kkakkaba.com은 기존 사이트 것이 있으므로 톡 묶음에만 넣는다
    if (talk) for (const [fileName, source] of Object.entries(publicPages())) this.emitFile({ type: 'asset', fileName, source }); // 스토어가 요구하는 공개 글
    if (talk) this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nDisallow: /api/\nDisallow: /talk-api/\nDisallow: /_matrix/\nDisallow: /_synapse/\nSitemap: ${HEAD.U}sitemap.xml\n` });
  } };

// 미니게임의 Phaser는 캔버스 그리기에 필요한 원본 파일만 골라 쓴다(games/mini/engine.ts). 쓰지 않는 부분은 이 값으로 빠진다
const PHASER = { CANVAS_RENDERER: 'true', WEBGL_RENDERER: 'false', WEBGL_DEBUG: 'false', EXPERIMENTAL: 'false', PLUGIN_CAMERA3D: 'false', PLUGIN_FBINSTANT: 'false', FEATURE_SOUND: 'false' };

export default defineConfig({
  plugins: [head],
  define: Object.fromEntries(Object.entries(PHASER).map(([k, v]) => [`typeof ${k}`, v])),
  resolve: { alias: { 'phaser-src': resolve(import.meta.dirname, 'node_modules/phaser/src') } },
  server: { proxy }, preview: { proxy },
  base: './', // WebView에서 상대 경로로 열 수 있게
  build: {
    target: 'es2022', sourcemap: false,
    // 관리자 화면은 따로 묶음 (/reward/admin/). 회원 화면 묶음에는 관리자 코드가 들어가지 않음
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), admin: resolve(import.meta.dirname, 'admin/index.html') } },
  },
});
