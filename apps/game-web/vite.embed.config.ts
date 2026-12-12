import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// 다른 페이지 삽입용 한 줄 뉴스: dist/news-ticker.js 한 파일 (IIFE, 의존성 없음). 본 앱 빌드 뒤에 실행 (emptyOutDir: false)
export default defineConfig({
  build: {
    target: 'es2020', emptyOutDir: false, copyPublicDir: false,
    lib: { entry: resolve(import.meta.dirname, 'src/news/embed.ts'), name: 'KkbNewsTickerBundle', formats: ['iife'], fileName: () => 'news-ticker.js' },
  },
});
