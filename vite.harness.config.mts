import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 브라우저 e2e 하네스(src/dev/harness) 전용 개발 서버. Electron 빌드에는 포함하지 않는다.
// 포트는 playwright.config.ts의 webServer 명령에서 지정한다.
export default defineConfig({
  root: resolve(process.cwd(), 'src'),
  // 모델·WASM을 /models/...로 내보낸다 (실제 모델 smoke e2e, DEC-003)
  publicDir: resolve(process.cwd(), 'assets'),
  plugins: [react()],
});
