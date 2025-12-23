
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // GitHub Pages는 서브디렉토리에 배포되는 경우가 많으므로 
  // 에셋 경로를 상대 경로('./')로 설정하여 경로 문제를 방지합니다.
  base: './',
  build: {
    outDir: 'dist',
  }
});
