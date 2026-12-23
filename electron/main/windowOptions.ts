// 창 옵션 (DEC-002, SPEC 8장). electron은 타입만 쓴다.
// lesson 004: 펫 창은 opacity 0으로 만들고(첫 배치 handshake 뒤 보인다), 복원 방향을 PLACEMENT_ARG로 preload에 넘긴다.
import type { BrowserWindowConstructorOptions, Rectangle } from 'electron';
import { windowTitle } from '../../src/content/advice';
import { DEV_ARG, PLACEMENT_ARG } from '../../src/shared/ipc';
import { dashboardWindowSize, tokens } from '../../src/windows/dashboard/theme';
import { BASE_PET_GEOMETRY, type PetGeometry } from '../../src/shared/petGeometry';
import type { PetPlacement } from '../../src/shared/types';

/** 펫 기본 위치: 주 디스플레이 workArea 오른쪽 아래에서 떨어지는 거리 (SPEC 8.2) */
export const PET_EDGE_MARGIN_DIP = 16;
/** 녹화 도구 창 크기 (개발 모드 전용) */
export const RECORDER_SIZE_DIP = { width: 1040, height: 820 } as const;

function secureWebPreferences(preload: string, devBuild: boolean, extraArgs: string[] = []) {
  return {
    preload,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    additionalArguments: [...(devBuild ? [DEV_ARG] : []), ...extraArgs],
  };
}

export function detectorWindowOptions(preload: string, devBuild: boolean): BrowserWindowConstructorOptions {
  return {
    show: false,
    title: windowTitle.detector,
    webPreferences: { ...secureWebPreferences(preload, devBuild), backgroundThrottling: false },
  };
}

export function petWindowOptions(
  preload: string,
  devBuild: boolean,
  position: { x: number; y: number },
  placement: PetPlacement,
  geo: PetGeometry = BASE_PET_GEOMETRY,
): BrowserWindowConstructorOptions {
  return {
    ...position,
    // 첫 배치가 그려질 때까지 보이지 않게 (pet:layoutApplied를 받으면 1로, lesson 004). show:false는 rAF가 멈춰 쓰지 않는다
    opacity: 0,
    width: geo.windowDip.width,
    height: geo.windowDip.height,
    title: windowTitle.pet,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    focusable: false,
    webPreferences: secureWebPreferences(preload, devBuild, [`${PLACEMENT_ARG}${placement}`]),
  };
}

/**
 * 대시보드 창 (SPEC 8.3). 내용 크기는 디자인 1400:960 비율로 workArea의 workAreaRatio(0.625) 안에 맞추고(theme.ts dashboardWindowSize),
 * 최소 크기는 디자인 × 0.5. 화면은 창 크기에 맞춰 통째로 줄거나 커진다(DashboardContent fit).
 */
export function dashboardWindowOptions(preload: string, devBuild: boolean, workArea: Pick<Rectangle, 'width' | 'height'>): BrowserWindowConstructorOptions {
  const size = dashboardWindowSize(workArea);
  return {
    width: size.width,
    height: size.height,
    minWidth: size.minWidth,
    minHeight: size.minHeight,
    useContentSize: true,
    backgroundColor: tokens.bg,
    title: windowTitle.dashboard,
    webPreferences: secureWebPreferences(preload, devBuild),
  };
}

export function recorderWindowOptions(preload: string, devBuild: boolean): BrowserWindowConstructorOptions {
  return {
    width: RECORDER_SIZE_DIP.width,
    height: RECORDER_SIZE_DIP.height,
    title: windowTitle.recorder,
    // 다른 창에 가려져도 녹화 중 감지 루프가 느려지지 않게
    webPreferences: { ...secureWebPreferences(preload, devBuild), backgroundThrottling: false },
  };
}

/** workArea 오른쪽 아래, 여백 PET_EDGE_MARGIN_DIP (DIP) */
export function petDefaultPosition(workArea: Rectangle, geo: PetGeometry = BASE_PET_GEOMETRY): { x: number; y: number } {
  const { width, height } = geo.windowDip;
  return {
    x: workArea.x + workArea.width - width - PET_EDGE_MARGIN_DIP,
    y: workArea.y + workArea.height - height - PET_EDGE_MARGIN_DIP,
  };
}
