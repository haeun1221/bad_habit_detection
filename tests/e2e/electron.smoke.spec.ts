// e2e Electron smoke: 펫 창 표시 → 펫 클릭 → 대시보드 창 열림 → 다시 클릭하면 같은 창을 앞으로 (task-01).
// task-05: userData를 임시 폴더로 격리(BHD_USER_DATA_DIR), 가짜 카메라. 1차 실행(첫 실행 대시보드 자동 열림, 선택 모드 → 시작 →
// 체크 변경 → 정지 → 구간 2개·endedAt·카메라 꺼짐 → 다시 시작한 채 종료 → endedAt) → 2차 실행(대시보드 자동으로 안 열림, 설정 유지, 펫 클릭).
// task-06: 빌드본 CSP(DEC-034) 메타 태그가 있고, CSP 아래에서 실제 모델이 로드된다(위반 콘솔 0). 펫 드래그 → workArea 제한 → 위치 저장 → 재실행 시 같은 위치.
// task-06 검수 반영: 개발 실행(빌드본을 electron .으로 띄움 = 미패키지)에서 개발 모드 스위치는 기본 꺼짐 → 켜면 펫 DEV 표시·녹화 도구 버튼,
//   끄면 열려 있던 녹화 도구 창이 닫힌다(DEC-051). 드래그로 펫을 맨 위로 끌면 말풍선 방향이 below(DEC-050).
// lesson 004: 방향이 바뀔 때 숨김(opacity 0) → 이동 → pet:layout → 펫이 새 data-placement를 그린 뒤 pet:layoutApplied → 다시 보임(opacity 1).
//   순서는 메인의 순서 로그(globalThis.__bhdPetLayoutLog, 개발 실행)로 확인한다. below로 저장 후 재실행하면 첫 렌더부터 below.
// lesson 007(DEC-055): 감지 중 녹화 도구 카메라 시작 → 감지 idle·기록 닫힘·시작 버튼 막힘 → 녹화 창이 알림 없이 닫혀도 버튼만 풀림.
// 실행 전에 electron-vite build가 필요하다 (npm run test:e2e가 먼저 빌드한다).
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { thresholds } from '../../src/config/thresholds';
import { appTitle, sessionStateText, trayText } from '../../src/content/advice';
import { RENDERER_CSP } from '../../electron/main/csp';
import { PET_EDGE_MARGIN_DIP } from '../../electron/main/windowOptions';
import { SESSIONS_DIR, SETTINGS_FILE } from '../../electron/main/store';
import type { PetLayoutLogEntry } from '../../electron/main/windows';
import type { PetPlacement, Session, Settings } from '../../src/shared/types';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let app: ElectronApplication;

type PageName = 'detector' | 'pet' | 'dashboard';

function findPage(name: PageName): Page | undefined {
  return app.windows().find((p) => p.url().includes(`/windows/${name}/`));
}

/** 녹화 도구 창 수 (src/dev/recorder) */
function recorderCount(): Promise<number> {
  return app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('/dev/recorder/')).length);
}

async function waitPage(name: PageName): Promise<Page> {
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

// 사용자의 실제 userData를 건드리지 않는다: 실행마다 새 임시 폴더 (BHD_USER_DATA_DIR, 설치본에서는 무시됨).
// 파일 수집 단계에서 폴더가 생기지 않게 beforeAll(워커)에서 만든다.
let userDataDir = '';
// 실제 카메라 금지: Chromium 가짜 카메라 + 권한 창 자동 허용
const FAKE_CAMERA_ARGS = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
// 첫 실행은 실제 모델 로딩을 두 번 기다린다
const FIRST_RUN_TIMEOUT_MS = 180_000;
const MODEL_LOAD_TIMEOUT_MS = 60_000;

function launch(): Promise<ElectronApplication> {
  // 임시 폴더 없이 띄우면 실제 userData에 쓰게 된다
  if (!userDataDir) throw new Error('userDataDir not prepared');
  return electron.launch({ args: ['.', ...FAKE_CAMERA_ARGS], env: { ...process.env, BHD_USER_DATA_DIR: userDataDir } });
}

function readSettings(): Settings | null {
  const file = join(userDataDir, SETTINGS_FILE);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Settings) : null;
}

