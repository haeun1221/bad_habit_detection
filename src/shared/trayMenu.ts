// 시스템 트레이 메뉴 모델·툴팁·회색조 아이콘 (task-12, SPEC 14.1~14.2, DEC-071). 순수: Electron·브라우저 API를 쓰지 않는다.
// electron/main/tray.ts가 이 모델로 Menu를 만들고, toGrayscaleBgra 결과로 정지 아이콘을 만든다.
import { thresholds } from '../config/thresholds';
import { appTitle, sessionStateText, trayText } from '../content/advice';
import type { SessionStateName } from './types';

export type TrayItemId = 'toggleSession' | 'openDashboard' | 'togglePet' | 'quit';

export type TrayMenuItem =
  | { type: 'normal'; id: Exclude<TrayItemId, 'togglePet'>; label: string; enabled: boolean }
  | { type: 'checkbox'; id: 'togglePet'; label: string; enabled: boolean; checked: boolean }
  | { type: 'separator' };

export interface TrayMenuInput {
  session: SessionStateName;
  /** 녹화 도구가 카메라를 쓰는 중이면 false (DEC-055) */
  canStart: boolean;
  petVisible: boolean;
}

/** 감지 중·로딩 중이면 정지를 보인다 */
export function isSessionActive(session: SessionStateName): boolean {
  return session === 'running' || session === 'loading';
}

export function trayMenuModel(input: TrayMenuInput): TrayMenuItem[] {
  const active = isSessionActive(input.session);
  return [
    {
      type: 'normal',
      id: 'toggleSession',
      label: active ? trayText.stop : trayText.start,
      enabled: active || input.canStart,
    },
    { type: 'normal', id: 'openDashboard', label: trayText.openDashboard, enabled: true },
    { type: 'checkbox', id: 'togglePet', label: trayText.petVisible, enabled: true, checked: input.petVisible },
    { type: 'separator' },
    { type: 'normal', id: 'quit', label: trayText.quit, enabled: true },
  ];
}

export function trayTooltip(session: SessionStateName): string {
  return `${appTitle} - ${sessionStateText[session]}`;
}

/** 같은 입력이면 메뉴를 다시 만들지 않기 위한 키 */
export function trayStateKey(input: TrayMenuInput): string {
  return `${input.session}:${input.canStart}:${input.petVisible}`;
}

/** BGRA(또는 RGBA와 같은 4바이트 배치) 버퍼를 회색조로. 알파는 그대로, 길이 같음. 원본은 바꾸지 않는다 */
export function toGrayscaleBgra(buf: Uint8Array): Uint8Array {
  const { r, g, b } = thresholds.tray.luminance;
  const out = new Uint8Array(buf.length);
  const px = 4;
  for (let i = 0; i + px <= buf.length; i += px) {
    const y = Math.round(r * (buf[i + 2] ?? 0) + g * (buf[i + 1] ?? 0) + b * (buf[i] ?? 0));
    out[i] = y;
    out[i + 1] = y;
    out[i + 2] = y;
    out[i + 3] = buf[i + 3] ?? 0;
  }
  // 4바이트가 안 되는 꼬리는 그대로 둔다
  for (let i = buf.length - (buf.length % px); i < buf.length; i += 1) out[i] = buf[i] ?? 0;
  return out;
}
