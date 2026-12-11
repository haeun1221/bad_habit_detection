// e2e Mock: 브라우저 하네스 (task-01: idle 표시, task-02: Mock 공급자로 감지 시작 → running → 픽스처 재생).
import { expect, test } from '@playwright/test';

test('하네스 페이지가 data-session-state="idle"을 표시한다', async ({ page }) => {
  await page.goto('/dev/harness/index.html?mock=none&fast=1&dev=1');
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-session-state', 'idle');
  await expect(body).toHaveAttribute('data-api', 'memory');
  await expect(body).toHaveAttribute('data-mock', 'none');
  await expect(body).toHaveAttribute('data-fast', 'true');
  await expect(body).toHaveAttribute('data-dev', 'true');
});

test('Mock 공급자: ?mock=synthetic/neutral 재생 → running, 얼굴 있음 → 끝나면 얼굴 없음', async ({ page }) => {
  await page.goto('/dev/harness/index.html?mock=synthetic/neutral&fast=1');
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-provider', 'mock');
  await page.getByTestId('session-start').click();
  await expect(body).toHaveAttribute('data-session-state', 'running');
  await expect(body).toHaveAttribute('data-provider-status', 'ready');
  await expect(body).toHaveAttribute('data-face', 'present');
  // 5초 x 15fps = 75프레임 뒤 얼굴 없음
  await expect(body).toHaveAttribute('data-face', 'none', { timeout: 15_000 });
  expect(Number(await body.getAttribute('data-frame-count'))).toBeGreaterThan(75);
  await page.getByTestId('session-stop').click();
  await expect(body).toHaveAttribute('data-session-state', 'idle');
});

test('Mock 공급자: 없는 픽스처면 error', async ({ page }) => {
  await page.goto('/dev/harness/index.html?mock=none');
  await page.getByTestId('session-start').click();
  await expect(page.locator('body')).toHaveAttribute('data-session-state', 'error');
});
