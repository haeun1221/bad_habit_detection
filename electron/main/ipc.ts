// IPC 핸들러 등록 (SPEC 6장).
// task-01: pet:click. task-02: detector:status(마지막 값 보관, 세션 상태 전달은 task-05),
// 개발 모드 전용 dev:openRecorder, dev:saveFixture(녹화 도구).
import { app, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { IPC, type DetectorStatusPayload, type InvokeChannels, type SendChannels } from '../../src/shared/ipc';
import { saveRecordedFixture } from './fixtureStore';
import { getWindow, isDevMode, openDashboard, openRecorder } from './windows';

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

/** 감지 창이 마지막으로 보낸 상태 (task-05에서 session:state로 전달) */
export function getLastDetectorStatus(): DetectorStatusPayload | null {
  return lastDetectorStatus;
}

export function registerIpc(): void {
  onSend(IPC.petClick, (event) => {
    // 펫 창에서 온 요청만 받는다
    if (event.sender !== getWindow('pet')?.webContents) return;
    openDashboard();
  });

  onSend(IPC.detectorStatus, (event, payload) => {
    if (event.sender !== getWindow('detector')?.webContents) return;
    lastDetectorStatus = payload;
  });

  // 개발 모드가 아니면 녹화 도구 채널을 아예 등록하지 않는다
  if (!isDevMode()) return;

  onSend(IPC.devOpenRecorder, (event) => {
    if (event.sender !== getWindow('dashboard')?.webContents) return;
    openRecorder();
  });

  onInvoke(IPC.devSaveFixture, async (event, fixture) => {
    if (event.sender !== getWindow('recorder')?.webContents) return { ok: false, error: 'notDev' };
    // 개발 실행(electron-vite dev / electron .)에서 getAppPath()는 package.json이 있는 프로젝트 루트다
    return saveRecordedFixture(app.getAppPath(), fixture);
  });
}
