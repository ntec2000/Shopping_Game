import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './', // WebView에서 상대 경로로 열 수 있게
  build: {
    target: 'es2022', sourcemap: false,
    // 관리자 화면은 따로 묶음 (/reward/admin/). 회원 화면 묶음에는 관리자 코드가 들어가지 않음
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), admin: resolve(import.meta.dirname, 'admin/index.html') } },
  },
});
