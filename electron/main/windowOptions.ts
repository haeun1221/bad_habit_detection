// 창 옵션 (DEC-002, SPEC 8장). electron은 타입만 쓴다.
import type { BrowserWindowConstructorOptions, Rectangle } from 'electron';
import { thresholds } from '../../src/config/thresholds';
import { windowTitle } from '../../src/content/advice';
import { DEV_ARG } from '../../src/shared/ipc';

/** 펫 기본 위치: 주 디스플레이 workArea 오른쪽 아래에서 떨어지는 거리 (SPEC 8.2) */
export const PET_EDGE_MARGIN_DIP = 16;
/** 대시보드 기본 크기 (SPEC 8.3) */
export const DASHBOARD_SIZE_DIP = { width: 960, height: 720 } as const;

function secureWebPreferences(preload: string, isDev: boolean) {
  return {
    preload,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    additionalArguments: isDev ? [DEV_ARG] : [],
  };
}

export function detectorWindowOptions(preload: string, isDev: boolean): BrowserWindowConstructorOptions {
  return {
    show: false,
    title: windowTitle.detector,
    webPreferences: { ...secureWebPreferences(preload, isDev), backgroundThrottling: false },
  };
}

export function petWindowOptions(preload: string, isDev: boolean, position: { x: number; y: number }): BrowserWindowConstructorOptions {
  return {
    ...position,
    width: thresholds.pet.windowDip.width,
    height: thresholds.pet.windowDip.height,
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
    webPreferences: secureWebPreferences(preload, isDev),
  };
}

export function dashboardWindowOptions(preload: string, isDev: boolean): BrowserWindowConstructorOptions {
  return {
    width: DASHBOARD_SIZE_DIP.width,
    height: DASHBOARD_SIZE_DIP.height,
    title: windowTitle.dashboard,
    webPreferences: secureWebPreferences(preload, isDev),
  };
}

/** workArea 오른쪽 아래, 여백 PET_EDGE_MARGIN_DIP (DIP) */
export function petDefaultPosition(workArea: Rectangle): { x: number; y: number } {
  const { width, height } = thresholds.pet.windowDip;
  return {
    x: workArea.x + workArea.width - width - PET_EDGE_MARGIN_DIP,
    y: workArea.y + workArea.height - height - PET_EDGE_MARGIN_DIP,
  };
}
