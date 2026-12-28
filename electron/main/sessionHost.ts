// 메인 프로세스의 세션·설정 관리 (SPEC 6장, 7장, task-05).
// 흐름은 src/session/sessionController.pure.ts가 정하고, 여기서는 저장(store)·창 전송·자동 저장 타이머를 붙인다.
import { randomUUID } from 'node:crypto';
import { BrowserWindow } from 'electron';
import { thresholds } from '../../src/config/thresholds';
import { createSessionController, type SessionController } from '../../src/session/sessionController.pure';
import { IPC, type PushChannels } from '../../src/shared/ipc';
import { createStore, type Store } from './store';
import { refreshTray } from './tray';
import { getWindow } from './windows';

let store: Store | null = null;
let controller: SessionController | null = null;
let autosaveTimer: ReturnType<typeof setInterval> | null = null;

function broadcast<C extends keyof PushChannels>(channel: C, payload: PushChannels[C]): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

function sendTo<C extends keyof PushChannels>(name: 'detector' | 'pet', channel: C, payload: PushChannels[C]): void {
  const win = getWindow(name);
  if (win && !win.webContents.isDestroyed()) win.webContents.send(channel, payload);
}

/** 앱 시작 때 한 번: 오래된 기록 정리·미종료 세션 닫기 후 설정을 읽는다 */
export function initSessionHost(userDataDir: string): SessionController {
  store = createStore(userDataDir);
  store.startup(Date.now());
  const s = store;
  controller = createSessionController({
    now: () => Date.now(),
    newId: () => randomUUID(),
    settings: s.readSettings(),
    saveSettings: (v) => s.writeSettings(v),
    saveSession: (v) => s.saveSession(v),
    emitState: (v) => {
      broadcast(IPC.sessionState, v);
      // 트레이 아이콘·툴팁·메뉴 (task-12)
      refreshTray();
    },
    emitSettings: (v) => broadcast(IPC.settingsChanged, v),
    control: (v) => sendTo('detector', IPC.detectorControl, v),
    petAlert: (v) => sendTo('pet', IPC.petAlert, v),
  });
  // 진행 중 세션은 session.autosaveMs마다 저장 (바뀐 것이 있을 때만)
  autosaveTimer = setInterval(() => controller?.autosave(), thresholds.session.autosaveMs);
  return controller;
}

export function getSessionController(): SessionController {
  if (!controller) throw new Error('session host not initialized');
  return controller;
}

export function getStore(): Store {
  if (!store) throw new Error('session host not initialized');
  return store;
}

/** 앱 종료(before-quit): 진행 중 세션을 정지 처리하고 저장한다 (DEC-024) */
export function shutdownSessionHost(): void {
  if (autosaveTimer) clearInterval(autosaveTimer);
  autosaveTimer = null;
  controller?.stop();
}
