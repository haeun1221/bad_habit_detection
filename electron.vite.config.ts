import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { RENDERER_CSP } from './electron/main/csp';

/**
 * 렌더러 CSP를 빌드본에만 넣는다 (DEC-034, task-06). apply: 'build'라서 electron-vite dev(개발 서버)에는 넣지 않는다.
 * 각 창 index.html <head> 맨 앞에 <meta http-equiv="Content-Security-Policy">를 붙인다. 정책은 electron/main/csp.ts.
 */
function rendererCspPlugin(): Plugin {
  return {
    name: 'bhd-renderer-csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: RENDERER_CSP }, injectTo: 'head-prepend' }],
  };
}

// electron-vite 6 (DEC-014). 폴더 구조가 기본값(src/main 등)과 달라서 진입점을 직접 지정한다.
// 출력: out/main, out/preload, out/renderer
const root = process.cwd();

export default defineConfig({
  main: {
    build: {
      lib: { entry: resolve(root, 'electron/main/index.ts') },
    },
  },
  preload: {
    build: {
      lib: { entry: resolve(root, 'electron/preload/index.ts') },
    },
  },
  renderer: {
    root: resolve(root, 'src'),
    // assets/models(모델·WASM)를 /models/...로 내보낸다. 빌드하면 out/renderer/models (DEC-003, CDN 금지)
    publicDir: resolve(root, 'assets'),
    plugins: [react(), rendererCspPlugin()],
    build: {
      rolldownOptions: {
        input: {
          detector: resolve(root, 'src/windows/detector/index.html'),
          pet: resolve(root, 'src/windows/pet/index.html'),
          dashboard: resolve(root, 'src/windows/dashboard/index.html'),
          // 개발 모드 전용 좌표 녹화 도구 (메인이 개발 모드일 때만 연다)
          recorder: resolve(root, 'src/dev/recorder/index.html'),
        },
      },
    },
  },
});
