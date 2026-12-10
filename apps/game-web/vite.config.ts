import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // WebView에서 상대 경로로 열 수 있게
  build: { target: 'es2022', sourcemap: false },
});
