// contextBridge로 채널마다 타입이 있는 함수만 노출한다 (SPEC 6장). 임의 채널 send는 노출하지 않는다.
// dev(녹화 도구, "아니에요")와 devMode.set은 개발 실행(devBuild)일 때만 노출한다. 메인도 개발 실행이 아니면 dev 핸들러를 등록하지 않고,
// 개발 실행이어도 개발 모드(스위치)가 꺼져 있으면 실제 동작을 막는다 (SPEC 1.1, 6장, DEC-051).
// task-06 검수 반영: pet.onLayout(DEC-050, 마지막 값을 기억해 늦게 구독해도 받는다), devBuild(이전 isDev), devMode.get|set|onChanged.
// lesson 004: pet.initialPlacement(메인이 PLACEMENT_ARG로 넘긴 복원 방향, 첫 렌더용), pet.layoutApplied.
// task-05: settings, session, detector.event|alert|onControl, records.clear.
// task-06: pet.drag|mouseRegion|onAlert, detector.faceNotice, faceNotice.onChanged, report.get, dev.falsePositive|onSnapshotRequest.
// lesson 007(DEC-055): recorder.get|onChanged, dev.recorderCamera.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { Api, DevApi, Unsubscribe } from '../../src/shared/api';
import {
  DEV_ARG,
  IPC,
  PLACEMENT_ARG,
  type DetectorStatusPayload,
  type FalsePositivePayload,
  type PetGeometryPayload,
  type PetWalkPayload,
  type PetLayoutPayload,
  type PushChannels,
  type RecorderCameraPayload,
  type SaveFixtureResult,
  type SnapshotReplyPayload,
} from '../../src/shared/ipc';
import type { Fixture, PetEffect, PetPlacement } from '../../src/shared/types';

const devBuild = process.argv.includes(DEV_ARG);
// 펫 창만 받는 인자. 없으면(다른 창) above
const initialPlacement: PetPlacement = process.argv.includes(`${PLACEMENT_ARG}below`) ? 'below' : 'above';

/** 메인 → 렌더러 채널 구독 (정해진 채널만) */
function subscribe<C extends keyof PushChannels>(channel: C, cb: (payload: PushChannels[C]) => void): Unsubscribe {
  const listener = (_event: IpcRendererEvent, payload: PushChannels[C]) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

// pet:layout: 메인은 펫 창 로드 때(did-finish-load) 한 번 보낸다. React가 구독하기 전에 올 수 있어서 마지막 값을 기억한다
let lastLayout: PetLayoutPayload | null = null;
ipcRenderer.on(IPC.petLayout, (_event, payload: PetLayoutPayload) => {
  lastLayout = payload;
});

// pet:effect (task-09): 메인이 로드 때 보낸 값이 React 구독보다 먼저 올 수 있어서 마지막 값을 기억한다
let lastEffect: PetEffect | null = null;
ipcRenderer.on(IPC.petEffect, (_event, payload: PetEffect) => {
  lastEffect = payload;
});

// pet:geometry (task-11): 로드 때 메인이 pet:layout보다 먼저 보낸다. React 구독보다 먼저 올 수 있어서 마지막 값을 기억한다
let lastGeometry: PetGeometryPayload | null = null;
ipcRenderer.on(IPC.petGeometry, (_event, payload: PetGeometryPayload) => {
  lastGeometry = payload;
});

// pet:walk (DEC-070): 로드 때 메인이 보낸 값이 React 구독보다 먼저 올 수 있어서 마지막 값을 기억한다
let lastWalk: PetWalkPayload | null = null;
ipcRenderer.on(IPC.petWalk, (_event, payload: PetWalkPayload) => {
  lastWalk = payload;
});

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
  recorderCamera(inUse: boolean): Promise<RecorderCameraPayload> {
    return ipcRenderer.invoke(IPC.devRecorderCamera, { inUse }) as Promise<RecorderCameraPayload>;
  },
};

const api: Api = {
  kind: 'electron',
  devBuild,
  devMode: {
    get: () => ipcRenderer.invoke(IPC.devModeGet) as Promise<boolean>,
    onChanged: (cb) => subscribe(IPC.devModeChanged, cb),
    ...(devBuild ? { set: (on: boolean) => ipcRenderer.invoke(IPC.devModeSet, on) as Promise<boolean> } : {}),
  },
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
    onLayout(cb) {
      if (lastLayout) cb(lastLayout);
      return subscribe(IPC.petLayout, cb);
    },
    initialPlacement,
    layoutApplied(payload) {
      ipcRenderer.send(IPC.petLayoutApplied, payload);
    },
    onEffect(cb) {
      if (lastEffect) cb(lastEffect);
      return subscribe(IPC.petEffect, cb);
    },
    onGeometry(cb) {
      if (lastGeometry) cb(lastGeometry);
      return subscribe(IPC.petGeometry, cb);
    },
    onWalk(cb) {
      if (lastWalk) cb(lastWalk);
      return subscribe(IPC.petWalk, cb);
    },
    busy(payload) {
      ipcRenderer.send(IPC.petBusy, payload);
    },
    previewScale(scale) {
      ipcRenderer.send(IPC.petPreviewScale, { scale });
    },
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
  recorder: {
    get: () => ipcRenderer.invoke(IPC.recorderGet) as ReturnType<Api['recorder']['get']>,
    onChanged: (cb) => subscribe(IPC.recorderCamera, cb),
  },
  ...(devBuild ? { dev } : {}),
};

contextBridge.exposeInMainWorld('api', api);
