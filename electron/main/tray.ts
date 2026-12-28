// 시스템 트레이 (task-12, SPEC 14장, DEC-071, FR-25): 마리모 아이콘(감지 중 원래 색, 그 밖 회색조), 툴팁, 메뉴.
// 메뉴 모델·툴팁·회색조 변환은 src/shared/trayMenu.ts(순수). 여기서는 Electron Tray·Menu·nativeImage만 붙인다.
// 아이콘: build/icon.png를 electron-vite `?asset` import로 main 번들 출력(out/main/...)에 함께 내보낸다.
//   빌드 결과 코드는 join(__dirname, "<상대 경로>")이고, 설치본은 out/**를 app.asar에 넣으므로 같은 상대 경로로 asar 안에서 읽힌다.
//   asar 안 파일은 Electron이 패치한 fs로 읽어 createFromBuffer로 만든다.
import { readFileSync } from 'node:fs';
import { Menu, Tray, app, nativeImage, type MenuItemConstructorOptions, type NativeImage } from 'electron';
import iconPath from '../../build/icon.png?asset';
import { thresholds } from '../../src/config/thresholds';
import {
  isSessionActive,
  toGrayscaleBgra,
  trayMenuModel,
  trayStateKey,
  trayTooltip,
  type TrayMenuInput,
  type TrayMenuItem,
} from '../../src/shared/trayMenu';
import { canStartSessionNow, startSessionFromUi, stopSessionFromUi } from './ipc';
import { getSessionController } from './sessionHost';
import { isPetVisible, openDashboard, setPetVisible } from './windows';

let tray: Tray | null = null;
let icons: { color: NativeImage; gray: NativeImage } | null = null;
let lastKey = '';

/** 개발 빌드에서만 e2e가 읽는 상태 (SPEC 14.6). 설치본(app.isPackaged)에서는 두지 않는다 */
export interface TrayStateSnapshot {
  exists: boolean;
  tooltip: string;
  items: TrayMenuItem[];
  iconEmpty: boolean;
}

interface TrayStateHolder {
  __bhdTrayState?: TrayStateSnapshot;
}

function buildIcons(): { color: NativeImage; gray: NativeImage } {
  const source = nativeImage.createFromBuffer(readFileSync(iconPath));
  const color = nativeImage.createEmpty();
  const gray = nativeImage.createEmpty();
  for (const scaleFactor of [1, thresholds.tray.iconHiDpiScale]) {
    const size = thresholds.tray.iconDip * scaleFactor;
    const resized = source.resize({ width: size, height: size, quality: 'best' });
    const bitmap = resized.toBitmap();
    color.addRepresentation({ scaleFactor, width: size, height: size, buffer: bitmap });
    gray.addRepresentation({ scaleFactor, width: size, height: size, buffer: Buffer.from(toGrayscaleBgra(bitmap)) });
  }
  return { color, gray };
}

function currentInput(): TrayMenuInput {
  return { session: getSessionController().getState().state, canStart: canStartSessionNow(), petVisible: isPetVisible() };
}

function onItem(id: Exclude<TrayMenuItem, { type: 'separator' }>['id']): void {
  switch (id) {
    case 'toggleSession':
      if (isSessionActive(getSessionController().getState().state)) stopSessionFromUi();
      else startSessionFromUi();
      break;
    case 'openDashboard':
      openDashboard();
      break;
    case 'togglePet':
      setPetVisible(!isPetVisible());
      break;
    case 'quit':
      app.quit();
      break;
  }
}

function toTemplate(items: TrayMenuItem[]): MenuItemConstructorOptions[] {
  return items.map((item) =>
    item.type === 'separator'
      ? { type: 'separator' }
      : {
          id: item.id,
          type: item.type,
          label: item.label,
          enabled: item.enabled,
          ...(item.type === 'checkbox' ? { checked: item.checked } : {}),
          click: () => onItem(item.id),
        },
  );
}

/** 세션 상태·녹화 도구 카메라·펫 보이기가 바뀔 때. 같은 입력이면 다시 만들지 않는다 */
export function refreshTray(): void {
  if (!tray || tray.isDestroyed() || !icons) return;
  const input = currentInput();
  const key = trayStateKey(input);
  if (key === lastKey) return;
  lastKey = key;
  const items = trayMenuModel(input);
  const tooltip = trayTooltip(input.session);
  const image = input.session === 'running' ? icons.color : icons.gray;
  tray.setContextMenu(Menu.buildFromTemplate(toTemplate(items)));
  tray.setImage(image);
  tray.setToolTip(tooltip);
  if (!app.isPackaged) (globalThis as TrayStateHolder).__bhdTrayState = { exists: true, tooltip, items, iconEmpty: image.isEmpty() };
}

/** app.whenReady 뒤, 창 생성 다음에 한 번 */
export function createTray(): void {
  if (tray && !tray.isDestroyed()) return;
  icons = buildIcons();
  tray = new Tray(icons.gray);
  // 검수(DEC-071 수정): 좌클릭 팝업 메뉴가 더블클릭을 가로채서, 좌클릭·더블클릭 = 대시보드 열기, 우클릭 = 메뉴(setContextMenu)
  tray.on('click', () => openDashboard());
  tray.on('double-click', () => openDashboard());
  lastKey = '';
  refreshTray();
}

/** before-quit */
export function destroyTray(): void {
  if (tray && !tray.isDestroyed()) tray.destroy();
  tray = null;
  lastKey = '';
  if (!app.isPackaged) delete (globalThis as TrayStateHolder).__bhdTrayState;
}
