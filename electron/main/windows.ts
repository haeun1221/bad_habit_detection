// 창 3개 생성과 관리 (DEC-002, SPEC 8장)
// task-06: 펫 창 위치 복원(화면 밖이면 기본 위치), 클릭 통과(setIgnoreMouseEvents forward), 드래그 이동(workArea 제한).
// task-06 검수 반영: 펫 위치는 펫 영역 왼쪽 위 기준, 말풍선 방향(above/below)을 정해 pet:layout으로 알린다(DEC-050).
//   개발 실행 여부는 devMode.ts의 isDevBuild(), 녹화 도구는 개발 모드(isDevModeOn)일 때만 연다(DEC-051).
// lesson 004: 창 위치와 창 안 배치는 숨긴 채(opacity 0) 함께 바꾼다. 방향이 바뀌거나 펫 페이지가 로드되면
//   setOpacity(0) → (setContentBounds) → pet:layout { placement, seq } → 펫이 그린 뒤 pet:layoutApplied { seq } → 최신 seq면 setOpacity(1).
//   답이 없으면 thresholds.pet.layoutRevealTimeoutMs 뒤 강제로 보인다. seq 처리는 petLayoutGate(순수).
import { join } from 'node:path';
import { BrowserWindow, screen, type Rectangle } from 'electron';
import { thresholds } from '../../src/config/thresholds';
import { IPC, type PetDragPayload, type PetLayoutAppliedPayload } from '../../src/shared/ipc';
import { BASE_PET_GEOMETRY, normalizePetScale, petGeometry, type PetGeometry } from '../../src/shared/petGeometry';
import { nextWander, startWander, wanderDt, type WanderBounds, type WanderState } from '../../src/shared/petWander';
import type { PetMotion, PetPlacement, Settings } from '../../src/shared/types';
import { isDevBuild, isDevModeOn } from './devMode';
import { refreshTray } from './tray';
import { beginLayout, initialGate, layoutApplied, layoutTimeout, type GateStep, type LayoutGate } from './petLayoutGate';
import { dragPosition, petFromWindow, rescalePet, restorePosition, type Point } from './petPlacement';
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
/** 배치 handshake 상태 (lesson 004) */
let petGate: LayoutGate = initialGate();
let petRevealTimer: ReturnType<typeof setTimeout> | null = null;
/** 트레이 "펫 보이기" (task-12, SPEC 14.4). 메모리만, 다음 실행은 보임 */
let petVisible = true;
/** 지금 펫 배율과 기하 (task-11, DEC-069) */
let petScale: number = thresholds.pet.scale.default;
let petGeo: PetGeometry = BASE_PET_GEOMETRY;

/** 배치 handshake 순서 로그 한 줄 (개발 실행에서만 남긴다. e2e가 app.evaluate로 globalThis에서 읽는다, lesson 004) */
export interface PetLayoutLogEntry {
  type: 'hide' | 'bounds' | 'send' | 'applied' | 'ignored' | 'show';
  seq: number;
  /** hide·send: 메인의 새 방향, applied: 펫이 그린 data-placement */
  placement?: PetPlacement;
  /** hide·show 직후 창 getOpacity() */
  opacity?: number;
  /** show: 펫의 답(applied)인지 안전장치(timeout)인지 */
  by?: 'applied' | 'timeout';
}

interface PetLayoutLogHolder {
  __bhdPetLayoutLog?: PetLayoutLogEntry[];
}

function logPetLayout(entry: PetLayoutLogEntry): void {
  if (!isDevBuild()) return;
  const holder = globalThis as PetLayoutLogHolder;
  (holder.__bhdPetLayoutLog ??= []).push(entry);
}

function clearPetRevealTimer(): void {
  if (petRevealTimer !== null) clearTimeout(petRevealTimer);
  petRevealTimer = null;
}

function revealPet(step: GateStep, seq: number, by: 'applied' | 'timeout'): void {
  petGate = step.gate;
  if (!step.reveal) return;
  clearPetRevealTimer();
  const win = getWindow('pet');
  if (!win) return;
  // task-12: 트레이에서 펫을 숨긴 동안에는 handshake가 끝나도 보이지 않는다(보일 때 handshake를 다시 한다)
  if (!petVisible) return;
  win.setOpacity(1);
  logPetLayout({ type: 'show', seq, by, opacity: win.getOpacity() });
}

