// 실제 모델 smoke e2e (WORKFLOW 7, SPEC 11장, DEC-032): Chromium 가짜 카메라로 하네스에서
// 실제 MediaPipe(Face + Hand Landmarker)를 로드해 data-session-state="running"까지 간다. 소요 시간을 기록한다.
// 모델·WASM은 로컬(/models/...)에서만 읽는다. 다른 호스트로 가는 요청은 모두 막는다(abort).
// 주의: @mediapipe/tasks-vision 1.3.0은 사용 지표(입력 영상 아님)를 https://odml.pa.googleapis.com/v1/log 로 보내려 한다
// (close 때와 60초마다, 패키지 README Privacy Notice). 이 테스트는 그 시도를 막고 횟수를 기록한다. Electron 앱은 메인 프로세스가 막는다(DEC-035).
// task-06: 가짜 카메라에는 얼굴이 없으므로 얼굴 미인식 안내가 상태 바에 뜬다(SPEC 11장). ?fast=1로 안내 대기 10초 → 1초.
import { expect, test } from '@playwright/test';

const MEDIAPIPE_TELEMETRY = 'https://odml.pa.googleapis.com/';

test('실제 모델: 가짜 카메라 → 모델 로드 → running, 얼굴 없음 프레임 처리', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const external: string[] = [];
  const modelRequests: string[] = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    external.push(url);
    return route.abort();
  });
  page.on('request', (r) => {
    if (r.url().includes('/models/')) modelRequests.push(new URL(r.url()).pathname);
  });
  const failed: string[] = [];
  page.on('requestfailed', (r) => failed.push(`${r.url()} ${r.failure()?.errorText ?? ''}`));
  const consoleErrors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });

  await page.goto('/dev/harness/index.html?dev=1&fast=1');
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-session-state', 'idle');
  await expect(body).toHaveAttribute('data-provider', 'mediapipe');

  const started = Date.now();
  await page.getByTestId('session-start').click();
  await expect(body).toHaveAttribute('data-session-state', 'running', { timeout: 150_000 });
  const toRunningMs = Date.now() - started;

  // 가짜 카메라 프레임을 실제로 처리한다 (얼굴 없는 패턴이라 face=none)
  await expect.poll(async () => Number(await body.getAttribute('data-frame-count')), { timeout: 30_000 }).toBeGreaterThan(10);
  await expect(body).toHaveAttribute('data-face', 'none');
  await expect(body).toHaveAttribute('data-camera-error', '');
  const providerStatus = await body.getAttribute('data-provider-status');
  expect(['ready', 'gpu-failed-cpu']).toContain(providerStatus);
  // fps 창(1초)이 한 번 지나면 fps가 나온다
  await expect.poll(async () => Number(await body.getAttribute('data-fps')), { timeout: 30_000 }).toBeGreaterThan(0);
  const fps = await body.getAttribute('data-fps');
  const loadMs = await body.getAttribute('data-load-ms');
  const handsEveryOther = await body.getAttribute('data-hands-every-other');

  // 얼굴 없음이 faceNotice.afterMs(fast 1초) 넘게 이어지면 대시보드 상태 바에 이유 한 줄
  const notice = page.getByTestId('face-notice');
  await expect(notice).not.toHaveAttribute('data-face-notice', '', { timeout: 30_000 });
  await expect(notice).toBeVisible();
  const faceNotice = await notice.getAttribute('data-face-notice');
  expect(['cameraBlocked', 'tooDark', 'notDetected']).toContain(faceNotice);

  expect(modelRequests).toEqual(
    expect.arrayContaining(['/models/wasm/vision_wasm_internal.js', '/models/wasm/vision_wasm_internal.wasm', '/models/face_landmarker.task', '/models/hand_landmarker.task']),
  );

  await page.getByTestId('session-stop').click();
  await expect(body).toHaveAttribute('data-session-state', 'idle');
  await expect(notice).toHaveAttribute('data-face-notice', '');

  // 외부 요청은 MediaPipe 지표 전송뿐이어야 하고, 모두 막혔다
  expect(external.filter((u) => !u.startsWith(MEDIAPIPE_TELEMETRY))).toEqual([]);

  const info = { toRunningMs, loadMs, providerStatus, fps, handsEveryOther, faceNotice, blockedTelemetry: external.length, consoleErrors: consoleErrors.slice(0, 5), failed };
  test.info().annotations.push({ type: 'model-smoke', description: JSON.stringify(info) });
  console.log('[model-smoke]', JSON.stringify(info));
});
