// contextBridge로 채널마다 타입이 있는 함수만 노출한다 (SPEC 6장). 임의 채널 send는 노출하지 않는다.
// dev(녹화 도구)는 개발 모드일 때만 노출한다. 메인도 개발 모드가 아니면 해당 핸들러를 등록하지 않는다.
import { contextBridge, ipcRenderer } from 'electron';
import type { Api, DevApi } from '../../src/shared/api';
import { DEV_ARG, IPC, type DetectorStatusPayload, type SaveFixtureResult } from '../../src/shared/ipc';
import type { Fixture } from '../../src/shared/types';

const isDev = process.argv.includes(DEV_ARG);

const dev: DevApi = {
  openRecorder() {
    ipcRenderer.send(IPC.devOpenRecorder);
  },
  saveFixture(fixture: Fixture): Promise<SaveFixtureResult> {
    return ipcRenderer.invoke(IPC.devSaveFixture, fixture) as Promise<SaveFixtureResult>;
  },
};

const api: Api = {
  kind: 'electron',
  isDev,
  pet: {
    click() {
      ipcRenderer.send(IPC.petClick);
    },
  },
  detector: {
    status(payload: DetectorStatusPayload) {
      ipcRenderer.send(IPC.detectorStatus, payload);
    },
  },
  ...(isDev ? { dev } : {}),
};

contextBridge.exposeInMainWorld('api', api);
