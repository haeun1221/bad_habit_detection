// 녹화 도구와 감지 세션의 동시 실행 막기 (DEC-055, lesson 007, SPEC 4.1·8.3·8.4). 순수 로직: Electron·DOM·MediaPipe를 쓰지 않는다.
// 메인 프로세스(electron/main/ipc.ts)와 브라우저 하네스 메모리 api(src/shared/api.ts)가 같은 흐름을 쓴다.
//
//   cameraStart (녹화 도구가 카메라·모델을 시작): 감지 세션이 진행 중이면 대시보드 정지와 같은 경로로 멈추고 stoppedSession = true.
//                                               inUse = true (그동안 감지 시작은 막는다)
//   cameraEnd   (녹화 도구가 카메라를 끄거나 창이 닫힘): inUse = false, stoppedSession = false. 감지는 다시 켜지 않는다
//   canStartSession: inUse가 아니면 true
// "녹화 도구가 감지를 멈췄어요" 안내(stoppedSession)는 녹화 도구 카메라가 꺼질 때 지운다. 카메라를 쓰는 동안에는 감지를 시작할 수 없으므로
// 다음 감지 시작보다 늘 먼저다.
import type { RecorderCameraPayload } from '../shared/ipc';

export interface RecorderGateDeps {
  /** 감지 세션이 진행 중인지 */
  isSessionActive(): boolean;
  /** 대시보드 정지와 같은 경로로 세션을 멈춘다 (세션 기록 닫기, 감지 창 카메라·공급자 close) */
  stopSession(): void;
  /** 상태가 바뀔 때마다 (메인: 모든 창에 recorder:camera) */
  emit(state: RecorderCameraPayload): void;
}

export interface RecorderGate {
  get(): RecorderCameraPayload;
  /** 녹화 도구가 카메라·모델을 시작했다. 바뀐 뒤 상태를 돌려준다 */
  cameraStart(): RecorderCameraPayload;
  /** 녹화 도구가 카메라를 껐거나 창이 닫혔다 (알림 없이 닫힌 경우 포함). 바뀐 뒤 상태를 돌려준다 */
  cameraEnd(): RecorderCameraPayload;
  /** 감지 세션을 시작해도 되는지 (녹화 도구가 카메라를 쓰는 동안 false) */
  canStartSession(): boolean;
}

export const RECORDER_IDLE: RecorderCameraPayload = { inUse: false, stoppedSession: false };

export function createRecorderGate(deps: RecorderGateDeps): RecorderGate {
  let state: RecorderCameraPayload = { ...RECORDER_IDLE };

  const set = (next: RecorderCameraPayload): RecorderCameraPayload => {
    if (next.inUse !== state.inUse || next.stoppedSession !== state.stoppedSession) {
      state = { ...next };
      deps.emit({ ...state });
    }
    return { ...state };
  };

  return {
    get: () => ({ ...state }),
    cameraStart() {
      const stopped = deps.isSessionActive();
      if (stopped) deps.stopSession();
      return set({ inUse: true, stoppedSession: state.stoppedSession || stopped });
    },
    cameraEnd() {
      return set({ ...RECORDER_IDLE });
    },
    canStartSession: () => !state.inUse,
  };
}