/**
 * 펫 창을 숨긴 채 (창 위치를 옮기고) 지금 방향을 새 seq로 보낸다. 펫이 그 seq를 그렸다고 답하면 다시 보인다 (lesson 004).
 * 숨김 중에 다시 불리면 새 seq만 기다린다(타이머도 새로).
 */
function hidePetAndSendLayout(win: BrowserWindow, bounds?: Rectangle): void {
  petGate = beginLayout(petGate);
  const seq = petGate.seq;
  win.setOpacity(0);
  logPetLayout({ type: 'hide', seq, placement: petPlacement, opacity: win.getOpacity() });
  if (bounds) {
    win.setContentBounds(bounds);
    logPetLayout({ type: 'bounds', seq });
  }
  if (!win.webContents.isDestroyed()) win.webContents.send(IPC.petLayout, { placement: petPlacement, seq });
  logPetLayout({ type: 'send', seq, placement: petPlacement });
  clearPetRevealTimer();
  petRevealTimer = setTimeout(() => {
    petRevealTimer = null;
    revealPet(layoutTimeout(petGate, seq), seq, 'timeout');
  }, thresholds.pet.layoutRevealTimeoutMs);
}

/** pet:layoutApplied — 최신 seq의 답이면 펫 창을 다시 보인다. 오래된 seq는 무시 (lesson 004) */
export function petLayoutApplied(payload: PetLayoutAppliedPayload): void {
  // 렌더러 값은 믿지 않는다: 숫자가 아니면 어떤 seq와도 같지 않다(무시)
  const seq = typeof payload?.seq === 'number' ? payload.seq : Number.NaN;
  const placement: PetPlacement = payload?.placement === 'below' ? 'below' : 'above';
  logPetLayout({ type: 'applied', seq, placement });
  const step = layoutApplied(petGate, seq);
  if (!step.reveal) logPetLayout({ type: 'ignored', seq });
  revealPet(step, seq, 'applied');
}

/**
 * 펫 창 만들기. 저장 위치(펫 영역 왼쪽 위)의 펫 영역이 어떤 디스플레이 workArea와도 겹치지 않으면 기본 위치(주 디스플레이 오른쪽 아래, above).
 * 겹치면 드래그와 같은 규칙으로 방향을 정하고 workArea 안으로 넣는다. 방향은 펫 창 로드 때마다 pet:layout으로 보낸다.
 * lesson 004: 복원 방향을 명령줄 인자(PLACEMENT_ARG)로 넘겨 첫 렌더부터 그 방향으로 그리고, 창은 opacity 0으로 만들어
 * 로드 때의 handshake(pet:layout → pet:layoutApplied) 뒤에 보인다.
 */
export function createPetWindow(saved: Settings['petPosition'] = null, settings: Partial<Settings> = {}): BrowserWindow {
  petScale = normalizePetScale(settings.petScale);
  petGeo = petGeometry(petScale);
  const size = petGeo.windowDip;
  const displays = screen.getAllDisplays().map((d) => ({ id: d.id, workArea: d.workArea }));
  const placed = restorePosition(saved, displays, petDefaultPosition(screen.getPrimaryDisplay().workArea, petGeo), petGeo);
  petPlacement = placed.placement;
  petGate = initialGate();
  clearPetRevealTimer();
  const win = new BrowserWindow(petWindowOptions(preloadPath(), isDevBuild(), placed.window, petPlacement, petGeo));
  // 페이지를 (다시) 읽을 때마다: 배율 → 숨김 → 지금 방향 보내기 → 그린 뒤 보임 (개발 중 새로고침에서도 옛 방향이 보이지 않게)
  win.webContents.on('did-finish-load', () => {
    sendPetGeometry(win);
    lastWalkKey = '';
    sendPetWalk(wander);
    hidePetAndSendLayout(win);
    for (const fn of petLoaded) fn(win);
  });
  win.on('closed', () => {
    clearPetRevealTimer();
    stopPetWander();
    petBusy = false;
  });
  // Windows 배율(예: 150%)에서 투명·테두리 없음·resizable:false 창이 몇 DIP 크게 만들어진다(Electron 45에서 확인).
  // 만든 뒤 내용 영역 크기를 다시 지정해 펫 기하(배율 1이면 160x320 DIP)로 맞춘다.
  win.setContentSize(size.width, size.height);
  // 기본은 클릭 통과. 펫·말풍선 위에서만 렌더러가 pet:mouseRegion으로 interactive를 켠다 (forward: 마우스 이동은 계속 받는다)
  win.setIgnoreMouseEvents(true, { forward: true });
  track('pet', win);
  setPetMotion(settings.petMotion === 'wander' ? 'wander' : 'still');
  return win;
}

