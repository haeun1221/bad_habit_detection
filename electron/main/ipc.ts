// IPC 핸들러 등록 (SPEC 6장). task-01: pet:click만.
import { ipcMain, type IpcMainEvent } from 'electron';
import { IPC, type SendChannels } from '../../src/shared/ipc';
import { getWindow, openDashboard } from './windows';

function onSend<C extends keyof SendChannels>(
  channel: C,
  handler: (event: IpcMainEvent, payload: SendChannels[C]) => void,
): void {
  ipcMain.on(channel, (event, payload: SendChannels[C]) => handler(event, payload));
}

export function registerIpc(): void {
  onSend(IPC.petClick, (event) => {
    // 펫 창에서 온 요청만 받는다
    if (event.sender !== getWindow('pet')?.webContents) return;
    openDashboard();
  });
}