/** 임시 userData의 모든 세션 (날짜 파일 순) */
function readSessions(): Session[] {
  const dir = join(userDataDir, SESSIONS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith('.json'))
    .sort()
    .flatMap((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')) as Session[]);
}

/** 메인의 펫 배치 handshake 순서 로그 (lesson 004, 개발 실행에서만 남고 드래그 start마다 새로 시작) */
function petLayoutLog(): Promise<PetLayoutLogEntry[]> {
  return app.evaluate(() => (globalThis as { __bhdPetLayoutLog?: PetLayoutLogEntry[] }).__bhdPetLayoutLog ?? []);
}

/** 펫 창 opacity */
function petOpacity(): Promise<number | null> {
  return app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('/windows/pet/'));
    return w ? w.getOpacity() : null;
  });
}

/**
 * 마지막으로 placement로 바뀐 handshake가 끝날 때까지 기다리고 순서를 확인한다 (lesson 004).
 * 숨김(opacity 0) → [이동] → pet:layout 보냄 → 펫이 그린 data-placement가 새 값 → 다시 보임(applied, opacity 1).
 * 숨김과 펫의 답 사이에는 어떤 show도 없다.
 */
async function expectHiddenSwap(placement: PetPlacement, opts: { moved: boolean }): Promise<void> {
  const lastHide = (log: PetLayoutLogEntry[]) => log.filter((e) => e.type === 'hide' && e.placement === placement).at(-1);
  await expect
    .poll(async () => {
      const log = await petLayoutLog();
      const hide = lastHide(log);
      return hide ? log.some((e) => e.type === 'show' && e.seq === hide.seq) : false;
    })
    .toBe(true);
  const log = await petLayoutLog();
  const hide = lastHide(log)!;
  const iHide = log.indexOf(hide);
  const at = (type: PetLayoutLogEntry['type']) => log.findIndex((e, i) => i > iHide && e.type === type && e.seq === hide.seq);
  const iBounds = at('bounds');
  const iSend = at('send');
  const iApplied = at('applied');
  const iShow = at('show');
  expect(hide.opacity).toBe(0);
  if (opts.moved) expect(iBounds).toBeGreaterThan(iHide);
  expect(iSend).toBeGreaterThan(opts.moved ? iBounds : iHide);
  expect(iApplied).toBeGreaterThan(iSend);
  expect(log[iApplied]!.placement).toBe(placement);
  expect(iShow).toBeGreaterThan(iApplied);
  expect(log[iShow]).toMatchObject({ by: 'applied', opacity: 1 });
  // 숨긴 뒤 펫이 새 배치를 그렸다고 답하기 전에는 다시 보이지 않았다
  expect(log.slice(iHide + 1, iApplied).filter((e) => e.type === 'show')).toEqual([]);
  expect(await petOpacity()).toBe(1);
}

/** 창 개수 (URL이 아직 없는 창도 센다) */
function windowCount(): Promise<number> {
  return app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  userDataDir = mkdtempSync(join(tmpdir(), 'bhd-e2e-'));
});

test.afterAll(async () => {
  await app?.close();
  if (userDataDir) rmSync(userDataDir, { recursive: true, force: true });
});

