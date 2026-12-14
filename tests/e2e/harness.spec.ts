// e2e Mock: 브라우저 하네스 (task-01: idle 표시, task-02: Mock 공급자로 감지 시작 → running → 픽스처 재생,
// task-03: 판정 → data-habit-state). task-06: 말풍선도 data-habit을 가지므로 판정 표시는 [data-habit][data-habit-state]로 찾는다.
// task-06 검수 반영: lesson 003(클릭 통과 hit 영역은 칠해진 도형), DEC-050(?placement=below), DEC-051(?devBuild=1 스위치).
// task-07: 리포트 아래 해결 방법 제안 영역과 면책 문구.
import { expect, test } from '@playwright/test';
import { adviceText, disclaimer, homeText, reportText } from '../../src/content/advice';
import { themeTokens } from '../../src/windows/dashboard/theme';

test('하네스 페이지가 data-session-state="idle"을 표시한다 (?dev=1은 개발 실행 + 개발 모드 켬으로 시작)', async ({ page }) => {
  await page.goto('/dev/harness/index.html?mock=none&fast=1&dev=1');
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-session-state', 'idle');
  await expect(body).toHaveAttribute('data-api', 'memory');
  await expect(body).toHaveAttribute('data-mock', 'none');
  await expect(body).toHaveAttribute('data-fast', 'true');
  await expect(body).toHaveAttribute('data-dev-build', 'true');
  await expect(body).toHaveAttribute('data-dev-mode', 'on');
  await expect(page.getByTestId('dev-mode-switch')).toHaveAttribute('data-dev-mode', 'on');
  await expect(page.getByTestId('dev-badge')).toBeVisible();
  await expect(page.getByTestId('pet-view')).toHaveAttribute('data-dev', 'true');
  // 스위치로 끌 수 있다
  await page.getByTestId('dev-mode-switch').click();
  await expect(page.getByTestId('dev-mode-switch')).toHaveAttribute('data-dev-mode', 'off');
  await expect(body).toHaveAttribute('data-dev-mode', 'off');
  await expect(page.getByTestId('dev-badge')).toHaveCount(0);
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

test('판정 연결 (task-03): ?mock=synthetic/chinrest&fast=1 → chinRest candidate → confirmed (머무름 1/10)', async ({ page }) => {
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1');
  const chin = page.locator('[data-habit="chinRest"][data-habit-state]');
  await expect(chin).toHaveAttribute('data-habit-state', 'chinRest:none');
  await page.getByTestId('session-start').click();
  await expect(chin).toHaveAttribute('data-habit-state', 'chinRest:candidate');
  await expect(chin).toHaveAttribute('data-habit-state', 'chinRest:confirmed', { timeout: 10_000 });
  expect(Number(await chin.getAttribute('data-confidence'))).toBeGreaterThan(0);
  await expect(page.locator('[data-habit="nailBiting"][data-habit-state]')).toHaveAttribute('data-habit-state', 'nailBiting:none');
  await page.getByTestId('session-stop').click();
});

test('세션 흐름 (task-05): 시작 → running → chinRest:confirmed → 정지 → idle, 세션 endedAt·이벤트 alerted', async ({ page }) => {
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1');
  const body = page.locator('body');
  const chin = page.locator('[data-habit="chinRest"][data-habit-state]');
  await expect(body).toHaveAttribute('data-session-count', '0');
  await page.getByTestId('session-start').click();
  await expect(body).toHaveAttribute('data-session-state', 'running');
  await expect(page.getByTestId('status-bar')).toHaveAttribute('data-session-state', 'running');
  await expect(chin).toHaveAttribute('data-habit-state', 'chinRest:confirmed', { timeout: 10_000 });
  // 확정 → 알림 1건, 세션에 열린 발생
  await expect(body).toHaveAttribute('data-alert-count', '1');
  await expect(body).toHaveAttribute('data-last-session-ended', 'false');
  await page.getByTestId('session-stop').click();
  await expect(body).toHaveAttribute('data-session-state', 'idle');
  await expect(page.getByTestId('status-bar')).toHaveAttribute('data-session-state', 'idle');
  await expect(body).toHaveAttribute('data-camera', 'off');
  await expect(body).toHaveAttribute('data-session-count', '1');
  await expect(body).toHaveAttribute('data-last-session-ended', 'true');
  await expect(body).toHaveAttribute('data-last-session-segments', '1');
  await expect(body).toHaveAttribute('data-last-session-events', 'chinRest:closed:alerted');
});

test('선택 감지 모드 (task-05): 0개 선택 → 시작 버튼 비활성 + 안내', async ({ page }) => {
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1');
  await expect(page.getByTestId('session-start')).toBeEnabled();
  await page.getByTestId('mode-selected').check();
  await expect(page.getByTestId('detection-mode')).toHaveAttribute('data-mode', 'selected');
  for (const habit of ['chinRest', 'nailBiting', 'lipBiting']) await page.getByTestId(`habit-check-${habit}`).uncheck();
  await expect(page.getByTestId('session-start')).toBeDisabled();
  await expect(page.getByTestId('select-hint')).toBeVisible();
  // 하나를 다시 고르면 시작할 수 있다
  await page.getByTestId('habit-check-nailBiting').check();
  await expect(page.getByTestId('select-hint')).toHaveCount(0);
  await expect(page.getByTestId('session-start')).toBeEnabled();
});

// ---- task-06: 펫 말풍선, 리포트, 개발 모드 "아니에요" ----
// ?fast=1이면 말풍선이 0.5초만 떠 있어서 expect 재시도 간격으로는 놓칠 수 있다.
// 그래서 페이지 안의 MutationObserver가 data-balloon-count가 바뀔 때마다 말풍선 상태(위에서 아래 순서)를 기록하고, 테스트는 그 기록을 기다린다.
interface BalloonSnapshot {
  count: number;
  placement: string;
  /** 펫 data-dev (devMode) */
  dev: string;
  balloons: { habit: string; confidence: number; tail: string | null; notMine: boolean; confidenceText: boolean }[];
  /** 펫 버튼 박스와 말풍선 전체의 위·아래 (px) */
  geometry: { petTop: number; petBottom: number; balloonsTop: number; balloonsBottom: number };
  /**
   * 클릭 통과 hit test (lesson 003): 그 점의 elementFromPoint가 [data-interactive] 안인지.
   * inside: 첫 말풍선 가운데, beyond: 말풍선 자리의 빈 곳(above면 맨 위 말풍선 위, below면 맨 아래 말풍선 아래), gap: 말풍선 사이
   */
  probes: { inside: boolean; beyond: boolean | null; gap: boolean | null };
}

declare global {
  interface Window {
    __balloonLog?: BalloonSnapshot[];
    /** 말풍선이 이 개수가 되는 순간 맨 위 말풍선의 "아니에요"를 누른다 (0.5초 안에 누르기 위해) */
    __notMineAt?: number;
  }
}

async function recordBalloons(page: import('@playwright/test').Page): Promise<void> {
  await page.addInitScript(() => {
    window.__balloonLog = [];
    let last = '';
    const record = () => {
      const view = document.querySelector('[data-testid="pet-view"]');
      if (!view) return;
      const count = Number(view.getAttribute('data-balloon-count'));
      const els = [...view.querySelectorAll<HTMLElement>('[data-testid="balloon"]')];
      const balloons = els.map((b) => ({
        habit: b.getAttribute('data-habit') ?? '',
        confidence: Number(b.getAttribute('data-confidence')),
        tail: b.getAttribute('data-tail'),
        notMine: b.querySelector('[data-testid="false-positive"]') !== null,
        confidenceText: b.querySelector('.balloon-confidence') !== null,
      }));
      const placement = view.getAttribute('data-placement') ?? '';
      const key = JSON.stringify([placement, balloons]);
      if (key === last) return;
      last = key;
      const pet = view.querySelector('[data-testid="pet"]')!.getBoundingClientRect();
      const rects = els.map((b) => b.getBoundingClientRect());
      const viewRect = view.getBoundingClientRect();
      const hit = (x: number, y: number): boolean | null =>
        y < viewRect.top || y > viewRect.bottom ? null : document.elementFromPoint(x, y)?.closest('[data-interactive]') != null;
      const PROBE_OUT = 8;
      const first = rects[0];
      const lastRect = rects.at(-1);
      const cx = viewRect.left + viewRect.width / 2;
      const probes = {
        inside: first ? hit(first.left + first.width / 2, first.top + first.height / 2) === true : false,
        beyond: !first || !lastRect ? null : placement === 'below' ? hit(cx, lastRect.bottom + PROBE_OUT) : hit(cx, first.top - PROBE_OUT),
        gap: rects.length >= 2 ? hit(cx, (rects[0]!.bottom + rects[1]!.top) / 2) : null,
      };
      window.__balloonLog!.push({
        count,
        placement,
        dev: view.getAttribute('data-dev') ?? '',
        balloons,
        geometry: {
          petTop: pet.top,
          petBottom: pet.bottom,
          balloonsTop: Math.min(...rects.map((r) => r.top)),
          balloonsBottom: Math.max(...rects.map((r) => r.bottom)),
        },
        probes,
      });
      if (window.__notMineAt !== undefined && count === window.__notMineAt) {
        window.__notMineAt = undefined;
        view.querySelector<HTMLButtonElement>('[data-testid="balloon"] [data-testid="false-positive"]')?.click();
      }
    };
    new MutationObserver(record).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-balloon-count', 'data-confidence'] });
  });
}

const balloonLog = (page: import('@playwright/test').Page) => page.evaluate(() => window.__balloonLog ?? []);

test('펫 말풍선·리포트 (task-06): 시작 → 확정 → 말풍선 1개 → 사라짐 → 리포트·오늘 현황 1회 → 기록 전체 삭제', async ({ page }) => {
  await recordBalloons(page);
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1');
  const pet = page.getByTestId('pet-view');
  await expect(pet).toHaveAttribute('data-balloon-count', '0');
  await expect(pet).toHaveAttribute('data-dev', 'false');
  await page.getByTestId('session-start').click();
  await expect(page.locator('[data-habit="chinRest"][data-habit-state]')).toHaveAttribute('data-habit-state', 'chinRest:confirmed', { timeout: 10_000 });
  // 말풍선 1개(턱 괴기) → 표시 시간(fast 0.5초) 뒤 사라짐
  await expect.poll(async () => (await balloonLog(page)).some((s) => s.count === 1)).toBe(true);
  const shown = (await balloonLog(page)).find((s) => s.count === 1)!;
  expect(shown.balloons).toEqual([{ habit: 'chinRest', confidence: expect.any(Number), tail: 'down', notMine: false, confidenceText: false }]);
  await expect(pet).toHaveAttribute('data-balloon-count', '0');
  // 리포트(오늘)와 오늘 현황에 1회 (오늘 현황은 기본 화면, 리포트는 리포트 화면)
  await expect(page.getByTestId('today-chinRest')).toHaveAttribute('data-count', '1');
  await page.getByTestId('open-report').click();
  await expect(page.getByTestId('report-chinRest')).toHaveAttribute('data-count', '1');
  await expect(page.getByTestId('report-nailBiting')).toHaveAttribute('data-count', '0');
  await expect(page.getByTestId('report')).toHaveAttribute('data-range', 'today');
  await page.getByTestId('report-tab-7d').click();
  await expect(page.getByTestId('report')).toHaveAttribute('data-range', '7d');
  await expect(page.getByTestId('report-chinRest')).toHaveAttribute('data-count', '1');
  await page.getByTestId('back-home').click();
  await page.getByTestId('session-stop').click();
  await expect(page.locator('body')).toHaveAttribute('data-session-state', 'idle');
  await page.getByTestId('open-report').click();
  await expect(page.getByTestId('session-item')).toHaveCount(1);
  // 기록 전체 삭제: 인라인 확인 → 0회
  await page.getByTestId('records-clear').click();
  await page.getByTestId('records-clear-confirm').click();
  await expect(page.getByTestId('clear-records')).toHaveAttribute('data-cleared', 'true');
  await expect(page.getByTestId('report-chinRest')).toHaveAttribute('data-count', '0');
  await page.getByTestId('back-home').click();
  await expect(page.getByTestId('today-chinRest')).toHaveAttribute('data-count', '0');
});

test('개발 모드 말풍선 (task-06): ?dev=1 두 습관 → 말풍선 2개, 위쪽 확신도가 더 큼 → "아니에요" → 리포트에서 빠지고 스냅샷 저장', async ({ page }) => {
  await recordBalloons(page);
  await page.goto('/dev/harness/index.html?mock=harness/chinrest-and-nail&fast=1&dev=1');
  const pet = page.getByTestId('pet-view');
  await expect(pet).toHaveAttribute('data-dev', 'true');
  await page.evaluate(() => {
    window.__notMineAt = 2;
  });
  await page.getByTestId('session-start').click();
  await expect.poll(async () => (await balloonLog(page)).some((s) => s.count === 2), { timeout: 10_000 }).toBe(true);
  const two = (await balloonLog(page)).find((s) => s.count === 2)!;
  // 위에서 아래로 확신도 내림차순: 턱 괴기(1.00)가 위, 손톱(0.98)이 아래
  expect(two.balloons.map((b) => b.habit)).toEqual(['chinRest', 'nailBiting']);
  expect(two.balloons[0]!.confidence).toBeGreaterThan(two.balloons[1]!.confidence);
  // 맨 위(턱 괴기) "아니에요" → 그 말풍선만 닫힘, 스냅샷 1개 저장
  await expect.poll(async () => (await balloonLog(page)).some((s) => s.count === 1 && s.balloons[0]?.habit === 'nailBiting')).toBe(true);
  await expect(page.locator('body')).toHaveAttribute('data-false-positive-count', '1');
  await expect(pet).toHaveAttribute('data-balloon-count', '0');
  // 리포트: 오탐 표시한 턱 괴기는 빠지고 손톱만 1회
  await page.getByTestId('open-report').click();
  await expect(page.getByTestId('report-nailBiting')).toHaveAttribute('data-count', '1');
  await expect(page.getByTestId('report-chinRest')).toHaveAttribute('data-count', '0');
  await page.getByTestId('back-home').click();
  await page.getByTestId('session-stop').click();
  await expect(page.locator('body')).toHaveAttribute('data-session-state', 'idle');
  await page.getByTestId('open-report').click();
  await expect(page.getByTestId('report-chinRest')).toHaveAttribute('data-count', '0');
  await expect(page.locator('body')).toHaveAttribute('data-last-session-events', /chinRest:closed/);
});

// ---- task-06 검수 반영 ----

/** 그 점(페이지 좌표)의 elementFromPoint가 [data-interactive] 안인지 */
function hitAt(page: import('@playwright/test').Page, x: number, y: number): Promise<boolean> {
  return page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest('[data-interactive]') != null, [x, y] as const);
}

declare global {
  interface Window {
    /** 펫 data-pet-pose가 바뀔 때마다 { pose, balloons } 기록 (greet 유지가 짧아 MutationObserver로 놓치지 않게) */
    __poseLog?: { pose: string; balloons: number }[];
  }
}

async function recordPoses(page: import('@playwright/test').Page): Promise<void> {
  await page.addInitScript(() => {
    window.__poseLog = [];
    let last = '';
    const record = () => {
      const view = document.querySelector('[data-testid="pet-view"]');
      const pose = view?.getAttribute('data-pet-pose');
      if (!view || !pose || pose === last) return;
      last = pose;
      window.__poseLog!.push({ pose, balloons: Number(view.getAttribute('data-balloon-count')) });
    };
    new MutationObserver(record).observe(document, { subtree: true, attributes: true, childList: true });
  });
}

const poseLog = (page: import('@playwright/test').Page) => page.evaluate(() => window.__poseLog ?? []);

test('펫 포즈 (마리모 PNG): idle → 클릭하면 greet → idle, 확정 알림 동안 alert → 말풍선이 사라지면 idle', async ({ page }) => {
  await recordPoses(page);
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1');
  const pet = page.getByTestId('pet');
  await expect(pet).toHaveAttribute('data-pet-pose', 'idle');
  // 세 이미지가 모두 DOM에 있고(미리 로드), 보이는 것은 하나
  await expect(pet.locator('img')).toHaveCount(3);
  await expect(pet.locator('img[data-visible="true"]')).toHaveAttribute('data-pose-img', 'idle');

  await pet.click();
  await expect.poll(async () => (await poseLog(page)).map((s) => s.pose).join('>')).toBe('idle>greet>idle');

  await page.getByTestId('session-start').click();
  await expect.poll(async () => (await poseLog(page)).slice(0, 5).map((s) => s.pose).join('>'), { timeout: 10_000 }).toBe('idle>greet>idle>alert>idle');
  const log = await poseLog(page);
  // alert는 말풍선이 뜬 순간, idle은 말풍선이 모두 사라진 순간
  expect(log[3]!.balloons).toBeGreaterThan(0);
  expect(log[4]!.balloons).toBe(0);
  await expect(pet.locator('img[data-visible="true"]')).toHaveAttribute('data-pose-img', 'idle');
  await page.getByTestId('session-stop').click();
});

test('클릭 통과 hit 영역 (lesson 003): 펫 박스 모서리·새싹 위·그림자는 통과, 몸통은 펫, 말풍선 위 빈 곳은 통과', async ({ page }) => {
  await recordBalloons(page);
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1');
  // 쿼리가 없으면 설치본과 같다: 스위치·DEV 표시 없음
  await expect(page.getByTestId('pet-view')).toHaveAttribute('data-dev', 'false');
  await expect(page.getByTestId('dev-mode-switch')).toHaveCount(0);
  await expect(page.getByTestId('dev-badge')).toHaveCount(0);
  const box = (await page.getByTestId('pet').boundingBox())!;
  const at = (fx: number, fy: number) => hitAt(page, box.x + box.width * fx, box.y + box.height * fy);
  const INSET = 3;
  const corners: [number, number][] = [
    [box.x + INSET, box.y + INSET],
    [box.x + box.width - INSET, box.y + INSET],
    [box.x + INSET, box.y + box.height - INSET],
    [box.x + box.width - INSET, box.y + box.height - INSET],
  ];
  for (const [x, y] of corners) expect(await hitAt(page, x, y), `corner ${x},${y}`).toBe(false);
  // 마리모 PNG(사용자 검수): hit은 petPose.ts petHitShapes의 타원. idle 자세에서 몸통 중심(50,55)·왼팔(21,68)·왼발(37,83)은 펫
  await expect(page.getByTestId('pet')).toHaveAttribute('data-pet-pose', 'idle');
  expect(await at(0.5, 0.55)).toBe(true);
  expect(await at(0.21, 0.68)).toBe(true);
  expect(await at(0.37, 0.83)).toBe(true);
  // 새싹 줄기 위(50,10), 몸통 옆(5,55), 발 아래 그림자 자리(25,93)는 통과
  expect(await at(0.5, 0.1)).toBe(false);
  expect(await at(0.05, 0.55)).toBe(false);
  expect(await at(0.25, 0.93)).toBe(false);

  // 말풍선이 떠 있을 때: 말풍선 안은 interactive, 말풍선 위 빈 곳은 통과
  await page.getByTestId('session-start').click();
  await expect.poll(async () => (await balloonLog(page)).some((s) => s.count === 1), { timeout: 10_000 }).toBe(true);
  const shown = (await balloonLog(page)).find((s) => s.count === 1)!;
  expect(shown.probes.inside).toBe(true);
  expect(shown.probes.beyond).toBe(false);
  await page.getByTestId('session-stop').click();
});

test('말풍선 방향 (DEC-050): ?placement=below → 펫이 위, 말풍선이 펫 아래, 꼬리 위쪽, 아래 빈 곳 통과', async ({ page }) => {
  await recordBalloons(page);
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1&placement=below');
  const view = page.getByTestId('pet-view');
  await expect(view).toHaveAttribute('data-placement', 'below');
  // lesson 004: 첫 렌더부터 below (메모리 api의 initialPlacement)
  await expect(view).toHaveAttribute('data-initial-placement', 'below');
  // 펫 영역이 창 맨 위
  const viewBox = (await view.boundingBox())!;
  const areaBox = (await page.getByTestId('pet-area').boundingBox())!;
  expect(Math.round(areaBox.y)).toBe(Math.round(viewBox.y));
  await page.getByTestId('session-start').click();
  await expect.poll(async () => (await balloonLog(page)).some((s) => s.count === 1), { timeout: 10_000 }).toBe(true);
  const shown = (await balloonLog(page)).find((s) => s.count === 1)!;
  expect(shown.placement).toBe('below');
  expect(shown.geometry.balloonsTop).toBeGreaterThanOrEqual(shown.geometry.petBottom);
  expect(shown.balloons[0]!.tail).toBe('up');
  expect(shown.probes.inside).toBe(true);
  expect(shown.probes.beyond).toBe(false);
  await page.getByTestId('session-stop').click();
});

test('개발 모드 below 쌓기 (DEC-050): 확신도 높은 말풍선이 펫 바로 아래(화면 위쪽), 사이 간격은 통과', async ({ page }) => {
  await recordBalloons(page);
  await page.goto('/dev/harness/index.html?mock=harness/chinrest-and-nail&fast=1&dev=1&placement=below');
  await expect(page.getByTestId('pet-view')).toHaveAttribute('data-dev', 'true');
  await page.getByTestId('session-start').click();
  await expect.poll(async () => (await balloonLog(page)).some((s) => s.count === 2), { timeout: 10_000 }).toBe(true);
  const two = (await balloonLog(page)).find((s) => s.count === 2)!;
  expect(two.balloons.map((b) => b.habit)).toEqual(['chinRest', 'nailBiting']);
  expect(two.balloons[0]!.confidence).toBeGreaterThan(two.balloons[1]!.confidence);
  expect(two.balloons.map((b) => b.tail)).toEqual(['up', null]);
  expect(two.geometry.balloonsTop).toBeGreaterThanOrEqual(two.geometry.petBottom);
  expect(two.probes.gap).toBe(false);
  await page.getByTestId('session-stop').click();
});

test('개발 모드 스위치 (DEC-051): ?devBuild=1 기본 꺼짐 → 일반 말풍선·"아니에요" 없음 → 켬 → DEV 표시·개발 말풍선', async ({ page }) => {
  await recordBalloons(page);
  await page.goto('/dev/harness/index.html?mock=harness/chinrest-and-nail&fast=1&devBuild=1');
  const body = page.locator('body');
  const sw = page.getByTestId('dev-mode-switch');
  await expect(body).toHaveAttribute('data-dev-build', 'true');
  await expect(sw).toHaveAttribute('data-dev-mode', 'off');
  await expect(body).toHaveAttribute('data-dev-mode', 'off');
  await expect(page.getByTestId('dev-badge')).toHaveCount(0);
  await expect(page.getByTestId('pet-view')).toHaveAttribute('data-dev', 'false');

  // 꺼짐: 턱 괴기만 감지 → 일반 말풍선(확신도·"아니에요" 없음)
  await page.getByTestId('mode-selected').check();
  await page.getByTestId('habit-check-nailBiting').uncheck();
  await page.getByTestId('habit-check-lipBiting').uncheck();
  await page.getByTestId('session-start').click();
  await expect.poll(async () => (await balloonLog(page)).some((s) => s.count === 1), { timeout: 10_000 }).toBe(true);
  const normal = (await balloonLog(page)).find((s) => s.count === 1)!;
  expect(normal.dev).toBe('false');
  expect(normal.balloons).toEqual([{ habit: 'chinRest', confidence: expect.any(Number), tail: 'down', notMine: false, confidenceText: false }]);
  await page.getByTestId('session-stop').click();
  await expect(body).toHaveAttribute('data-session-state', 'idle');

  // 켬: DEV 표시, 감지 쪽 개발 모드(링 버퍼)
  await sw.click();
  await expect(sw).toHaveAttribute('data-dev-mode', 'on');
  await expect(body).toHaveAttribute('data-dev-mode', 'on');
  await expect(page.getByTestId('dev-badge')).toBeVisible();
  await expect(page.getByTestId('pet-view')).toHaveAttribute('data-dev', 'true');

  // 다음 알림(손톱, 쿨다운이 다른 습관)은 개발 말풍선: 확신도 표시 + "아니에요"
  await page.getByTestId('habit-check-nailBiting').check();
  await page.getByTestId('habit-check-chinRest').uncheck();
  await page.evaluate(() => {
    window.__balloonLog = [];
  });
  await page.getByTestId('session-start').click();
  await expect.poll(async () => (await balloonLog(page)).some((s) => s.count === 1 && s.dev === 'true'), { timeout: 10_000 }).toBe(true);
  const devBalloon = (await balloonLog(page)).find((s) => s.count === 1 && s.dev === 'true')!;
  expect(devBalloon.balloons).toEqual([{ habit: 'nailBiting', confidence: expect.any(Number), tail: 'down', notMine: true, confidenceText: true }]);
  await page.getByTestId('session-stop').click();
});

test('해결 방법 제안 (task-07): 0회 → "아직 감지된 습관이 없어요" + 면책 → 확정 1회 → 일반 제안 + "기록이 더 쌓이면", 리포트 아래', async ({ page }) => {
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1');
  const advice = page.getByTestId('advice');
  const notice = page.getByTestId('disclaimer');
  await page.getByTestId('open-report').click();
  await expect(advice).toHaveAttribute('data-state', 'empty');
  await expect(advice).toContainText(adviceText.noHabits);
  await expect(notice).toBeVisible();
  await expect(notice).toHaveText(disclaimer);
  await page.getByTestId('back-home').click();
  await page.getByTestId('session-start').click();
  await expect(page.locator('[data-habit="chinRest"][data-habit-state]')).toHaveAttribute('data-habit-state', 'chinRest:confirmed', { timeout: 10_000 });
  await page.getByTestId('open-report').click();
  await expect(advice).toHaveAttribute('data-state', 'ready');
  await expect(advice).toHaveAttribute('data-count', '1');
  const item = page.getByTestId('advice-chinRest');
  // 감지 시간 10분·3회 미만 → 일반 해결 방법 2개 + "기록이 더 쌓이면…"
  await expect(item).toHaveAttribute('data-personalized', 'false');
  await expect(item.getByTestId('advice-general').locator('li')).toHaveText([...adviceText.generalTips.chinRest]);
  await expect(item.getByTestId('advice-more')).toHaveText(adviceText.moreData);
  await expect(item.getByTestId('advice-custom')).toHaveCount(0);
  await expect(notice).toBeVisible();
  // 배치: 리포트 아래 → 제안 → 그 아래 면책
  const reportBox = (await page.getByTestId('report').boundingBox())!;
  const adviceBox = (await item.boundingBox())!;
  const noticeBox = (await notice.boundingBox())!;
  expect(adviceBox.y).toBeGreaterThanOrEqual(reportBox.y + reportBox.height);
  expect(noticeBox.y).toBeGreaterThanOrEqual(adviceBox.y + adviceBox.height);
  // 기간 탭을 따라간다
  await page.getByTestId('report-tab-7d').click();
  await expect(advice).toHaveAttribute('data-range', '7d');
  await expect(advice).toHaveAttribute('data-state', 'ready');
  await page.getByTestId('back-home').click();
  await page.getByTestId('session-stop').click();
  await expect(page.locator('body')).toHaveAttribute('data-session-state', 'idle');
});

// ---- task-08: 대시보드 테마·reduced motion·삭제 모달·토스트 (SPEC 8.3.1, 11.4) ----
/** '#RRGGBB' → 'rgb(r, g, b)' (getComputedStyle 형식) */
function rgb(hex: string): string {
  const n = (i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${n(0)}, ${n(1)}, ${n(2)})`;
}

test('테마 (task-08): 시스템 칸 없음, 미선택이면 OS(다크 → 라이트)를 따라 칸 선택 → 고르면 고정, 루트 배경 = 토큰 bg', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1');
  const root = page.getByTestId('dashboard-root');
  const control = page.getByTestId('theme-control');
  const dark = page.getByTestId('theme-option-dark');
  const light = page.getByTestId('theme-option-light');
  await expect(control.getByRole('radio')).toHaveCount(2);
  await expect(page.getByTestId('theme-option-system')).toHaveCount(0);
  // 미선택(system): OS 다크 → 다크 칸 선택
  await expect(root).toHaveAttribute('data-theme-pref', 'system');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(dark).toHaveAttribute('aria-checked', 'true');
  await expect(light).toHaveAttribute('aria-checked', 'false');
  // 미선택이면 OS 모드 변경을 따라간다
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveAttribute('data-theme', 'light');
  await expect(light).toHaveAttribute('aria-checked', 'true');
  await expect(dark).toHaveAttribute('aria-checked', 'false');
  await expect(root).toHaveAttribute('data-theme-pref', 'system');
  // 고르면 고정: OS가 라이트여도 다크
  await dark.click();
  await expect(root).toHaveAttribute('data-theme-pref', 'dark');
  await expect(control).toHaveAttribute('data-theme-pref', 'dark');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(dark).toHaveAttribute('aria-checked', 'true');
  await expect(root).toHaveCSS('background-color', rgb(themeTokens.dark.bg));
  await page.emulateMedia({ colorScheme: 'dark' });
  await light.click();
  await expect(root).toHaveAttribute('data-theme-pref', 'light');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveAttribute('data-theme', 'light');
  await expect(light).toHaveAttribute('aria-checked', 'true');
  await expect(root).toHaveCSS('background-color', rgb(themeTokens.light.bg));
});

test('reduced motion (task-08): reduce → data-motion="reduce"·--motion-segment 0ms·thumb 0s → no-preference → full·0.35s', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1');
  const root = page.getByTestId('dashboard-root');
  const thumb = page.getByTestId('report-range-thumb');
  await page.getByTestId('open-report').click();
  await expect(root).toHaveAttribute('data-motion', 'reduce');
  await expect.poll(() => root.evaluate((el) => getComputedStyle(el).getPropertyValue('--motion-segment').trim())).toBe('0ms');
  await expect(thumb).toHaveCSS('transition-duration', '0s');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(root).toHaveAttribute('data-motion', 'full');
  await expect(thumb).toHaveCSS('transition-duration', '0.35s');
});

test('기록 삭제 모달·토스트 (task-08 B2·B3): Esc → 닫힘·안 지움 → 다시 열어 확인 → 토스트 → 사라짐', async ({ page }) => {
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1');
  await page.getByTestId('session-start').click();
  await expect(page.locator('[data-habit="chinRest"][data-habit-state]')).toHaveAttribute('data-habit-state', 'chinRest:confirmed', { timeout: 10_000 });
  await page.getByTestId('session-stop').click();
  await page.getByTestId('open-report').click();
  await expect(page.getByTestId('report-chinRest')).toHaveAttribute('data-count', '1');
  const dialog = page.getByTestId('records-clear-dialog');
  await page.getByTestId('records-clear').click();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('records-clear-cancel')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('clear-records')).toHaveAttribute('data-cleared', 'false');
  await expect(page.getByTestId('report-chinRest')).toHaveAttribute('data-count', '1');
  await page.getByTestId('records-clear').click();
  await expect(dialog).toBeVisible();
  await page.getByTestId('records-clear-confirm').click();
  await expect(dialog).toBeHidden();
  const toast = page.getByTestId('toast');
  await expect(toast).toBeVisible();
  await expect(toast).toHaveText(reportText.cleared);
  await expect(page.getByTestId('clear-records')).toHaveAttribute('data-cleared', 'true');
  await expect(page.getByTestId('report-chinRest')).toHaveAttribute('data-count', '0');
  await expect(toast).toHaveCount(0);
});

test('글꼴 (task-08): 앱 안의 Pretendard 400·500·600·700·800이 로드되고 외부 글꼴 요청이 없다', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1' && u.protocol.startsWith('http')) external.push(req.url());
  });
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1');
  await expect(page.getByTestId('dashboard-root')).toBeVisible();
  const loaded = await page.evaluate(async () => {
    await Promise.all(['400', '500', '600', '700', '800'].map((w) => document.fonts.load(`${w} 16px Pretendard`, '가')));
    // check()는 맞는 FontFace가 없어도 true라서, 실제로 로드된 Pretendard FontFace의 굵기를 본다
    return [...document.fonts]
      .filter((f) => f.family.replace(/['"]/g, '') === 'Pretendard' && f.status === 'loaded')
      .map((f) => f.weight)
      .sort();
  });
  expect(loaded).toEqual(['400', '500', '600', '700', '800']);
  expect(external).toEqual([]);
});

test('두 화면: 기본 화면은 상태·감지 모드·오늘 현황만 → 리포트 보기 → 리포트·해결 방법·기록 삭제 → 돌아가기', async ({ page }) => {
  await page.goto('/dev/harness/index.html?mock=synthetic/chinrest&fast=1');
  const root = page.getByTestId('dashboard-root');
  await expect(root).toHaveAttribute('data-dashboard-view', 'home');
  // 기본 화면: 제목, 상태·시작 버튼, 감지 모드, 오늘 현황, 테마, 리포트 보기
  await expect(page.getByRole('heading', { name: `${homeText.titleLead} ${homeText.titleAccent}`, exact: true })).toBeVisible();
  await expect(page.getByTestId('status-bar')).toBeVisible();
  await expect(page.getByTestId('session-start')).toBeVisible();
  await expect(page.getByTestId('detection-mode')).toBeVisible();
  await expect(page.getByTestId('today')).toBeVisible();
  await expect(page.getByTestId('today-chinRest')).toBeVisible();
  await expect(page.getByTestId('theme-control')).toBeVisible();
  // 두 열: 상태(왼쪽)와 감지 모드(오른쪽)가 가로로 나란히
  const statusBox = (await page.getByTestId('status-bar').boundingBox())!;
  const modeBox = (await page.getByTestId('detection-mode').boundingBox())!;
  expect(modeBox.x).toBeGreaterThanOrEqual(statusBox.x + statusBox.width);
  // 리포트 요소는 없다
  for (const id of ['report', 'advice', 'disclaimer', 'clear-records', 'records-clear', 'back-home']) await expect(page.getByTestId(id)).toHaveCount(0);
  // 리포트 보기 → 리포트 화면
  await page.getByTestId('open-report').click();
  await expect(root).toHaveAttribute('data-dashboard-view', 'report');
  await expect(page.getByTestId('report')).toBeVisible();
  await expect(page.getByTestId('advice')).toBeVisible();
  await expect(page.getByTestId('disclaimer')).toBeVisible();
  await expect(page.getByTestId('records-clear')).toBeVisible();
  await expect(page.getByTestId('theme-control')).toBeVisible();
  await expect(page.getByTestId('back-home')).toBeFocused();
  for (const id of ['status-bar', 'detection-mode', 'today', 'open-report']) await expect(page.getByTestId(id)).toHaveCount(0);
  // 돌아가기
  await page.getByTestId('back-home').click();
  await expect(root).toHaveAttribute('data-dashboard-view', 'home');
  await expect(page.getByTestId('open-report')).toBeFocused();
  await expect(page.getByTestId('report')).toHaveCount(0);
  await expect(page.getByTestId('detection-mode')).toBeVisible();
});
