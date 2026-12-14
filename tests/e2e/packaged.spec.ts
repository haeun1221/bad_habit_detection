// 설치본 smoke (task-10, SPEC 13.3, DEC-068): npm run dist가 만든 release/win-unpacked의 실행 파일을 그대로 띄운다.
// release/win-unpacked가 없으면 skip. 일반 npm run test:e2e에는 넣지 않는다(--project=packaged로만 실행).
// 확인: 펫·대시보드 창 로드, 설치본 기본 실행이라 개발 모드 스위치·녹화 도구 버튼 없음(DEC-051), 감지 창 data-habit-state 존재,
//       빌드본 CSP 메타 태그, 모델·WASM이 app.asar 안에서 로컬로 읽힘(CSP 위반 콘솔 0).
// 주의: 설치본은 BHD_USER_DATA_DIR를 무시하므로 실제 userData(설정 JSON)를 쓴다. 세션은 시작하지 않는다.
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { RENDERER_CSP } from '../../electron/main/csp';
import { appTitle } from '../../src/content/advice';

const UNPACKED_DIR = join(process.cwd(), 'release', 'win-unpacked');

function findExecutable(): string | null {
  if (!existsSync(UNPACKED_DIR)) return null;
  const exe = readdirSync(UNPACKED_DIR).find((f) => f.toLowerCase().endsWith('.exe'));
  return exe ? join(UNPACKED_DIR, exe) : null;
}

const executablePath = findExecutable();

type PageName = 'detector' | 'pet' | 'dashboard';

let app: ElectronApplication;

function findPage(name: PageName): Page | undefined {
  return app.windows().find((p) => p.url().includes(`/windows/${name}/`));
}

async function waitPage(name: PageName): Promise<Page> {
  await expect.poll(() => findPage(name)?.url() ?? null).not.toBeNull();
  return findPage(name)!;
}

test.skip(executablePath === null, 'release/win-unpacked가 없다 (먼저 npm run dist)');

test.afterEach(async () => {
  await app?.close();
});

test('설치본: 창 로드, 개발 기능 꺼짐, 모델·WASM 로컬 로드', async () => {
  app = await electron.launch({ executablePath: executablePath!, args: [] });
  const cspViolations: string[] = [];
  app.on('window', (p) => {
    p.on('console', (m) => {
      if (/Content Security Policy/i.test(m.text())) cspViolations.push(m.text());
    });
  });

  expect(await app.evaluate(({ app: a }) => a.isPackaged)).toBe(true);

  const detector = await waitPage('detector');
  const pet = await waitPage('pet');
  await expect(detector.locator('[data-habit-state]').first()).toBeAttached();
  await expect(detector.locator('body')).toHaveAttribute('data-dev-mode', 'off');

  // 빌드본 CSP 그대로, contextIsolation(렌더러에 require·process 없음), 설치본은 개발 실행 아님
  for (const page of [detector, pet]) {
    const csp = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? null);
    expect(csp).toBe(RENDERER_CSP);
  }
  const renderer = await pet.evaluate(() => ({
    require: typeof (globalThis as { require?: unknown }).require,
    process: typeof (globalThis as { process?: unknown }).process,
    apiKind: window.api?.kind,
    devBuild: window.api?.devBuild,
  }));
  expect(renderer).toEqual({ require: 'undefined', process: 'undefined', apiKind: 'electron', devBuild: false });

  // 모델·WASM은 app.asar 안 out/renderer/models에서 file://로 읽힌다 (CDN 아님)
  const models = await detector.evaluate(async () => {
    const names = ['face_landmarker.task', 'hand_landmarker.task', 'wasm/vision_wasm_internal.wasm', 'wasm/vision_wasm_internal.js'];
    return Promise.all(
      names.map(async (n) => {
        const url = new URL(`../../models/${n}`, location.href);
        const res = await fetch(url);
        return { n, protocol: url.protocol, asar: url.pathname.includes('app.asar'), ok: res.ok, size: (await res.arrayBuffer()).byteLength };
      }),
    );
  });
  for (const m of models) {
    expect(m, m.n).toMatchObject({ protocol: 'file:', asar: true, ok: true });
    expect(m.size, m.n).toBeGreaterThan(0);
  }

  // 대시보드: 첫 실행이면 자동으로 열리고, 아니면 펫 클릭으로 연다
  if (!findPage('dashboard')) await pet.getByTestId('pet').click();
  const dashboard = await waitPage('dashboard');
  await expect(dashboard.getByRole('heading', { level: 1 })).toHaveText(appTitle);
  await expect(dashboard.getByTestId('session-start')).toBeVisible();
  await expect(dashboard.getByTestId('dev-mode-switch')).toHaveCount(0);
  await expect(dashboard.getByTestId('open-recorder')).toHaveCount(0);

  expect(cspViolations).toEqual([]);
});
