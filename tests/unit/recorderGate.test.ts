// DEC-055 (lesson 007): 녹화 도구가 카메라·모델을 쓰는 동안 감지 세션은 멈춘다.
// 메인(electron/main/ipc.ts)과 메모리 api가 같은 순수 흐름(recorderGate.pure.ts)을 쓴다.
import { describe, expect, it } from 'vitest';
import { createRecorderGate } from '../../src/session/recorderGate.pure';
import { createMemoryApi } from '../../src/shared/api';
import type { RecorderCameraPayload } from '../../src/shared/ipc';

function gateWith(active: boolean) {
  const log = { stops: 0, emitted: [] as RecorderCameraPayload[] };
  let sessionActive = active;
  const gate = createRecorderGate({
    isSessionActive: () => sessionActive,
    stopSession: () => {
      log.stops += 1;
      sessionActive = false;
    },
    emit: (s) => log.emitted.push(s),
  });
  return { gate, log, setActive: (v: boolean) => (sessionActive = v) };
}

describe('recorderGate (DEC-055)', () => {
  it('감지 중 카메라 시작 → 세션을 한 번 멈추고 inUse·stoppedSession, 시작 막힘', () => {
    const { gate, log } = gateWith(true);
    expect(gate.canStartSession()).toBe(true);
    expect(gate.cameraStart()).toEqual({ inUse: true, stoppedSession: true });
    expect(log.stops).toBe(1);
    expect(gate.canStartSession()).toBe(false);
    expect(log.emitted).toEqual([{ inUse: true, stoppedSession: true }]);
  });

  it('감지 중이 아니면 멈추지 않고 stoppedSession은 false', () => {
    const { gate, log } = gateWith(false);
    expect(gate.cameraStart()).toEqual({ inUse: true, stoppedSession: false });
    expect(log.stops).toBe(0);
  });

  it('카메라 끔(창 닫힘 포함) → 시작 버튼만 풀리고 감지는 다시 켜지 않으며 안내를 지운다', () => {
    const { gate, log } = gateWith(true);
    gate.cameraStart();
    expect(gate.cameraEnd()).toEqual({ inUse: false, stoppedSession: false });
    expect(gate.canStartSession()).toBe(true);
    expect(log.stops).toBe(1);
    // 창 closed가 알림 뒤에 또 와도 바뀐 것이 없으면 다시 알리지 않는다
    gate.cameraEnd();
    expect(log.emitted).toHaveLength(2);
  });

  it('카메라 시작이 두 번 와도 세션을 한 번만 멈추고 안내는 유지한다', () => {
    const { gate, log } = gateWith(true);
    gate.cameraStart();
    expect(gate.cameraStart()).toEqual({ inUse: true, stoppedSession: true });
    expect(log.stops).toBe(1);
    expect(log.emitted).toHaveLength(1);
  });
});

describe('메모리 api: 녹화 도구 카메라 사용 중 감지 시작 막기 (하네스, 메인과 같은 흐름)', () => {
  it('감지 중 녹화 도구 카메라 시작 → 세션 idle·기록 닫힘, 시작 거부, 카메라 끄면 다시 시작 가능', async () => {
    const api = createMemoryApi({ devBuild: true, devMode: true });
    const changes: RecorderCameraPayload[] = [];
    api.recorder.onChanged((s) => changes.push(s));
    expect(await api.session.start()).toBe(true);
    expect((await api.session.get()).state).toBe('loading');

    expect(await api.dev!.recorderCamera(true)).toEqual({ inUse: true, stoppedSession: true });
    expect((await api.session.get()).state).toBe('idle');
    const sessions = api.records.sessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.endedAt).not.toBeNull();
    expect(await api.session.start()).toBe(false);
    expect(await api.recorder.get()).toEqual({ inUse: true, stoppedSession: true });

    expect(await api.dev!.recorderCamera(false)).toEqual({ inUse: false, stoppedSession: false });
    // 자동으로 다시 켜지지 않는다
    expect((await api.session.get()).state).toBe('idle');
    expect(await api.session.start()).toBe(true);
    await Promise.resolve();
    expect(changes).toEqual([
      { inUse: true, stoppedSession: true },
      { inUse: false, stoppedSession: false },
    ]);
  });

  it('개발 모드가 꺼져 있으면 녹화 도구 카메라 시작을 받지 않는다', async () => {
    const api = createMemoryApi({ devBuild: true, devMode: false });
    expect(await api.dev!.recorderCamera(true)).toEqual({ inUse: false, stoppedSession: false });
  });
});
