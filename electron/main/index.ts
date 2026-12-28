// 앱 시작: 창 3개 중 감지 창과 펫 창을 만들고, 대시보드는 펫 클릭 때 연다 (SPEC 8장).
// task-05: 설정·세션 저장(userData JSON), 첫 실행이면 대시보드 자동 열기(firstRunDone), 감지는 자동으로 시작하지 않는다(DEC-024),
// 앱 종료(before-quit) 때 진행 중 세션을 정지 처리하고 저장한다.
// task-12: 시스템 트레이(감지 시작/정지·대시보드·펫 보이기·종료). 대시보드 X는 창만 닫고 앱은 펫·감지 창으로 계속 돈다.
import { app, session } from 'electron';
import { registerIpc } from './ipc';
import { installNetGuard } from './netGuard';
import { initSessionHost, shutdownSessionHost } from './sessionHost';
import { initDevMode } from './devMode';
import { createTray, destroyTray } from './tray';
import { createDetectorWindow, createPetWindow, disposePetWindowTimers, openDashboard } from './windows';

// SPEC 1.1, DEC-051: 개발 실행(devBuild)은 실행 동안 고정. 개발 모드(스위치)는 기본 꺼짐이고 저장하지 않는다
const devBuild = !app.isPackaged || process.argv.includes('--dev');
initDevMode(devBuild);

// e2e가 사용자의 실제 기록을 건드리지 않게 userData를 임시 폴더로 바꾼다(ready 전에 정해야 한다).
// 설치본(app.isPackaged)에서는 환경변수를 무시한다: 외부에서 기록 위치를 바꾸지 못하게 한다.
const userDataOverride = app.isPackaged ? undefined : process.env['BHD_USER_DATA_DIR'];
if (userDataOverride) app.setPath('userData', userDataOverride);

// 외부 네트워크 차단 (DEC-035): 새로 만들어지는 모든 세션과 기본 세션
const devOrigin = process.env['ELECTRON_RENDERER_URL'] ?? null;
app.on('session-created', (s) => installNetGuard(s, devOrigin, devBuild));

void app.whenReady().then(() => {
  installNetGuard(session.defaultSession, devOrigin, devBuild);
  const controller = initSessionHost(app.getPath('userData'));
  registerIpc();
  createDetectorWindow();
  createPetWindow(controller.getSettings().petPosition, controller.getSettings());
  // 시스템 트레이 (task-12, SPEC 14.1): 창 생성 다음에 하나
  createTray();
  // 첫 실행이면 대시보드를 자동으로 연다 (SPEC 8.3)
  if (!controller.getSettings().firstRunDone) {
    openDashboard();
    controller.setSettings({ firstRunDone: true });
  }
});

app.on('before-quit', () => {
  // 돌아다니기 타이머 등 펫 창 타이머 정리 (task-11)
  disposePetWindowTimers();
  shutdownSessionHost();
  destroyTray();
});

app.on('window-all-closed', () => {
  app.quit();
});
