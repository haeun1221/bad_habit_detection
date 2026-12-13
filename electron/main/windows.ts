// 창 3개 생성과 관리 (DEC-002, SPEC 8장)
// task-06: 펫 창 위치 복원(화면 밖이면 기본 위치), 클릭 통과(setIgnoreMouseEvents forward), 드래그 이동(workArea 제한).
import { join } from 'node:path';
import { BrowserWindow, screen } from 'electron';
import { thresholds } from '../../src/config/thresholds';
import type { PetDragPayload } from '../../src/shared/ipc';
import type { Settings } from '../../src/shared/types';
import { dragPosition, restorePosition, type Point } from './petPlacement';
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

/** 펫 창 만들기. 저장 위치가 어떤 디스플레이 workArea와도 겹치지 않으면 기본 위치(주 디스플레이 오른쪽 아래) */
export function createPetWindow(saved: Settings['petPosition'] = null): BrowserWindow {
  const size = thresholds.pet.windowDip;
  const displays = screen.getAllDisplays().map((d) => ({ id: d.id, workArea: d.workArea }));
  const position = restorePosition(saved, size, displays, petDefaultPosition(screen.getPrimaryDisplay().workArea));
  const win = new BrowserWindow(petWindowOptions(preloadPath(), isDev, position));
  // Windows 배율(예: 150%)에서 투명·테두리 없음·resizable:false 창이 몇 DIP 크게 만들어진다(Electron 45에서 확인).
  // 만든 뒤 내용 영역 크기를 다시 지정해 160x320 DIP로 맞춘다.
  win.setContentSize(size.width, size.height);
  // 기본은 클릭 통과. 펫·말풍선 위에서만 렌더러가 pet:mouseRegion으로 interactive를 켠다 (forward: 마우스 이동은 계속 받는다)
  win.setIgnoreMouseEvents(true, { forward: true });
  return track('pet', win);
}

/** pet:mouseRegion — 펫·말풍선 위면 마우스를 받고, 아니면 뒤 창으로 통과시킨다 */
export function setPetInteractive(interactive: boolean): void {
  getWindow('pet')?.setIgnoreMouseEvents(!interactive, { forward: true });
}

let petDrag: { startWindow: Point; startPointer: Point } | null = null;

/**
 * pet:drag — 시작 때 창 위치와 포인터를 기억하고, 이동·끝마다 포인터가 있는 디스플레이의 workArea 안으로 창 전체를 옮긴다.
 * end면 저장할 위치(DIP, 디스플레이 id)를 돌려준다.
 */
export function movePet(payload: PetDragPayload): Settings['petPosition'] {
  const win = getWindow('pet');
  if (!win) return null;
  const pointer = { x: payload.screenX, y: payload.screenY };
  if (payload.phase === 'start') {
    const [x = 0, y = 0] = win.getPosition();
    petDrag = { startWindow: { x, y }, startPointer: pointer };
    return null;
  }
  if (!petDrag) return null;
  const size = thresholds.pet.windowDip;
  const display = screen.getDisplayNearestPoint({ x: Math.round(pointer.x), y: Math.round(pointer.y) });
  const pos = dragPosition(petDrag.startWindow, petDrag.startPointer, pointer, size, display.workArea);
  // 크기까지 함께 지정한다(배율이 있는 Windows에서 위치만 바꾸면 창 크기가 조금씩 달라질 수 있다)
  win.setContentBounds({ ...pos, ...size });
  if (payload.phase !== 'end') return null;
  petDrag = null;
  return { ...pos, displayId: display.id };
}

type DashboardLoaded = (win: BrowserWindow) => void;
const dashboardLoaded: DashboardLoaded[] = [];

/** 대시보드 페이지를 (다시) 읽을 때마다 부른다 (얼굴 미인식 안내의 마지막 값 보내기) */
export function onDashboardLoaded(fn: DashboardLoaded): void {
  dashboardLoaded.push(fn);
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
  const win = new BrowserWindow(dashboardWindowOptions(preloadPath(), isDev));
  win.webContents.on('did-finish-load', () => {
    for (const fn of dashboardLoaded) fn(win);
  });
  return track('dashboard', win);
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
