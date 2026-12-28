// ESLint flat config. 순수 영역 import 금지 규칙 포함 (SPEC 1장, WORKFLOW 11).
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

const PURE_FILES = ['src/features/**/*.{ts,tsx}', 'src/detectors/**/*.{ts,tsx}', 'src/report/**/*.{ts,tsx}', 'src/session/**/*.pure.ts', 'src/shared/petWander.ts', 'src/shared/petGeometry.ts', 'src/shared/trayMenu.ts'];

const PURE_MESSAGE = '순수 영역(src/features, src/detectors, src/report, src/session/*.pure.ts)은 Electron·DOM·MediaPipe를 쓰지 않는다.';

const DOM_GLOBALS = [
  'window',
  'document',
  'navigator',
  'location',
  'localStorage',
  'sessionStorage',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'HTMLElement',
  'HTMLVideoElement',
  'HTMLCanvasElement',
  'MediaStream',
  'Image',
  'alert',
  'confirm',
  'prompt',
].map((name) => ({ name, message: PURE_MESSAGE }));

export default tseslint.config(
  {
    ignores: ['node_modules/', 'assets/', 'out/', 'dist/', 'dist-electron/', 'release/', 'test-results/', 'playwright-report/', 'coverage/'],
  },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs['recommended-latest'].rules },
  },
  {
    // 브라우저 confirm/alert 금지 (SPEC 8.3)
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'alert', message: '앱 안 인라인 UI를 쓴다(SPEC 8.3).' },
        { name: 'confirm', message: '앱 안 인라인 확인을 쓴다(SPEC 8.3).' },
        { name: 'prompt', message: '앱 안 인라인 UI를 쓴다(SPEC 8.3).' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'alert', message: '앱 안 인라인 UI를 쓴다(SPEC 8.3).' },
        { object: 'window', property: 'confirm', message: '앱 안 인라인 확인을 쓴다(SPEC 8.3).' },
        { object: 'window', property: 'prompt', message: '앱 안 인라인 UI를 쓴다(SPEC 8.3).' },
      ],
    },
  },
  {
    files: PURE_FILES,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'electron', message: PURE_MESSAGE },
            { name: 'react', message: PURE_MESSAGE },
            { name: 'react-dom', message: PURE_MESSAGE },
          ],
          patterns: [
            { group: ['electron/*', '@mediapipe/*', 'react-dom/*'], message: PURE_MESSAGE },
            { group: ['**/camera/**', '**/windows/**', '**/shared/api', '**/dev/**', '**/electron/main/**', '**/electron/preload/**'], message: PURE_MESSAGE },
          ],
        },
      ],
      'no-restricted-globals': ['error', ...DOM_GLOBALS],
    },
  },
);
