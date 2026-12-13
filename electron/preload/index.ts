// contextBridge로 채널마다 타입이 있는 함수만 노출한다 (SPEC 6장). 임의 채널 send는 노출하지 않는다.
// dev(녹화 도구)는 개발 모드일 때만 노출한다. 메인도 개발 모드가 아니면 해당 핸들러를 등록하지 않는다.
// task-05: settings, session, detector.event|alert|onControl, records.clear.
// task-06: pet.drag|mouseRegion|onAlert, detector.faceNotice, faceNotice.onChanged, report.get, dev.falsePositive|onSnapshotRequest.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { Api, DevApi, Unsubscribe } from '../../src/shared/api';
import {
  DEV_ARG,
  IPC,
  type DetectorStatusPayload,
  type FalsePositivePayload,
  type PushChannels,
  type SaveFixtureResult,
  type SnapshotReplyPayload,
} from '../../src/shared/ipc';
import type { Fixture } from '../../src/shared/types';

const isDev = process.argv.includes(DEV_ARG);

/** 메인 → 렌더러 채널 구독 (정해진 채널만) */
function subscribe<C extends keyof PushChannels>(channel: C, cb: (payload: PushChannels[C]) => void): Unsubscribe {
  const listener = (_event: IpcRendererEvent, payload: PushChannels[C]) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const dev: DevApi = {
  openRecorder() {
    ipcRenderer.send(IPC.devOpenRecorder);
  },
  saveFixture(fixture: Fixture): Promise<SaveFixtureResult> {
    return ipcRenderer.invoke(IPC.devSaveFixture, fixture) as Promise<SaveFixtureResult>;
  },
  falsePositive(payload: FalsePositivePayload): Promise<SaveFixtureResult> {
    return ipcRenderer.invoke(IPC.devFalsePositive, payload) as Promise<SaveFixtureResult>;
  },
  onSnapshotRequest(handler) {
    return subscribe(IPC.devSnapshot, ({ requestId }) => {
      const reply: SnapshotReplyPayload = { requestId, frames: handler() };
      ipcRenderer.send(IPC.devSnapshot, reply);
    });
  },
};

const api: Api = {
  kind: 'electron',
  isDev,
  pet: {
    click() {
      ipcRenderer.send(IPC.petClick);
    },
    drag(payload) {
      ipcRenderer.send(IPC.petDrag, payload);
    },
    mouseRegion(payload) {
      ipcRenderer.send(IPC.petMouseRegion, payload);
    },
    onAlert: (cb) => subscribe(IPC.petAlert, cb),
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet) as ReturnType<Api['settings']['get']>,
    set: (patch) => ipcRenderer.invoke(IPC.settingsSet, patch) as ReturnType<Api['settings']['set']>,
    onChanged: (cb) => subscribe(IPC.settingsChanged, cb),
  },
  session: {
    start: () => ipcRenderer.invoke(IPC.sessionStart) as ReturnType<Api['session']['start']>,
    stop: () => ipcRenderer.invoke(IPC.sessionStop) as ReturnType<Api['session']['stop']>,
    get: () => ipcRenderer.invoke(IPC.sessionGet) as ReturnType<Api['session']['get']>,
    onState: (cb) => subscribe(IPC.sessionState, cb),
  },
  detector: {
    status(payload: DetectorStatusPayload) {
      ipcRenderer.send(IPC.detectorStatus, payload);
    },
    event(event) {
      ipcRenderer.send(IPC.detectorEvent, event);
    },
    alert(payload) {
      ipcRenderer.send(IPC.detectorAlert, payload);
    },
    onControl: (cb) => subscribe(IPC.detectorControl, cb),
    faceNotice(reason) {
      ipcRenderer.send(IPC.detectorFaceNotice, reason);
    },
  },
  faceNotice: {
    onChanged: (cb) => subscribe(IPC.detectorFaceNotice, cb),
  },
  report: {
    get: (range) => ipcRenderer.invoke(IPC.reportGet, { range }) as ReturnType<Api['report']['get']>,
  },
  records: {
    clear: () => ipcRenderer.invoke(IPC.recordsClear) as ReturnType<Api['records']['clear']>,
  },
  ...(isDev ? { dev } : {}),
};

contextBridge.exposeInMainWorld('api', api);
