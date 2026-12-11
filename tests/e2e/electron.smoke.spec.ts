// e2e Electron smoke: 펫 창 표시 → 펫 클릭 → 대시보드 창 열림 → 다시 클릭하면 같은 창을 앞으로 (task-01).
// 실행 전에 electron-vite build가 필요하다 (npm run test:e2e가 먼저 빌드한다).
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { thresholds } from '../../src/config/thresholds';
import { appTitle } from '../../src/content/advice';
import { PET_EDGE_MARGIN_DIP } from '../../electron/main/windowOptions';

let app: ElectronApplication;

function findPage(name: 'detector' | 'pet' | 'dashboard'): Page | undefined {
  return app.windows().find((p) => p.url().includes(`/windows/${name}/`));
}

async function waitPage(name: 'detector' | 'pet' | 'dashboard'): Promise<Page> {
  await expect.poll(() => findPage(name)?.url() ?? null).not.toBeNull();
  return findPage(name)!;
}

/** 메인 프로세스에서 URL로 창 정보를 읽는다 */
function windowInfo(name: string) {
  return app.evaluate(({ BrowserWindow, screen }, n) => {
    const wins = BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes(`/windows/${n}/`));
    const w = wins[0];
    if (!w) return null;
    return {
      count: wins.length,
      id: w.id,
      visible: w.isVisible(),
      minimized: w.isMinimized(),
      focused: w.isFocused(),
      alwaysOnTop: w.isAlwaysOnTop(),
      resizable: w.isResizable(),
      bounds: w.getBounds(),
      content: w.getContentBounds(),
      backgroundThrottling: w.webContents.getBackgroundThrottling(),
      workArea: screen.getPrimaryDisplay().workArea,
    };
  }, name);
}

test.beforeAll(async () => {
  app = await electron.launch({ args: ['.'] });
});

test.afterAll(async () => {
  await app?.close();
});

test('펫 창 표시 → 펫 클릭 → 대시보드 열림, 다시 클릭하면 같은 창을 앞으로', async () => {
  // 감지 창: 숨김, backgroundThrottling false, idle
  const detector = await waitPage('detector');
  await expect(detector.locator('body')).toHaveAttribute('data-session-state', 'idle');
  const det = await windowInfo('detector');
  expect(det?.visible).toBe(false);
  expect(det?.backgroundThrottling).toBe(false);

  // 펫 창: 160x320 DIP, 항상 위, 크기 고정, 주 디스플레이 workArea 오른쪽 아래
  const pet = await waitPage('pet');
  await expect(pet.getByTestId('pet')).toBeVisible();
  await expect.poll(async () => (await windowInfo('pet'))?.visible).toBe(true);
  const p = (await windowInfo('pet'))!;
  const size = thresholds.pet.windowDip;
  expect(p.alwaysOnTop).toBe(true);
  expect(p.resizable).toBe(false);
  expect({ x: p.bounds.x, y: p.bounds.y }).toEqual({
    x: p.workArea.x + p.workArea.width - size.width - PET_EDGE_MARGIN_DIP,
    y: p.workArea.y + p.workArea.height - size.height - PET_EDGE_MARGIN_DIP,
  });
  // 보이는 내용 영역이 160x320 DIP (배율에 따라 바깥 사각형은 반올림으로 1 DIP 클 수 있다)
  expect({ width: p.content.width, height: p.content.height }).toEqual({ width: size.width, height: size.height });

  // 렌더러에 Node가 없고 preload API만 있다 (nodeIntegration: false, contextBridge)
  const renderer = await pet.evaluate(() => ({
    require: typeof (globalThis as { require?: unknown }).require,
    process: typeof (globalThis as { process?: unknown }).process,
    apiKind: window.api?.kind,
    isDev: window.api?.isDev,
  }));
  expect(renderer).toEqual({ require: 'undefined', process: 'undefined', apiKind: 'electron', isDev: true });

  // 대시보드는 처음에 없다 → 펫 클릭으로 열린다
  expect(findPage('dashboard')).toBeUndefined();
  await pet.getByTestId('pet').click();
  const dashboard = await waitPage('dashboard');
  await expect(dashboard.getByRole('heading', { level: 1 })).toHaveText(appTitle);
  await expect.poll(async () => (await windowInfo('dashboard'))?.visible).toBe(true);
  const first = (await windowInfo('dashboard'))!;

  // 이미 열려 있으면 새 창을 만들지 않고 같은 창을 복원·표시·포커스한다
  await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id)?.minimize(), first.id);
  await expect.poll(async () => (await windowInfo('dashboard'))?.minimized).toBe(true);
  await pet.getByTestId('pet').click();
  await expect.poll(async () => (await windowInfo('dashboard'))?.minimized).toBe(false);
  const again = (await windowInfo('dashboard'))!;
  expect(again.count).toBe(1);
  expect(again.id).toBe(first.id);
  expect(again.visible).toBe(true);
  // OS 포커스는 Windows 전경 잠금 정책에 따라 달라질 수 있어 기록만 한다
  test.info().annotations.push({ type: 'dashboard-focused-after-second-click', description: String(again.focused) });
});

test('외부 네트워크 요청은 메인 프로세스가 cancel한다 (DEC-035)', async () => {
  const pet = await waitPage('pet');
  const failures: string[] = [];
  pet.on('requestfailed', (r) => failures.push(`${r.url()} ${r.failure()?.errorText ?? ''}`));
  const result = await pet.evaluate(() =>
    fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' }).then(
      () => 'loaded',
      () => 'failed',
    ),
  );
  expect(result).toBe('failed');
  await expect.poll(() => failures).toContainEqual(expect.stringMatching(/^https:\/\/odml\.pa\.googleapis\.com\/v1\/log net::ERR_BLOCKED_BY_CLIENT/));
});
