// 앱 시작: 창 3개 중 감지 창과 펫 창을 만들고, 대시보드는 펫 클릭 때 연다 (SPEC 8장).
// 첫 실행 자동 열기(firstRunDone)는 설정 저장과 함께 task-05에서 추가한다.
import { app } from 'electron';
import { registerIpc } from './ipc';
import { createDetectorWindow, createPetWindow, setDevMode } from './windows';

// SPEC 1.1
const isDev = !app.isPackaged || process.argv.includes('--dev');
setDevMode(isDev);

void app.whenReady().then(() => {
  registerIpc();
  createDetectorWindow();
  createPetWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});
