// 개발 실행(devBuild)과 개발 모드(devMode) (SPEC 1.1, DEC-051). Electron을 import하지 않는다(unit 테스트 대상).
// - 개발 실행: 앱 실행 동안 고정(!app.isPackaged || --dev). index.ts가 initDevMode로 한 번 정한다.
// - 개발 모드: 개발 실행 + 대시보드 스위치 켬. 기본 꺼짐, 저장하지 않는다. 설치본에서는 켤 수 없다.
import type { SaveFixtureResult } from '../../src/shared/ipc';

export interface DevModeState {
  readonly devBuild: boolean;
  /** 지금 개발 모드 */
  get(): boolean;
  /** 켜기/끄기. 개발 실행이 아니면 바꾸지 않는다. 결과는 바뀐 뒤 값 */
  set(on: boolean): boolean;
  /** 값이 실제로 바뀔 때만 부른다 */
  onChange(cb: (on: boolean) => void): () => void;
}

export function createDevModeState(devBuild: boolean): DevModeState {
  let on = false;
  const listeners = new Set<(on: boolean) => void>();
  return {
    devBuild,
    get: () => on,
    set(next) {
      const value = devBuild && next === true;
      if (value === on) return on;
      on = value;
      for (const cb of [...listeners]) cb(on);
      return on;
    },
    onChange(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

/** 개발 모드 전용 핸들러의 공통 거부 결과 (SPEC 6장): 꺼져 있으면 notDev, 켜져 있으면 null(계속 진행) */
export function rejectUnlessDevMode(on: boolean): SaveFixtureResult | null {
  return on ? null : { ok: false, error: 'notDev' };
}

// ---- 메인 프로세스의 상태 하나 ----
let state: DevModeState = createDevModeState(false);

/** 앱 시작 때 한 번 (index.ts) */
export function initDevMode(devBuild: boolean): DevModeState {
  state = createDevModeState(devBuild);
  return state;
}

export function getDevModeState(): DevModeState {
  return state;
}

/** 개발 실행 (네트워크 설정, dev 핸들러 등록, preload 노출 기준) */
export function isDevBuild(): boolean {
  return state.devBuild;
}

/** 개발 모드 (스위치 켬). 메인 IPC의 devMode 검사는 이것 하나로 한다 */
export function isDevModeOn(): boolean {
  return state.get();
}