test('1차 실행 (task-05): 첫 실행 대시보드 자동 열림 → 선택 모드 → 시작 → 체크 변경 → 정지 → 구간 2개·endedAt·카메라 꺼짐 → 시작한 채 종료', async () => {
  test.setTimeout(FIRST_RUN_TIMEOUT_MS);
  expect(readSettings()).toBeNull();
  app = await launch();

  // 첫 실행: 대시보드가 저절로 열리고 firstRunDone이 저장된다. 감지는 자동으로 시작하지 않는다(DEC-024)
  const dashboard = await waitPage('dashboard');
  await expect(dashboard.getByRole('heading', { level: 1 })).toHaveText(appTitle);
  await expect.poll(() => readSettings()?.firstRunDone).toBe(true);
  // 마리모 톤 (task-08 검수 반영): 테마 선택 없음. 창 내용은 1400:960 디자인을 배율로 맞춘다
  await expect(dashboard.getByTestId('theme-control')).toHaveCount(0);
  await expect.poll(async () => Number(await dashboard.getByTestId('dashboard-root').getAttribute('data-scale'))).toBeGreaterThan(0);
  const viewport = await dashboard.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
  expect(viewport.w / viewport.h).toBeCloseTo(1400 / 960, 1);
  const detector = await waitPage('detector');
  await expect(detector.locator('body')).toHaveAttribute('data-session-state', 'idle');
  await expect(detector.locator('body')).toHaveAttribute('data-camera', 'off');
  const status = dashboard.getByTestId('status-bar');
  await expect(status).toHaveAttribute('data-session-state', 'idle');

  // 선택 감지 모드 (처음엔 3개 모두 골라진 상태)
  await dashboard.getByTestId('mode-selected').check();
  await expect(dashboard.getByTestId('detection-mode')).toHaveAttribute('data-mode', 'selected');
  await expect.poll(() => readSettings()?.detectionMode).toBe('selected');

  // 빌드본에는 CSP 메타 태그가 있다 (DEC-034). 모델 로딩 중 CSP 위반 콘솔 메시지가 없어야 한다
  for (const page of [detector, dashboard]) {
    const csp = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? null);
    expect(csp).toBe(RENDERER_CSP);
  }
  const cspViolations: string[] = [];
  for (const page of [detector, dashboard]) {
    page.on('console', (m) => {
      if (/Content Security Policy/i.test(m.text())) cspViolations.push(m.text());
    });
  }

  // 시작 → 가짜 카메라 + 실제 모델로 running, 카메라 켜짐
  await dashboard.getByTestId('session-start').click();
  await expect(status).toHaveAttribute('data-session-state', 'running', { timeout: MODEL_LOAD_TIMEOUT_MS });
  expect(cspViolations).toEqual([]);
  // 대시보드 리포트·오늘 현황이 CSP 아래에서 그려진다 (Recharts 인라인 스타일)
  await dashboard.getByTestId('open-report').click();
  await expect(dashboard.getByTestId('chart-hourly').locator('svg').first()).toBeVisible();
  await dashboard.getByTestId('back-home').click();
  await expect(dashboard.getByTestId('today-chinRest')).toHaveAttribute('data-count', '0');
  await expect(detector.locator('body')).toHaveAttribute('data-camera', 'on');
  await expect.poll(() => readSessions().length).toBe(1);

  // 세션 중 선택 변경 → 같은 세션에 구간 2개
  await dashboard.getByTestId('habit-check-chinRest').uncheck();
  await expect.poll(() => readSettings()?.selectedHabits).toEqual(['nailBiting', 'lipBiting']);
  await expect.poll(() => readSessions()[0]?.segments.length).toBe(2);
  await expect(detector.locator('body')).toHaveAttribute('data-habits', 'nailBiting,lipBiting');

  // 정지 → endedAt 저장, 카메라 꺼짐
  await dashboard.getByTestId('session-stop').click();
  await expect(status).toHaveAttribute('data-session-state', 'idle');
  await expect(detector.locator('body')).toHaveAttribute('data-camera', 'off');
  await expect.poll(() => readSessions()[0]?.endedAt ?? null).not.toBeNull();
  const first = readSessions()[0]!;
  expect(first.segments).toHaveLength(2);
  expect(first.segments.map((s) => s.habits)).toEqual([
    ['chinRest', 'nailBiting', 'lipBiting'],
    ['nailBiting', 'lipBiting'],
  ]);
  expect(first.segments.every((s) => s.endedAt !== null)).toBe(true);

  // 다시 시작한 채 앱 종료 → before-quit에서 endedAt 저장
  await dashboard.getByTestId('session-start').click();
  await expect(status).toHaveAttribute('data-session-state', 'running', { timeout: MODEL_LOAD_TIMEOUT_MS });
  await expect.poll(() => readSessions().length).toBe(2);
  expect(readSessions()[1]!.endedAt).toBeNull();
  await app.close();
  const sessions = readSessions();
  expect(sessions).toHaveLength(2);
  expect(sessions.every((s) => s.endedAt !== null)).toBe(true);
});

