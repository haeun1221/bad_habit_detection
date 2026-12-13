// 창 3개 생성과 관리 (DEC-002, SPEC 8장)
// task-06: 펫 창 위치 복원(화면 밖이면 기본 위치), 클릭 통과(setIgnoreMouseEvents forward), 드래그 이동(workArea 제한).
// task-06 검수 반영: 펫 위치는 펫 영역 왼쪽 위 기준, 말풍선 방향(above/below)을 정해 pet:layout으로 알린다(DEC-050).
//   개발 실행 여부는 devMode.ts의 isDevBuild(), 녹화 도구는 개발 모드(isDevModeOn)일 때만 연다(DEC-051).
import { join } from 'node:path';
import { BrowserWindow, screen } from 'electron';
import { thresholds } from '../../src/config/thresholds';
import { IPC, type PetDragPayload } from '../../src/shared/ipc';
import type { PetPlacement, Settings } from '../../src/shared/types';
import { isDevBuild, isDevModeOn } from './devMode';
import { dragPosition, petFromWindow, restorePosition, type Point } from './petPlacement';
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
  return track('detector', new BrowserWindow(detectorWindowOptions(preloadPath(), isDevBuild())));
}

/** 지금 말풍선 방향 (메인이 정한다, DEC-050) */
let petPlacement: PetPlacement = 'above';

function sendPetLayout(win: BrowserWindow): void {
  if (!win.webContents.isDestroyed()) win.webContents.send(IPC.petLayout, { placement: petPlacement });
}

/**
 * 펫 창 만들기. 저장 위치(펫 영역 왼쪽 위)의 펫 영역이 어떤 디스플레이 workArea와도 겹치지 않으면 기본 위치(주 디스플레이 오른쪽 아래, above).
 * 겹치면 드래그와 같은 규칙으로 방향을 정하고 workArea 안으로 넣는다. 방향은 펫 창 로드 때마다 pet:layout으로 보낸다.
 */
export function createPetWindow(saved: Settings['petPosition'] = null): BrowserWindow {
  const size = thresholds.pet.windowDip;
  const displays = screen.getAllDisplays().map((d) => ({ id: d.id, workArea: d.workArea }));
  const placed = restorePosition(saved, displays, petDefaultPosition(screen.getPrimaryDisplay().workArea));
  petPlacement = placed.placement;
  const win = new BrowserWindow(petWindowOptions(preloadPath(), isDevBuild(), placed.window));
  win.webContents.on('did-finish-load', () => sendPetLayout(win));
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

let petDrag: { startPet: Point; startPointer: Point } | null = null;

/**
 * pet:drag — 시작 때 펫 위치(펫 영역 왼쪽 위)와 포인터를 기억하고, 이동·끝마다 placePet으로 방향과 창 위치를 정해
 * 포인터에 가장 가까운 디스플레이의 workArea 안으로 창 전체를 옮긴다. 방향이 바뀌면 그 자리에서 pet:layout을 보낸다.
 * end면 저장할 실제 펫 위치(DIP, 디스플레이 id)를 돌려준다.
 */
export function movePet(payload: PetDragPayload): Settings['petPosition'] {
  const win = getWindow('pet');
  if (!win) return null;
  const pointer = { x: payload.screenX, y: payload.screenY };
  if (payload.phase === 'start') {
    const [x = 0, y = 0] = win.getPosition();
    petDrag = { startPet: petFromWindow({ x, y }, petPlacement), startPointer: pointer };
    return null;
  }
  if (!petDrag) return null;
  const size = thresholds.pet.windowDip;
  const display = screen.getDisplayNearestPoint({ x: Math.round(pointer.x), y: Math.round(pointer.y) });
  const placed = dragPosition(petDrag.startPet, petDrag.startPointer, pointer, display.workArea);
  // 크기까지 함께 지정한다(배율이 있는 Windows에서 위치만 바꾸면 창 크기가 조금씩 달라질 수 있다)
  win.setContentBounds({ ...placed.window, ...size });
  if (placed.placement !== petPlacement) {
    petPlacement = placed.placement;
    sendPetLayout(win);
  }
  if (payload.phase !== 'end') return null;
  petDrag = null;
  return { ...placed.pet, displayId: display.id };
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
  const win = new BrowserWindow(dashboardWindowOptions(preloadPath(), isDevBuild()));
  win.webContents.on('did-finish-load', () => {
    for (const fn of dashboardLoaded) fn(win);
  });
  return track('dashboard', win);
}

/** 좌표 녹화 도구 창 (개발 모드 전용, task-02, DEC-051). 이미 열려 있으면 앞으로 가져온다 */
export function openRecorder(): BrowserWindow | null {
  if (!isDevModeOn()) return null;
  const existing = getWindow('recorder');
  if (existing) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    return existing;
  }
  return track('recorder', new BrowserWindow(recorderWindowOptions(preloadPath(), isDevBuild())));
}

/** 개발 모드가 꺼지면 열려 있던 녹화 도구 창을 닫는다 (DEC-051) */
export function closeRecorder(): void {
  getWindow('recorder')?.close();
}

/** 열려 있는 모든 앱 창 (devMode:changed 알림용) */
export function allWindows(): BrowserWindow[] {
  return (Object.keys(windows) as WindowName[]).map(getWindow).filter((w): w is BrowserWindow => w !== null);
}
