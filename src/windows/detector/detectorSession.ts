// 감지 창의 세션 제어 (SPEC 4.4, 8.1, task-05). 감지 창(Electron)과 브라우저 하네스가 같이 쓴다.
// detector:control start → 웹캠·모델을 열고 감지 루프 + 판정(habitPipeline) + 이벤트 조립 + 알림 쿨다운을 돌린다.
//   세션 중 다시 start(감지 습관 변경) → 열린 발생을 닫고 새 습관 목록으로 판정기만 다시 만든다(카메라는 그대로).
// detector:control stop → 열린 발생을 닫아 보내고, 카메라 트랙을 끄고 공급자를 닫는다.
// 메인으로는 프레임이 아니라 이벤트(detector:event)·알림(detector:alert)·상태(detector:status)만 보낸다.
// 상태는 body의 data-session-state, data-provider-status, data-fps, data-camera(on/off)로 노출한다.
// task-06: 프레임마다 얼굴 미인식 이유(faceVisibility)를 계산해 바뀔 때만 detector:faceNotice로 보낸다(정지하면 null). data-face-notice.
//   개발 모드면 최근 3초 프레임을 링 버퍼에 두고 dev:snapshot 요청에 답한다(파일로 저장하지 않음).
// DEC-051: 개발 모드는 devMode:get/changed 값. 켜지면 링 버퍼를 새로 만들고, 꺼지면 비우고 버린다. 꺼진 상태의 스냅샷 요청에는 []로 답한다.
//   개발 모드 여부는 target의 data-dev-mode(on|off)로도 노출한다.
import { timing } from '../../config/thresholds';
import type { LandmarkProvider } from '../../camera/provider';
import { createFaceVisibility } from '../../detectors/faceVisibility';
import { FrameRingBuffer } from '../../dev/ringBuffer';
import { alertCooldownMs, createAlertPolicy } from '../../session/alertPolicy.pure';
import { createEventAssembler, type AssemblerOutput, type EventAssembler } from '../../session/eventAssembler.pure';
import type { Api } from '../../shared/api';
import type { DetectorControlPayload } from '../../shared/ipc';
import type { FaceNoticeReason, Frame, Habit, HabitState } from '../../shared/types';
import { createHabitPipeline, initialHabitStates, type HabitPipeline } from './habitPipeline';
import { habitStatesKey } from './HabitStateView';
import { exposeStatus, startDetection, type Detection } from './loop';

export interface DetectorSessionOptions {
  api: Pick<Api, 'detector' | 'dev' | 'devMode' | 'settings'>;
  createProvider(): LandmarkProvider;
  video: HTMLVideoElement | null;
  fast: boolean;
  /** data-* 속성을 쓸 곳 (document.body.dataset) */
  target: DOMStringMap;
  /** 습관별 판정 상태가 바뀔 때 (HabitStateView) */
  onHabitStates(states: HabitState[]): void;
  onFrame?(frame: Frame): void;
  /** 루프 시작 시각 기록용 (하네스 data-load-ms) */
  onStarted?(): void;
}

export interface DetectorSession {
  handle(payload: DetectorControlPayload): void;
  /** 창을 닫을 때 */
  dispose(): void;
}

function newEventId(): string {
  return globalThis.crypto.randomUUID();
}