test('2차 실행 (task-05): 대시보드 자동으로 안 열림, 감지 모드·선택 유지', async () => {
  app = await launch();
  const pet = await waitPage('pet');
  await expect(pet.getByTestId('pet')).toBeVisible();
  await waitPage('detector');
  // 창은 감지·펫 두 개뿐 (대시보드는 whenReady 안에서 펫보다 먼저 정해지므로 지금 없으면 열리지 않는다)
  expect(await windowCount()).toBe(2);
  expect(findPage('dashboard')).toBeUndefined();
  expect(readSettings()).toMatchObject({ detectionMode: 'selected', selectedHabits: ['nailBiting', 'lipBiting'], firstRunDone: true });
});

test('시스템 트레이 (task-12, FR-25): 트레이 존재, 툴팁 정지, 메뉴 첫 항목 감지 시작, 아이콘 비어 있지 않음', async () => {
  type TrayState = { exists: boolean; tooltip: string; items: { type: string; id?: string; label?: string }[]; iconEmpty: boolean };
  const read = () => app.evaluate(() => (globalThis as { __bhdTrayState?: TrayState }).__bhdTrayState ?? null);
  await expect.poll(async () => (await read())?.exists).toBe(true);
  const state = await read();
  expect(state?.tooltip).toContain(sessionStateText.idle);
  expect(state?.items[0]).toMatchObject({ id: 'toggleSession', label: trayText.start });
  expect(state?.iconEmpty).toBe(false);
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
    devBuild: window.api?.devBuild,
  }));
  expect(renderer).toEqual({ require: 'undefined', process: 'undefined', apiKind: 'electron', devBuild: true });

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

  // 펫 배경 효과 (task-09): 메인이 보낸 효과가 펫 루트에 있다
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-pet-effect', /^(light|dark)$/);

  // 펫 설정 (task-11, SPEC 8.2.2): 기본값 배율 1·가만히, 버튼으로 패널이 열리고 움직임을 바꾸면 펫에 반영, Esc로 닫힘
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-pet-scale', '1.0');
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-pet-motion', 'still');
  const petSettingsButton = dashboard.getByTestId('pet-settings-button');
  await expect(petSettingsButton).toHaveAttribute('aria-expanded', 'false');
  await petSettingsButton.click();
  const petSettingsPanel = dashboard.getByTestId('pet-settings-panel');
  await expect(petSettingsPanel).toBeVisible();
  await expect(petSettingsButton).toHaveAttribute('aria-expanded', 'true');
  await dashboard.getByTestId('pet-motion-option-wander').click();
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-pet-motion', 'wander');
  // DEC-070: 돌아다니기면 서 있는 자세 또는 걷기
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-pet-pose', /^(stand|walk)$/);
  // 다음 단언(펫 위치·드래그)이 걷기에 흔들리지 않게 가만히로 되돌린다
  await dashboard.getByTestId('pet-motion-option-still').click();
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-pet-motion', 'still');
  await dashboard.keyboard.press('Escape');
  await expect(petSettingsPanel).toHaveCount(0);

  // 개발 모드 스위치 (DEC-051): 개발 실행이라 보이고 기본 꺼짐. 펫 DEV 표시·녹화 도구 버튼 없음
  const sw = dashboard.getByTestId('dev-mode-switch');
  await expect(sw).toHaveAttribute('data-dev-mode', 'off');
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-dev', 'false');
  await expect(pet.getByTestId('dev-badge')).toHaveCount(0);
  await expect(dashboard.getByTestId('open-recorder')).toHaveCount(0);
  await expect(detector.locator('body')).toHaveAttribute('data-dev-mode', 'off');
  // 켬 → 모든 창에 알림: 펫 DEV 표시, 감지 창 개발 모드, 녹화 도구 버튼
  await sw.click();
  await expect(sw).toHaveAttribute('data-dev-mode', 'on');
  await expect(pet.getByTestId('dev-badge')).toBeVisible();
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-dev', 'true');
  await expect(detector.locator('body')).toHaveAttribute('data-dev-mode', 'on');
  // 녹화 도구 버튼: [리포트 보기]와 같은 모양·높이, 같은 가로선, 왼쪽 열 왼쪽 끝 (2026-12-14 검수)
  const rec = await dashboard.getByTestId('open-recorder').boundingBox();
  const rep = await dashboard.getByTestId('open-report').boundingBox();
  const status = await dashboard.getByTestId('status-bar').boundingBox();
  expect(rec && rep && status).toBeTruthy();
  expect(Math.abs(rec!.y + rec!.height / 2 - (rep!.y + rep!.height / 2))).toBeLessThanOrEqual(1);
  expect(Math.abs(rec!.height - rep!.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(rec!.x - status!.x)).toBeLessThanOrEqual(1);
  await dashboard.getByTestId('open-recorder').click();
  await expect.poll(recorderCount).toBe(1);
  // 끔 → 녹화 도구 창이 닫히고 일반 실행과 같아진다
  await sw.click();
  await expect(sw).toHaveAttribute('data-dev-mode', 'off');
  await expect.poll(recorderCount).toBe(0);
  await expect(pet.getByTestId('dev-badge')).toHaveCount(0);
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-dev', 'false');
  await expect(detector.locator('body')).toHaveAttribute('data-dev-mode', 'off');
  await expect(dashboard.getByTestId('open-recorder')).toHaveCount(0);
});