/** pet:geometry — 펫 창이 펫 영역·이미지·그림자를 이 배율로 그린다 (task-11) */
function sendPetGeometry(win: BrowserWindow): void {
  if (!win.webContents.isDestroyed()) win.webContents.send(IPC.petGeometry, { scale: petScale, petAreaDip: petGeo.petAreaDip });
}

/** 지금 창 위치에서 펫 위치와 그 디스플레이 */
function currentPet(win: BrowserWindow): { pet: Point; workArea: Rectangle; displayId: number } {
  const [x = 0, y = 0] = win.getPosition();
  const pet = petFromWindow({ x, y }, petPlacement, petGeo);
  const display = screen.getDisplayMatching({ x, y, ...petGeo.windowDip });
  return { pet, workArea: display.workArea, displayId: display.id };
}

/**
 * 배율 바꾸기 (task-11, DEC-069): 발 위치(펫 영역 아래 가운데)를 고정하고 새 크기로 다시 놓는다(rescalePet).
 * 방향이 바뀌면 배치 handshake, 같으면 setContentBounds만. 바뀐 뒤 실제 펫 위치(저장용)를 돌려준다(같은 배율이면 지금 자리, 펫 창이 없으면 null).
 */
export function setPetScale(scale: unknown): Settings['petPosition'] {
  const next = normalizePetScale(scale);
  const win = getWindow('pet');
  if (next === petScale) {
    // 미리보기로 이미 바뀐 배율을 저장할 때: 지금 자리를 돌려준다
    if (!win) return null;
    const { pet, displayId } = currentPet(win);
    return { ...pet, displayId };
  }
  const from = petGeo;
  petScale = next;
  petGeo = petGeometry(next);
  if (!win) return null;
  const { pet, workArea, displayId } = currentPet(win);
  const placed = rescalePet(pet, from, petGeo, workArea);
  const bounds = { ...placed.window, ...petGeo.windowDip };
  sendPetGeometry(win);
  if (placed.placement !== petPlacement) {
    petPlacement = placed.placement;
    hidePetAndSendLayout(win, bounds);
  } else {
    win.setContentBounds(bounds);
  }
  // 걷는 중이면 새 크기 기준으로 이어 간다
  if (wander) {
    wander = { ...wander, x: placed.window.x };
    wanderPos = { x: placed.window.x, y: placed.window.y };
  }
  return { ...placed.pet, displayId };
}

// ---- 돌아다니기 (task-11, DEC-069): 메인 타이머로 x만 옮긴다. 드래그 중·말풍선 표시 중에는 멈춘다. 걷는 동안 저장하지 않는다 ----
let petMotion: PetMotion = 'still';
let wanderTimer: ReturnType<typeof setInterval> | null = null;
/** 걷기 상태. null이면 다음 틱에 지금 창 위치에서 새로 시작한다(드래그 뒤 포함) */
let wander: WanderState | null = null;
/** 마지막으로 옮긴 펫 창 위치 (정수 DIP). null이면 다음 틱에 창 위치를 읽는다 */
let wanderPos: { x: number; y: number } | null = null;
/** 마지막 틱 시각 (performance.now) */
let wanderTickAt = 0;
/** 펫 창이 알린 말풍선 표시 중 여부 (pet:busy) */
let petBusy = false;

function wanderBounds(workArea: Rectangle): WanderBounds {
  return { minX: workArea.x, maxX: workArea.x + workArea.width - petGeo.windowDip.width };
}

