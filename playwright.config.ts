import { defineConfig, devices } from '@playwright/test';

// WORKFLOW 5: workers 고정. 결과는 test-results/e2e-results.json (reviewer가 읽는다).
const HARNESS_PORT = 5199;

// 설치본 smoke(task-10, SPEC 13.3)는 --project=packaged로 직접 고를 때만 넣는다. 일반 npm run test:e2e에는 포함하지 않는다.
// 워커 프로세스는 argv가 달라서 환경변수로 넘긴다(워커도 같은 프로젝트 목록을 봐야 한다).
const wantsPackaged =
  process.env['BHD_PACKAGED_E2E'] === '1' || process.argv.some((a) => a === 'packaged' || a === '--project=packaged');
if (wantsPackaged) process.env['BHD_PACKAGED_E2E'] = '1';

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  reporter: [['list'], ['json', { outputFile: 'test-results/e2e-results.json' }]],
  outputDir: 'test-results/artifacts',
  use: { trace: 'retain-on-failure' },
  projects: [
    {
      name: 'harness',
      testMatch: /harness\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${HARNESS_PORT}` },
    },
    {
      name: 'electron',
      testMatch: /electron\.smoke\.spec\.ts$/,
    },
    {
      // 실제 MediaPipe 모델 smoke 1개 (WORKFLOW 7, SPEC 11장): Chromium 가짜 카메라(얼굴 없는 기본 패턴)
      name: 'model',
      testMatch: /model\.smoke\.spec\.ts$/,
      timeout: 180_000,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: `http://localhost:${HARNESS_PORT}`,
        launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
      },
    },
    // 설치본(release/win-unpacked) smoke: 먼저 npm run dist
    ...(wantsPackaged ? [{ name: 'packaged', testMatch: /packaged\.spec\.ts$/, timeout: 120_000 }] : []),
  ],
  webServer: {
    command: `npx vite --config vite.harness.config.mts --port ${HARNESS_PORT} --strictPort`,
    url: `http://localhost:${HARNESS_PORT}/dev/harness/index.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
