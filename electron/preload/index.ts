// contextBridge로 채널마다 타입이 있는 함수만 노출한다 (SPEC 6장). 임의 채널 send는 노출하지 않는다.
import { contextBridge, ipcRenderer } from 'electron';
import type { Api } from '../../src/shared/api';
import { DEV_ARG, IPC } from '../../src/shared/ipc';

const api: Api = {
  kind: 'electron',
  isDev: process.argv.includes(DEV_ARG),
  pet: {
    click() {
      ipcRenderer.send(IPC.petClick);
    },
  },
};

contextBridge.exposeInMainWorld('api', api);