function wanderTick(): void {
  const win = getWindow('pet');
  if (!win) {
    stopPetWander();
    return;
  }
  const now = performance.now();
  if (petDrag || petBusy) {
    wanderTickAt = now;
    return;
  }
  // DEC-070 검수 반영 3: x는 실수로 누적하고, 창은 반올림한 위치가 바뀔 때만 옮긴다.
  // 위치를 매 틱 getPosition으로 다시 읽지 않는다(배율 모니터에서 DIP 반올림이 오가며 떨리지 않게). 시작·드래그 뒤에만 읽는다
  if (!wander || !wanderPos) {
    const [x = 0, y = 0] = win.getPosition();
    wanderPos = { x, y };
  }
  const workArea = screen.getDisplayMatching({ ...wanderPos, ...petGeo.windowDip }).workArea;
  const bounds = wanderBounds(workArea);
  wander = wander ? nextWander(wander, wanderDt(wanderTickAt, now), bounds, Math.random) : startWander(wanderPos.x, bounds, Math.random);
  wanderTickAt = now;
  sendPetWalk(wander);
  const nx = Math.round(wander.x);
  if (nx !== wanderPos.x) {
    wanderPos = { x: nx, y: wanderPos.y };
    win.setContentBounds({ ...wanderPos, ...petGeo.windowDip });
  }
}

function stopPetWander(): void {
  if (wanderTimer !== null) clearInterval(wanderTimer);
  wanderTimer = null;
  wander = null;
  wanderPos = null;
  sendPetWalk(null);
}

/** pet:walk (DEC-070): 걷는 중·방향이 바뀔 때만 펫 창에 알린다(걷기 모션·좌우 반전) */
let lastWalkKey = '';
function sendPetWalk(state: WanderState | null): void {
  const payload = { walking: state?.phase === 'walk', dir: state?.dir ?? -1 } as const;
  const key = `${payload.walking}:${payload.dir}`;
  if (key === lastWalkKey) return;
  const win = getWindow('pet');
  if (!win || win.webContents.isDestroyed()) return;
  lastWalkKey = key;
  win.webContents.send(IPC.petWalk, payload);
}

/** 앱 종료 때 타이머 정리 */
export function disposePetWindowTimers(): void {
  stopPetWander();
  clearPetRevealTimer();
}

/**
 * 움직임 바꾸기 (task-11). wander면 타이머 시작, still이면 멈춤.
 * wander → still이면 멈춘 자리(실제 펫 위치)를 돌려준다(한 번 저장). 그 밖에는 null.
 */
export function setPetMotion(motion: PetMotion): Settings['petPosition'] {
  const prev = petMotion;
  petMotion = motion;
  if (motion === 'wander') {
    startWanderTimer();
    return null;
  }
  stopPetWander();
  const win = getWindow('pet');
  if (prev !== 'wander' || !win) return null;
  const { pet, displayId } = currentPet(win);
  return { ...pet, displayId };
}

/** 돌아다니기 타이머 시작 (펫이 숨겨져 있으면 시작하지 않는다, task-12) */
function startWanderTimer(): void {
  if (wanderTimer === null && petVisible && getWindow('pet')) {
    wander = null;
    wanderTimer = setInterval(wanderTick, thresholds.pet.wander.tickMs);
  }
}

/** 트레이에서 펫이 보이는지 (task-12) */
export function isPetVisible(): boolean {
  return petVisible;
}

/**
 * 트레이 "펫 보이기" (task-12, SPEC 14.4). 숨기면 hide + 돌아다니기 멈춤, 보이면 숨긴 채(opacity 0) 배치 handshake를 다시 하고
 * showInactive(lesson 004: 그린 뒤에 보인다) + 돌아다니기 재개. 바뀌면 트레이를 갱신한다.
 */
export function setPetVisible(on: boolean): void {
  if (on === petVisible) return;
  petVisible = on;
  const win = getWindow('pet');
  if (win) {
    if (on) {
      hidePetAndSendLayout(win);
      win.showInactive();
      if (petMotion === 'wander') startWanderTimer();
    } else {
      stopPetWander();
      win.hide();
    }
  }
  refreshTray();
}

/** pet:busy — 말풍선이 떠 있는 동안 걷지 않는다 */
export function setPetBusy(balloon: boolean): void {
  petBusy = balloon;
}

