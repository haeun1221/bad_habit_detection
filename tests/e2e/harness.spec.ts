// e2e Mock 자리: 브라우저 하네스가 뜨고 세션 상태 idle을 표시한다 (task-01).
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
