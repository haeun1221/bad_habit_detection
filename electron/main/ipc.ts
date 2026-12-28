// IPC 핸들러 등록 (SPEC 6장).
// task-01: pet:click. task-02: detector:status(마지막 값 보관), 개발 모드 전용 dev:openRecorder, dev:saveFixture(녹화 도구).
// task-05: settings:get|set, session:start|stop|get, detector:status|event|alert → 세션 흐름(sessionHost), records:clear.
// task-06: pet:drag|mouseRegion, detector:faceNotice(→ 대시보드), report:get, 개발 모드 dev:falsePositive(+ dev:snapshot 요청·응답).
// task-06 검수 반영(DEC-051): devMode:get|set|changed. dev 핸들러 등록은 개발 실행(isDevBuild) 기준, 실제 동작은 개발 모드(isDevModeOn) 기준.
//   개발 모드가 꺼지면 녹화 도구 창을 닫는다.
// lesson 004: pet:layoutApplied(펫 창에서 온 것만) → 최신 seq면 펫 창을 다시 보인다.
// lesson 007(DEC-055): 녹화 도구 카메라 사용 상태(recorderGate). dev:recorderCamera(녹화 창에서 온 것만) → 시작이면 진행 중 감지 세션 정지,
//   그동안 session:start 거부. 녹화 창이 닫히면(알림 없이 닫혀도, 개발 모드 꺼짐 포함) 사용 끝. 상태는 recorder:get|camera로 알린다.
import { app, ipcMain, nativeTheme, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { buildFalsePositiveFixture } from '../../src/dev/falsePositive';
import { addLocalDays, rangeBounds, startOfLocalDay } from '../../src/report/index';
import { createRecorderGate, type RecorderGate } from '../../src/session/recorderGate.pure';
import { withCurrentSession } from '../../src/session/sessionRecord.pure';
import { resolvePetEffect } from '../../src/shared/petEffect';
import { IPC, type DetectorStatusPayload, type InvokeChannels, type PushChannels, type SendChannels } from '../../src/shared/ipc';
import type { FaceNoticeReason, Frame, Session, Settings } from '../../src/shared/types';
import { getDevModeState, isDevBuild, isDevModeOn, rejectUnlessDevMode } from './devMode';
import { saveFalsePositiveFixture, saveRecordedFixture } from './fixtureStore';
import { getSessionController, getStore } from './sessionHost';
import { localDateKey } from './store';
import { refreshTray } from './tray';
import {
  allWindows,
  closeRecorder,
  getWindow,
  movePet,
  onDashboardLoaded,
  onPetLoaded,
  onRecorderClosed,
  openDashboard,
  openRecorder,
  petLayoutApplied,
  setPetBusy,
  setPetInteractive,
  setPetMotion,
  setPetScale,
  type WindowName,
} from './windows';

function onSend<C extends keyof SendChannels>(
  channel: C,
  handler: (event: IpcMainEvent, payload: SendChannels[C]) => void,
): void {
  ipcMain.on(channel, (event, payload: SendChannels[C]) => handler(event, payload));
}

function onInvoke<C extends keyof InvokeChannels>(
  channel: C,
  handler: (event: IpcMainInvokeEvent, payload: InvokeChannels[C]['req']) => Promise<InvokeChannels[C]['res']>,
): void {
  ipcMain.handle(channel, (event, payload: InvokeChannels[C]['req']) => handler(event, payload));
}

let lastDetectorStatus: DetectorStatusPayload | null = null;
let lastFaceNotice: FaceNoticeReason | null = null;
let recorderGate: RecorderGate | null = null;

/** 녹화 도구 카메라 사용 상태 (DEC-055). registerIpc 전에는 만들지 않는다 */
function getRecorderGate(): RecorderGate {
  recorderGate ??= createRecorderGate({
    isSessionActive: () => getSessionController().current() !== null,
    stopSession: () => getSessionController().stop(),
    emit: (state) => {
      for (const win of allWindows()) {
        if (!win.webContents.isDestroyed()) win.webContents.send(IPC.recorderCamera, state);
      }
      // 트레이 "감지 시작" 활성 여부 (task-12)
      refreshTray();
    },
  });
  return recorderGate;
}

/** 감지 시작을 받아도 되는지 (녹화 도구가 카메라를 쓰는 동안 false, DEC-055) */
export function canStartSessionNow(): boolean {
  return getRecorderGate().canStartSession();
}

/** 감지 시작 (대시보드 session:start·트레이 메뉴 공통, task-12) */
export function startSessionFromUi(): boolean {
  return canStartSessionNow() ? getSessionController().start() : false;
}

/** 감지 정지 (대시보드 session:stop·트레이 메뉴 공통, task-12) */
export function stopSessionFromUi(): void {
  getSessionController().stop();
}

function sendTo<C extends keyof PushChannels>(name: WindowName, channel: C, payload: PushChannels[C]): void {
  const win = getWindow(name);
  if (win && !win.webContents.isDestroyed()) win.webContents.send(channel, payload);
}

/** report:get — 기간에 시작한 세션: 날짜 파일(로컬 날짜)들 + 진행 중 세션(저장 전 열린 이벤트 포함) */
function sessionsFor(range: InvokeChannels['report:get']['req']['range']): Session[] {
  const now = Date.now();
  const store = getStore();
  const stored: Session[] = [];
  for (let day = startOfLocalDay(rangeBounds(range, now).from); day <= now; day = addLocalDays(day, 1)) {
    stored.push(...store.readSessionsOn(localDateKey(day)));
  }
  const { from } = rangeBounds(range, now);
  return withCurrentSession(stored, getSessionController().current()).filter((s) => s.startedAt >= from);
}

// dev:snapshot 요청·응답 (메인 → 감지 창 → 메인). 감지 창이 없으면 빈 배열
let snapshotSeq = 0;
const snapshotWaiters = new Map<number, (frames: Frame[]) => void>();

function requestSnapshot(): Promise<Frame[]> {
  // 개발 모드가 꺼져 있으면 요청하지 않는다 (SPEC 6장)
  if (!isDevModeOn()) return Promise.resolve([]);
  const detector = getWindow('detector');
  if (!detector || detector.webContents.isDestroyed()) return Promise.resolve([]);
  const requestId = ++snapshotSeq;
  return new Promise((resolve) => {
    const done = (frames: Frame[]) => {
      snapshotWaiters.delete(requestId);
      detector.webContents.removeListener('destroyed', onGone);
      resolve(frames);
    };
    const onGone = () => done([]);
    snapshotWaiters.set(requestId, done);
    detector.webContents.once('destroyed', onGone);
    detector.webContents.send(IPC.devSnapshot, { requestId });
  });
}

function isFrom(event: IpcMainEvent | IpcMainInvokeEvent, ...names: WindowName[]): boolean {
  return names.some((n) => event.sender === getWindow(n)?.webContents);
}

/** 감지 창이 마지막으로 보낸 상태 */
export function getLastDetectorStatus(): DetectorStatusPayload | null {
  return lastDetectorStatus;
}

/** 펫 배경 효과 (task-09, SPEC 8.2.1): settings.petEffect + OS 다크 여부 → 펫 창 */
function sendPetEffect(): void {
  sendTo('pet', IPC.petEffect, resolvePetEffect(getSessionController().getSettings().petEffect, nativeTheme.shouldUseDarkColors));
}

/**
 * 펫 설정 반영 (task-11, DEC-069): 배율이 바뀌면 창 크기·위치를 다시 정하고, 움직임이 바뀌면 타이머를 켜고 끈다.
 * 배율 변경으로 옮긴 위치와 돌아다니기 → 가만히 때 멈춘 자리는 한 번 저장한다(걷는 틱마다 저장하지 않는다).
 */
function applyPetSettings(patch: Partial<Settings> | undefined, next: Settings): Settings {
  if (!patch || typeof patch !== 'object') return next;
  let position: Settings['petPosition'] = null;
  if ('petScale' in patch) position = setPetScale(next.petScale) ?? position;
  if ('petMotion' in patch) position = setPetMotion(next.petMotion === 'wander' ? 'wander' : 'still') ?? position;
  return position ? getSessionController().setSettings({ petPosition: position }) : next;
}

export function registerIpc(): void {
  // 펫 배경 효과: 펫 창 로드 때, 설정 변경 때(아래 settings:set), OS 테마 변경 때(자동이면 바로 반영)
  onPetLoaded(() => sendPetEffect());
  nativeTheme.on('updated', sendPetEffect);

  onSend(IPC.petClick, (event) => {
    // 펫 창에서 온 요청만 받는다
    if (event.sender !== getWindow('pet')?.webContents) return;
    openDashboard();
  });

  onSend(IPC.detectorStatus, (event, payload) => {
    if (event.sender !== getWindow('detector')?.webContents) return;
    lastDetectorStatus = payload;
    getSessionController().onDetectorStatus(payload);
  });

  // ---- task-05: 설정·세션 ----
  // 설정 읽기는 모든 앱 창, 쓰기는 대시보드·펫(펫 위치는 task-06)
  onInvoke(IPC.settingsGet, async () => getSessionController().getSettings());
  onInvoke(IPC.settingsSet, async (event, patch) => {
    if (!isFrom(event, 'dashboard', 'pet')) return getSessionController().getSettings();
    const next = getSessionController().setSettings(patch);
    sendPetEffect();
    return applyPetSettings(patch, next);
  });
  // 크기 슬라이더 미리보기 (task-11): 저장하지 않고 펫 창에만 바로 반영한다. 대시보드에서 온 것만
  onSend(IPC.petPreviewScale, (event, payload) => {
    if (!isFrom(event, 'dashboard')) return;
    setPetScale(payload?.scale);
  });
  // 말풍선 표시 중이면 돌아다니기를 멈춘다 (task-11). 펫 창에서 온 것만
  onSend(IPC.petBusy, (event, payload) => {
    if (!isFrom(event, 'pet')) return;
    setPetBusy(payload?.balloon === true);
  });

  // DEC-055: 녹화 도구가 카메라를 쓰는 동안에는 시작하지 않는다. 트레이 메뉴도 같은 함수를 쓴다 (task-12)
  onInvoke(IPC.sessionStart, async (event) => (isFrom(event, 'dashboard') ? startSessionFromUi() : false));
  onInvoke(IPC.sessionStop, async (event) => {
    if (isFrom(event, 'dashboard')) stopSessionFromUi();
  });
  onInvoke(IPC.sessionGet, async () => getSessionController().getState());
  onInvoke(IPC.recorderGet, async () => getRecorderGate().get());
  // 녹화 창이 닫히면 카메라 사용 끝 (창이 알리지 못한 경우, devMode 꺼짐으로 닫힌 경우 포함). 감지는 다시 켜지 않는다
  onRecorderClosed(() => getRecorderGate().cameraEnd());

  onSend(IPC.detectorEvent, (event, payload) => {
    if (!isFrom(event, 'detector')) return;
    getSessionController().onDetectorEvent(payload);
  });
  onSend(IPC.detectorAlert, (event, payload) => {
    if (isFrom(event, 'detector')) {
      getSessionController().onDetectorAlert(payload);
      return;
    }
    // lesson 009(DEC-070): 녹화 도구가 확정한 습관도 펫에 알린다. 세션 기록 없이 알림만.
    // 녹화 창에서 온 것만, 개발 모드가 켜져 있고 녹화 도구가 카메라를 쓰는 중일 때만
    if (isFrom(event, 'recorder') && isDevModeOn() && getRecorderGate().get().inUse) sendTo('pet', IPC.petAlert, payload);
  });

  // 기록 전체 삭제 (FR-19). 버튼은 대시보드(task-06)
  onInvoke(IPC.recordsClear, async (event) => {
    if (!isFrom(event, 'dashboard')) return;
    getStore().clearSessions();
    getSessionController().clearEvents();
  });

  // ---- task-06: 펫 창 ----
  onSend(IPC.petMouseRegion, (event, payload) => {
    if (!isFrom(event, 'pet')) return;
    setPetInteractive(payload.interactive === true);
  });
  // 펫이 pet:layout의 배치를 그렸다 (lesson 004). 펫 창이 보낸 것만 받는다
  onSend(IPC.petLayoutApplied, (event, payload) => {
    if (!isFrom(event, 'pet')) return;
    petLayoutApplied(payload);
  });
  onSend(IPC.petDrag, (event, payload) => {
    if (!isFrom(event, 'pet')) return;
    const saved = movePet(payload);
    // 드래그 끝: 위치 저장 (다음 실행에서 복원)
    if (saved) getSessionController().setSettings({ petPosition: saved });
  });

  // 얼굴 미인식 안내: 감지 창 → 메인 → 대시보드. 대시보드를 나중에 열면 마지막 값을 한 번 보낸다
  onSend(IPC.detectorFaceNotice, (event, reason) => {
    if (!isFrom(event, 'detector')) return;
    lastFaceNotice = reason ?? null;
    sendTo('dashboard', IPC.detectorFaceNotice, lastFaceNotice);
  });
  onDashboardLoaded((win) => win.webContents.send(IPC.detectorFaceNotice, lastFaceNotice));

  // 리포트 원본 (대시보드)
  onInvoke(IPC.reportGet, async (event, payload) => {
    if (!isFrom(event, 'dashboard')) return [];
    return sessionsFor(payload?.range === '7d' ? '7d' : 'today');
  });

  // ---- 개발 모드 스위치 (DEC-051): 상태는 메인이 들고 모든 창에 알린다 ----
  const devMode = getDevModeState();
  onInvoke(IPC.devModeGet, async () => devMode.get());
  onInvoke(IPC.devModeSet, async (event, on) => (isFrom(event, 'dashboard') ? devMode.set(on === true) : devMode.get()));
  devMode.onChange((on) => {
    if (!on) closeRecorder();
    for (const win of allWindows()) {
      if (!win.webContents.isDestroyed()) win.webContents.send(IPC.devModeChanged, on);
    }
  });

  // 개발 실행이 아니면(설치본) 개발 채널(녹화 도구, "아니에요")을 아예 등록하지 않는다
  if (!isDevBuild()) return;

  // 개발 모드 "아니에요" (DEC-021, DEC-030): 오탐 표시 → 감지 창 링 버퍼 3초 → tests/fixtures/false-positives/에 저장.
  // 개발 모드가 꺼져 있으면 오탐 표시·저장 없이 notDev
  onInvoke(IPC.devFalsePositive, async (event, payload) => {
    if (!isFrom(event, 'pet')) return { ok: false, error: 'notDev' };
    const rejected = rejectUnlessDevMode(isDevModeOn());
    if (rejected) return rejected;
    getSessionController().markFalsePositive(payload.eventId);
    const frames = await requestSnapshot();
    const fixture = buildFalsePositiveFixture({ habit: payload.habit, eventId: payload.eventId, frames, now: Date.now() });
    const result = await saveFalsePositiveFixture(app.getAppPath(), fixture);
    console.info('[dev:falsePositive]', JSON.stringify(result));
    return result;
  });
  onSend(IPC.devSnapshot, (event, payload) => {
    if (!isFrom(event, 'detector')) return;
    snapshotWaiters.get(payload.requestId)?.(Array.isArray(payload.frames) ? payload.frames : []);
  });

  onSend(IPC.devOpenRecorder, (event) => {
    if (event.sender !== getWindow('dashboard')?.webContents) return;
    // 개발 모드가 꺼져 있으면 무시 (openRecorder 안에서도 확인한다)
    if (!isDevModeOn()) return;
    openRecorder();
  });

  // 녹화 도구 카메라·모델 시작/끔 (DEC-055). 녹화 창에서 온 것만. 개발 모드가 꺼져 있으면 시작은 받지 않는다(끔은 받는다)
  onInvoke(IPC.devRecorderCamera, async (event, payload) => {
    const gate = getRecorderGate();
    if (!isFrom(event, 'recorder')) return gate.get();
    if (payload?.inUse === true) return isDevModeOn() ? gate.cameraStart() : gate.get();
    return gate.cameraEnd();
  });

  onInvoke(IPC.devSaveFixture, async (event, fixture) => {
    if (event.sender !== getWindow('recorder')?.webContents) return { ok: false, error: 'notDev' };
    const rejected = rejectUnlessDevMode(isDevModeOn());
    if (rejected) return rejected;
    // 개발 실행(electron-vite dev / electron .)에서 getAppPath()는 package.json이 있는 프로젝트 루트다
    return saveRecordedFixture(app.getAppPath(), fixture);
  });
}