/** pet:mouseRegion — 펫·말풍선 위면 마우스를 받고, 아니면 뒤 창으로 통과시킨다 */
export function setPetInteractive(interactive: boolean): void {
  getWindow('pet')?.setIgnoreMouseEvents(!interactive, { forward: true });
}

let petDrag: { startPet: Point; startPointer: Point } | null = null;

/**
 * pet:drag — 시작 때 펫 위치(펫 영역 왼쪽 위)와 포인터를 기억하고, 이동·끝마다 placePet으로 방향과 창 위치를 정해
 * 포인터에 가장 가까운 디스플레이의 workArea 안으로 창 전체를 옮긴다. 방향이 바뀌면 숨긴 채 옮기고 pet:layout을 보낸다(lesson 004).
 * 숨김 중의 다른 이동도 그대로 반영한다(창만 움직이고 보이지 않는다).
 * end면 저장할 실제 펫 위치(DIP, 디스플레이 id)를 돌려준다.
 */
export function movePet(payload: PetDragPayload): Settings['petPosition'] {
  const win = getWindow('pet');
  if (!win) return null;
  const pointer = { x: payload.screenX, y: payload.screenY };
  if (payload.phase === 'start') {
    const [x = 0, y = 0] = win.getPosition();
    petDrag = { startPet: petFromWindow({ x, y }, petPlacement, petGeo), startPointer: pointer };
    // 드래그마다 순서 로그를 새로 시작한다 (개발 실행)
    if (isDevBuild()) (globalThis as PetLayoutLogHolder).__bhdPetLayoutLog = [];
    return null;
  }
  if (!petDrag) return null;
  const size = petGeo.windowDip;
  const display = screen.getDisplayNearestPoint({ x: Math.round(pointer.x), y: Math.round(pointer.y) });
  const placed = dragPosition(petDrag.startPet, petDrag.startPointer, pointer, display.workArea, petGeo);
  // 크기까지 함께 지정한다(배율이 있는 Windows에서 위치만 바꾸면 창 크기가 조금씩 달라질 수 있다)
  const bounds = { ...placed.window, ...size };
  if (placed.placement !== petPlacement) {
    // 방향이 바뀌면 숨김 → 이동 → pet:layout (새 위치 + 옛 배치가 보이지 않게, lesson 004)
    petPlacement = placed.placement;
    hidePetAndSendLayout(win, bounds);
  } else {
    win.setContentBounds(bounds);
  }
  if (payload.phase !== 'end') return null;
  petDrag = null;
  // 돌아다니기: 놓은 자리에서 잠깐 멈춘 뒤 이어 간다
  wander = null;
  return { ...placed.pet, displayId: display.id };
}

type PetLoaded = (win: BrowserWindow) => void;
const petLoaded: PetLoaded[] = [];

/** 펫 페이지를 (다시) 읽을 때마다 부른다 (task-09: 펫 배경 효과 보내기) */
export function onPetLoaded(fn: PetLoaded): void {
  petLoaded.push(fn);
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
  const win = new BrowserWindow(dashboardWindowOptions(preloadPath(), isDevBuild(), screen.getPrimaryDisplay().workArea));
  win.webContents.on('did-finish-load', () => {
    for (const fn of dashboardLoaded) fn(win);
  });
  return track('dashboard', win);
}

const recorderClosed: (() => void)[] = [];

/** 녹화 도구 창이 닫힐 때마다 (DEC-055: 창이 알리지 못하고 닫혀도 카메라 사용 끝으로 처리) */
export function onRecorderClosed(fn: () => void): void {
  recorderClosed.push(fn);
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
  const win = new BrowserWindow(recorderWindowOptions(preloadPath(), isDevBuild()));
  win.on('closed', () => {
    for (const fn of recorderClosed) fn();
  });
  return track('recorder', win);
}

/** 개발 모드가 꺼지면 열려 있던 녹화 도구 창을 닫는다 (DEC-051) */
export function closeRecorder(): void {
  getWindow('recorder')?.close();
}

/** 열려 있는 모든 앱 창 (devMode:changed 알림용) */
export function allWindows(): BrowserWindow[] {
  return (Object.keys(windows) as WindowName[]).map(getWindow).filter((w): w is BrowserWindow => w !== null);
}