export function createDetectorSession(options: DetectorSessionOptions): DetectorSession {
  const { api, target } = options;
  const th = timing(options.fast);
  // 쿨다운은 습관마다, 창이 살아 있는 동안 이어진다 (정지 후 바로 다시 시작해도 간격 안이면 알리지 않음).
  // 간격은 settings.alertIntervalMs(task-11, DEC-069): 시작 시 읽고 settings:changed로 바꾼다. 판정기는 그대로
  let cooldownMs = 0;
  const setCooldown = (intervalMs: unknown) => {
    cooldownMs = alertCooldownMs(intervalMs, options.fast);
    target.alertCooldownMs = String(cooldownMs);
  };
  setCooldown(undefined);
  let settingsChanged = false;
  const offSettings = api.settings.onChanged((s) => {
    settingsChanged = true;
    setCooldown(s.alertIntervalMs);
  });
  void api.settings.get().then((s) => {
    if (!settingsChanged) setCooldown(s.alertIntervalMs);
  });
  const policy = createAlertPolicy(() => cooldownMs);
  const toEpoch = (t: number) => performance.timeOrigin + t;

  let detection: Detection | null = null;
  let pipeline: HabitPipeline | null = null;
  let assembler: EventAssembler | null = null;
  let lastKey = '';

  // 얼굴 미인식 안내 (?fast=1이면 afterMs 1/10)
  const visibility = createFaceVisibility(th);
  let notice: FaceNoticeReason | null = null;
  const setNotice = (next: FaceNoticeReason | null) => {
    target.faceNotice = next ?? '';
    if (next === notice) return;
    notice = next;
    api.detector.faceNotice(next);
  };

  // 개발 모드 링 버퍼 (DEC-021, DEC-051): 개발 모드가 켜져 있을 때만 있다. 꺼지면 비우고 버린다(좌표가 메모리에 남지 않게)
  let devMode = false;
  let ring: FrameRingBuffer | null = null;
  let disposed = false;
  let devModeChanged = false;
  const setDevMode = (on: boolean) => {
    if (disposed) return;
    devMode = on;
    target.devMode = on ? 'on' : 'off';
    if (on) {
      ring ??= new FrameRingBuffer(th.dev.snapshotMs);
    } else {
      ring?.clear();
      ring = null;
    }
  };
  setDevMode(false);
  const offDevMode = api.devMode.onChanged((on) => {
    devModeChanged = true;
    setDevMode(on);
  });
  void api.devMode.get().then((on) => {
    if (!devModeChanged) setDevMode(on);
  });
  const offSnapshot = api.dev ? api.dev.onSnapshotRequest(() => (devMode && ring ? ring.snapshot() : [])) : null;

  const send = (outputs: AssemblerOutput[]) => {
    for (const o of outputs) {
      const alert = { eventId: o.event.id, habit: o.event.habit, confidence: o.event.confidence };
      // lesson 009: 유지 중 재알림은 알림만 (세션 기록은 확정 진입 1회)
      if (o.kind === 'repeat') {
        api.detector.alert(alert);
        continue;
      }
      api.detector.event(o.event);
      if (o.kind === 'start' && o.event.alerted) api.detector.alert(alert);
    }
  };

  const setCamera = () => {
    target.camera = options.video?.srcObject ? 'on' : 'off';
  };

  const resetStates = () => {
    lastKey = '';
    options.onHabitStates(initialHabitStates());
  };

  const buildJudge = (habits: readonly Habit[]) => {
    if (assembler) send(assembler.flush());
    pipeline = createHabitPipeline({ fast: options.fast, habits, dev: () => devMode });
    assembler = createEventAssembler({
      gapMs: th.gapMs,
      toEpoch,
      newId: newEventId,
      decideAlert: (habit, now) => policy.decide(habit, now),
    });
    target.habits = habits.join(',');
    resetStates();
  };

  const start = (habits: readonly Habit[]) => {
    buildJudge(habits);
    if (detection) return; // 진행 중: 감지 습관만 바꾼다
    visibility.reset();
    ring?.clear();
    detection = startDetection({
      provider: options.createProvider(),
      video: options.video,
      onStatus: (s) => {
        exposeStatus(s, target);
        setCamera();
        if (s.providerStatus) api.detector.status({ providerStatus: s.providerStatus, fps: s.fps, sessionState: s.sessionState });
      },
      onFrame: (frame) => {
        options.onFrame?.(frame);
        ring?.push(frame);
        setNotice(visibility.step(frame));
        if (!pipeline || !assembler) return;
        const states = pipeline.step(frame);
        send(assembler.step(states, frame.t));
        const key = habitStatesKey(states);
        if (key !== lastKey) {
          lastKey = key;
          options.onHabitStates(states);
        }
      },
    });
    options.onStarted?.();
  };

  const stop = () => {
    if (assembler) send(assembler.flush());
    assembler = null;
    pipeline = null;
    detection?.stop();
    detection = null;
    setCamera();
    resetStates();
    setNotice(null);
  };

  setCamera();
  target.faceNotice = '';

  return {
    handle(payload) {
      if (payload.cmd === 'start' && payload.habits.length > 0) start(payload.habits);
      else stop();
    },
    dispose() {
      stop();
      offSnapshot?.();
      offDevMode();
      offSettings();
      disposed = true;
      ring?.clear();
      ring = null;
    },
  };
}
