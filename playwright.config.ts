import { defineConfig, devices } from '@playwright/test';

// WORKFLOW 5: workers 고정. 결과는 test-results/e2e-results.json (reviewer가 읽는다).
const HARNESS_PORT = 5199;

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
  ],
  webServer: {
    command: `npx vite --config vite.harness.config.mts --port ${HARNESS_PORT} --strictPort`,
    url: `http://localhost:${HARNESS_PORT}/dev/harness/index.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
