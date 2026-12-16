import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// 까까바톡 시험: MATRIX_TARGET(예: http://서버:18008)이 있으면 회원용 API만 넘긴다. 관리자 API(/_synapse)는 넘기지 않는다.
const target = process.env.MATRIX_TARGET;
const proxy = target ? { '/_matrix/client': { target }, '/_matrix/media/v3/upload': { target } } : undefined;

export default defineConfig({
  server: { proxy }, preview: { proxy },
  base: './', // WebView에서 상대 경로로 열 수 있게
  build: {
    target: 'es2022', sourcemap: false,
    // 관리자 화면은 따로 묶음 (/reward/admin/). 회원 화면 묶음에는 관리자 코드가 들어가지 않음
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), admin: resolve(import.meta.dirname, 'admin/index.html') } },
  },
});