test('외부 네트워크 요청은 메인 프로세스가 cancel한다 (DEC-035)', async () => {
  const pet = await waitPage('pet');
  // task-06: 빌드본 렌더러는 CSP(connect-src 'self', DEC-034)가 먼저 막는다 → 렌더러 fetch는 실패하고 CSP 위반 콘솔이 남는다
  const cspBlocked: string[] = [];
  pet.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text()) && m.text().includes('odml.pa.googleapis.com')) cspBlocked.push(m.text());
  });
  const result = await pet.evaluate(() =>
    fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' }).then(
      () => 'loaded',
      () => 'failed',
    ),
  );
  expect(result).toBe('failed');
  await expect.poll(() => cspBlocked.length).toBeGreaterThan(0);
  // CSP가 없는 경로(세션 네트워크 스택)에서도 메인 프로세스 netGuard가 취소한다
  const fromSession = await app.evaluate(({ session }) =>
    session.defaultSession.fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' }).then(
      () => 'loaded',
      (e: unknown) => `failed ${String(e)}`,
    ),
  );
  expect(fromSession).toMatch(/^failed .*ERR_BLOCKED_BY_CLIENT/);
});

test('펫 드래그 (task-06): 창 전체가 workArea 안으로 제한되고, 끝에 위치 저장 → 재실행 시 같은 위치', async () => {
  const pet = await waitPage('pet');
  await expect(pet.getByTestId('pet')).toBeVisible();
  // 기본 위치(오른쪽 아래)는 말풍선이 펫 위 (DEC-050)
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-placement', 'above');
  const before = (await windowInfo('pet'))!;
  const size = thresholds.pet.windowDip;
  // 펫 가운데에서 잡아 위·왼쪽으로 아주 멀리 끈다 → 포인터에 가장 가까운 디스플레이 workArea의 왼쪽 위에 붙는다.
  // 펫이 화면 맨 위라 말풍선 자리가 모자라므로 below: 펫이 창 맨 위이고 창 위치 = 펫 위치 (DEC-050)
  const start = { x: before.bounds.x + size.width / 2, y: before.bounds.y + size.height - 60 };
  const far = { x: start.x - 100_000, y: start.y - 100_000 };
  const workArea = await app.evaluate(({ screen }, p) => screen.getDisplayNearestPoint(p).workArea, far);
  await pet.evaluate(
    ([s, f]) => {
      window.api!.pet.drag({ phase: 'start', screenX: s.x, screenY: s.y });
      window.api!.pet.drag({ phase: 'move', screenX: (s.x + f.x) / 2, screenY: (s.y + f.y) / 2 });
      window.api!.pet.drag({ phase: 'end', screenX: f.x, screenY: f.y });
    },
    [start, far] as const,
  );
  await expect.poll(() => readSettings()?.petPosition ?? null).toMatchObject({ x: workArea.x, y: workArea.y });
  const moved = (await windowInfo('pet'))!;
  expect({ x: moved.bounds.x, y: moved.bounds.y }).toEqual({ x: workArea.x, y: workArea.y });
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-placement', 'below');
  expect({ width: moved.content.width, height: moved.content.height }).toEqual({ width: size.width, height: size.height });
  // lesson 004: above → below 경계를 넘을 때 숨긴 채 옮기고, 새 배치를 그린 뒤에 보인다
  await expectHiddenSwap('below', { moved: true });

  // 반대로 경계 밖으로 끌어 내리면(below → above) 같은 순서
  const top = { x: workArea.x + 50, y: workArea.y + 50 };
  const down = thresholds.pet.windowDip.height;
  await pet.evaluate(
    ([p, dy]) => {
      window.api!.pet.drag({ phase: 'start', screenX: p.x, screenY: p.y });
      window.api!.pet.drag({ phase: 'end', screenX: p.x, screenY: p.y + dy });
    },
    [top, down] as const,
  );
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-placement', 'above');
  await expectHiddenSwap('above', { moved: true });

  // 다시 왼쪽 위 끝으로 (below)
  const back = (await windowInfo('pet'))!;
  const backStart = { x: back.bounds.x + size.width / 2, y: back.bounds.y + size.height - 60 };
  await pet.evaluate(
    ([s, f]) => {
      window.api!.pet.drag({ phase: 'start', screenX: s.x, screenY: s.y });
      window.api!.pet.drag({ phase: 'end', screenX: f.x, screenY: f.y });
    },
    [backStart, { x: backStart.x - 100_000, y: backStart.y - 100_000 }] as const,
  );
  await expect(pet.getByTestId('pet-view')).toHaveAttribute('data-placement', 'below');
  await expect.poll(async () => (await windowInfo('pet'))?.bounds ?? null).toMatchObject({ x: workArea.x, y: workArea.y });
  await expectHiddenSwap('below', { moved: true });

  // 조금만 끌면(오른쪽 아래로 40 DIP) 그만큼 움직인다
  const small = { x: workArea.x + 50, y: workArea.y + 50 };
  await pet.evaluate(
    (p) => {
      window.api!.pet.drag({ phase: 'start', screenX: p.x, screenY: p.y });
      window.api!.pet.drag({ phase: 'end', screenX: p.x + 40, screenY: p.y + 40 });
    },
    small,
  );
  const saved = { x: workArea.x + 40, y: workArea.y + 40 };
  await expect.poll(() => readSettings()?.petPosition ?? null).toMatchObject(saved);

  // 재실행: 저장한 위치에 펫 창, 방향도 같은 규칙(below)으로 복원. 개발 모드는 저장하지 않으므로 다시 꺼짐
  await app.close();
  app = await launch();
  const again = await waitPage('pet');
  await expect(again.getByTestId('pet')).toBeVisible();
  await expect.poll(async () => (await windowInfo('pet'))?.bounds ?? null).toMatchObject(saved);
  await expect(again.getByTestId('pet-view')).toHaveAttribute('data-placement', 'below');
  // lesson 004: 첫 렌더부터 below(메인이 PLACEMENT_ARG로 넘긴 복원 방향)이고, 로드 handshake(숨김 → pet:layout → 답 → 보임)를 거친다
  await expect(again.getByTestId('pet-view')).toHaveAttribute('data-initial-placement', 'below');
  await expectHiddenSwap('below', { moved: false });
  await expect(again.getByTestId('pet-view')).toHaveAttribute('data-dev', 'false');
});

