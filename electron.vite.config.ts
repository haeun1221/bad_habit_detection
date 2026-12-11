import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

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
    plugins: [react()],
    build: {
      rolldownOptions: {
        input: {
          detector: resolve(root, 'src/windows/detector/index.html'),
          pet: resolve(root, 'src/windows/pet/index.html'),
          dashboard: resolve(root, 'src/windows/dashboard/index.html'),
        },
      },
    },
  },
});
