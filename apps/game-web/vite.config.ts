import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// 까까바톡 시험: MATRIX_TARGET(예: http://서버:18008)이 있으면 회원용 API만 넘긴다. 관리자 API(/_synapse)는 넘기지 않는다.
const target = process.env.MATRIX_TARGET;
const proxy = target ? { '/_matrix/client': { target }, '/_matrix/media/v3/upload': { target } } : undefined;

/** 검색에 보이는 이름·설명·주소. 톡 앱과 쇼핑게임은 다른 사이트라 따로 적는다 */
const talk = process.env.VITE_TALK === '1';
const HEAD = talk ? {
  N: '까까바톡 게임쇼핑', T: '까까바톡 게임쇼핑 | 톡하다 한 판, 모아서 할인!', U: 'https://kkakkabatalk.com/', C: 'CommunicationApplication',
  D: '친구와 톡하고, 무료 게임으로 모은 포인트를 동네 가게 할인권으로! 단톡방, 공동구매, 1:1 견적까지 앱 하나로 해결해요. 설치 없이 링크로 바로 열려요. 지금은 초대받은 분들과 시험 운영 중이에요.',
  K: '까까바톡, 까까바톡 게임쇼핑, 메신저, 단톡방, 무료 게임, 포인트 적립, 동네 가게 할인권, 공동구매, 1:1 견적, 실시간 경매, 동네 장터',
} : {
  N: '까까바톡 게임쇼핑', T: '까까바톡 게임쇼핑 · 게임하고 동네 할인권 받기', U: 'https://kkakkaba.com/reward/', C: 'GameApplication',
  D: '출석, 상식 퀴즈, 실시간 경매, 무료 게임으로 포인트를 모아 까까바 동네 매장 할인권으로 바꿔요. 하루 50,000P까지 무료로 즐겨요.',
  K: '까까바, 까까바톡 게임쇼핑, 포인트 적립, 앱테크, 할인권, 동네 매장, 실시간 경매, 상식 퀴즈, 출석체크, 룰렛, 오늘의 운세, 무료 게임',
};
const WASM = talk ? " 'wasm-unsafe-eval'" : ''; // 비밀 대화 부품(WebAssembly)만 허용한다. 글자를 코드로 실행하는 eval은 계속 막힌다
// 그림이 바뀌면 주소도 바뀌어 카카오톡 같은 곳이 옛 그림을 쓰지 않는다
const OG = `og-talk.jpg?v=${createHash('sha256').update(readFileSync(resolve(import.meta.dirname, 'public/og-talk.jpg'))).digest('hex').slice(0, 8)}`;
const head = { name: 'kkb-head',
  transformIndexHtml: { order: 'pre' as const, handler: (html: string) => html.replace('%WASM%', WASM).replaceAll('og-talk.jpg', OG).replace(/%([NTUCDK])%/g, (_, k: keyof typeof HEAD) => HEAD[k]) },
  generateBundle(this: { emitFile: (f: { type: 'asset'; fileName: string; source: string }) => void }) {
    this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${HEAD.U}</loc></url></urlset>\n` });
    // robots.txt는 도메인 맨 위에서만 읽힌다. kkakkaba.com은 기존 사이트 것이 있으므로 톡 묶음에만 넣는다
    if (talk) this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nDisallow: /api/\nDisallow: /talk-api/\nDisallow: /_matrix/\nDisallow: /_synapse/\nSitemap: ${HEAD.U}sitemap.xml\n` });
  } };

export default defineConfig({
  plugins: [head],
  server: { proxy }, preview: { proxy },
  base: './', // WebView에서 상대 경로로 열 수 있게
  build: {
    target: 'es2022', sourcemap: false,
    // 관리자 화면은 따로 묶음 (/reward/admin/). 회원 화면 묶음에는 관리자 코드가 들어가지 않음
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), admin: resolve(import.meta.dirname, 'admin/index.html') } },
  },
});