test('녹화 도구와 감지 동시 실행 금지 (DEC-055, lesson 007): 감지 중 녹화 도구 카메라 시작 → 감지 idle·시작 막힘, 녹화 창 닫으면 버튼만 풀림', async () => {
  test.setTimeout(FIRST_RUN_TIMEOUT_MS);
  const pet = await waitPage('pet');
  await pet.getByTestId('pet').click();
  const dashboard = await waitPage('dashboard');
  const status = dashboard.getByTestId('status-bar');
  await expect(status).toHaveAttribute('data-recorder-camera', 'off');
  const sw = dashboard.getByTestId('dev-mode-switch');
  await sw.click();
  await expect(sw).toHaveAttribute('data-dev-mode', 'on');

  // 감지 시작 (가짜 카메라 + 실제 모델)
  const sessionsBefore = readSessions().length;
  await dashboard.getByTestId('session-start').click();
  await expect(status).toHaveAttribute('data-session-state', 'running', { timeout: MODEL_LOAD_TIMEOUT_MS });
  await expect.poll(() => readSessions().length).toBe(sessionsBefore + 1);

  // 녹화 도구 열기 → 카메라·모델 시작
  await dashboard.getByTestId('open-recorder').click();
  await expect.poll(recorderCount).toBe(1);
  await expect.poll(() => app.windows().find((p) => p.url().includes('/dev/recorder/'))?.url() ?? null).not.toBeNull();
  const recorder = app.windows().find((p) => p.url().includes('/dev/recorder/'))!;
  await recorder.getByTestId('preview-start').click();

  // 감지는 정지와 같게 멈추고(기록 닫힘, 감지 창 카메라 꺼짐), 시작 버튼은 막히고 이유가 보인다
  await expect(status).toHaveAttribute('data-session-state', 'idle');
  await expect(status).toHaveAttribute('data-recorder-camera', 'in-use');
  await expect(status).toHaveAttribute('data-recorder-stopped', 'true');
  await expect(dashboard.getByTestId('session-start')).toBeDisabled();
  await expect(dashboard.getByTestId('recorder-blocks-start')).toBeVisible();
  await expect(dashboard.getByTestId('recorder-stopped')).toBeVisible();
  await expect(recorder.getByTestId('recorder-stopped-session')).toBeVisible();
  const detector = await waitPage('detector');
  await expect(detector.locator('body')).toHaveAttribute('data-camera', 'off');
  await expect.poll(() => readSessions().at(-1)?.endedAt ?? null).not.toBeNull();
  // 메인도 시작을 거부한다 (session:start → false)
  expect(await dashboard.evaluate(() => window.api!.session.start())).toBe(false);

  // 녹화 창이 알림 없이 닫혀도(창 closed) 사용 끝: 버튼만 다시 풀리고 감지는 자동으로 켜지지 않는다
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('/dev/recorder/'))
      ?.destroy();
  });
  await expect.poll(recorderCount).toBe(0);
  await expect(status).toHaveAttribute('data-recorder-camera', 'off');
  await expect(status).toHaveAttribute('data-recorder-stopped', 'false');
  await expect(dashboard.getByTestId('session-start')).toBeEnabled();
  await expect(dashboard.getByTestId('recorder-blocks-start')).toBeHidden();
  await expect(status).toHaveAttribute('data-session-state', 'idle');
  await sw.click();
  await expect(sw).toHaveAttribute('data-dev-mode', 'off');
});
