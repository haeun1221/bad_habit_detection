// 창 3개 생성과 관리 (DEC-002, SPEC 8장)
import { join } from 'node:path';
import { BrowserWindow, screen } from 'electron';
import { thresholds } from '../../src/config/thresholds';
import {
  dashboardWindowOptions,
  detectorWindowOptions,
  petDefaultPosition,
  petWindowOptions,
  recorderWindowOptions,
} from './windowOptions';

export type WindowName = 'detector' | 'pet' | 'dashboard' | 'recorder';

const windows: Record<WindowName, BrowserWindow | null> = { detector: null, pet: null, dashboard: null, recorder: null };

/** 렌더러 페이지 경로 (renderer root = src). 녹화 도구는 개발 전용이라 src/dev 아래에 있다 */
const PAGE: Record<WindowName, string> = {
  detector: 'windows/detector/index.html',
  pet: 'windows/pet/index.html',
  dashboard: 'windows/dashboard/index.html',
  recorder: 'dev/recorder/index.html',
};

let isDev = false;

export function setDevMode(value: boolean): void {
  isDev = value;
}

export function isDevMode(): boolean {
  return isDev;
}

function preloadPath(): string {
  return join(__dirname, '../preload/index.js');
}

function load(win: BrowserWindow, name: WindowName): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) {
    void win.loadURL(`${devUrl}/${PAGE[name]}`);
  } else {
    void win.loadFile(join(__dirname, '../renderer', PAGE[name]));
  }
}

function track(name: WindowName, win: BrowserWindow): BrowserWindow {
  windows[name] = win;
  win.on('closed', () => {
    if (windows[name] === win) windows[name] = null;
  });
  load(win, name);
  return win;
}

export function getWindow(name: WindowName): BrowserWindow | null {
  const win = windows[name];
  return win && !win.isDestroyed() ? win : null;
}

export function createDetectorWindow(): BrowserWindow {
  return track('detector', new BrowserWindow(detectorWindowOptions(preloadPath(), isDev)));
}

export function createPetWindow(): BrowserWindow {
  const position = petDefaultPosition(screen.getPrimaryDisplay().workArea);
  const win = new BrowserWindow(petWindowOptions(preloadPath(), isDev, position));
  // Windows 배율(예: 150%)에서 투명·테두리 없음·resizable:false 창이 몇 DIP 크게 만들어진다(Electron 45에서 확인).
  // 만든 뒤 내용 영역 크기를 다시 지정해 160x320 DIP로 맞춘다.
  const { width, height } = thresholds.pet.windowDip;
  win.setContentSize(width, height);
  return track('pet', win);
}

/** 대시보드 열기. 이미 열려 있으면 앞으로 가져와 포커스한다 (DEC-022, SPEC 8.3). */
export function openDashboard(): BrowserWindow {
  const existing = getWindow('dashboard');
  if (existing) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    return existing;
  }
  return track('dashboard', new BrowserWindow(dashboardWindowOptions(preloadPath(), isDev)));
}

/** 좌표 녹화 도구 창 (개발 모드 전용, task-02). 이미 열려 있으면 앞으로 가져온다 */
export function openRecorder(): BrowserWindow | null {
  if (!isDev) return null;
  const existing = getWindow('recorder');
  if (existing) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    return existing;
  }
  return track('recorder', new BrowserWindow(recorderWindowOptions(preloadPath(), isDev)));
}
