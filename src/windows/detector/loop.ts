// 감지 루프 (SPEC 4.1, 8.1): 웹캠 + 공급자 → Frame.
// - 처리 fps를 perf.fpsWindowMs마다 계산하고, perf.minFps 미만이면 Hand 추론을 격프레임으로(직전 손 결과 재사용).
// - 상태(session state, provider status, fps)를 onStatus로 알린다. 화면은 exposeStatus로 data-* 속성에 쓴다.
// 감지 창이 세션 시작 명령(detector:control)을 받아 이 루프를 돌리는 연결은 task-05에서 한다.
// 지금은 개발용 녹화 도구 창과 브라우저 하네스가 쓴다.
import { thresholds } from '../../config/thresholds';
import { openWebcam, createBrightnessSampler, type BrightnessSampler, type OpenWebcamResult, type Webcam } from '../../camera/webcam';
import type { LandmarkProvider } from '../../camera/provider';
import type { Frame, FrameMeta, ProviderStatus, SessionStateName } from '../../shared/types';

const MS_PER_SECOND = 1000;

// ---- 순수 로직 (unit 테스트 대상) ----

/** 처리한 프레임 수를 세어 windowMs마다 fps를 낸다 */
export class FpsMeter {
  private windowStart: number | null = null;
  private count = 0;
  constructor(private readonly windowMs: number = thresholds.perf.fpsWindowMs) {}

  /** 프레임 하나를 처리했을 때 부른다. 창이 끝났으면 fps, 아니면 null */
  tick(now: number): number | null {
    if (this.windowStart === null) {
      this.windowStart = now;
      this.count = 0;
      return null;
    }
    this.count += 1;
    const elapsed = now - this.windowStart;
    if (elapsed < this.windowMs) return null;
    const fps = (this.count * MS_PER_SECOND) / elapsed;
    this.windowStart = now;
    this.count = 0;
    return fps;
  }
}

/** fps가 minFps 미만이면 Hand 추론을 한 프레임 걸러 한 번만 한다 */
export class HandSkipPolicy {
  private skipping = false;
  private toggle = false;
  constructor(private readonly minFps: number = thresholds.perf.minFps) {}

  get active(): boolean {
    return this.skipping;
  }

  /** 측정한 fps로 격프레임 여부를 정한다 */
  update(fps: number): void {
    this.skipping = fps < this.minFps;
    if (!this.skipping) this.toggle = false;
  }

  /** 이번 프레임에서 직전 손 결과를 다시 쓸지 */
  nextReuseHands(): boolean {
    if (!this.skipping) return false;
    this.toggle = !this.toggle;
    return !this.toggle; // 켜진 뒤 첫 프레임은 추론, 다음 프레임은 재사용, …
  }
}

// ---- 루프 ----

export interface DetectionStatus {
  sessionState: SessionStateName;
  providerStatus: ProviderStatus | null;
  /** 최근 창의 처리 fps (아직 없으면 0) */
  fps: number;
  /** Hand 격프레임 중인지 */
  handsEveryOther: boolean;
  cameraError?: string;
}

/** 다음 tick을 한 번 예약하고 취소 함수를 돌려준다 */
export type Scheduler = (cb: () => void) => () => void;

export interface DetectionOptions {
  provider: LandmarkProvider;
  /** provider.needsCamera이면 웹캠을 이 요소에 연결한다 */
  video: HTMLVideoElement | null;
  onFrame?(frame: Frame): void;
  onStatus?(status: DetectionStatus): void;
  /** 테스트용 주입 */
  now?: () => number;
  scheduler?: Scheduler;
  openCamera?: (video: HTMLVideoElement) => Promise<OpenWebcamResult>;
  brightness?: BrightnessSampler | null;
}

export interface Detection {
  /** 웹캠·모델 로딩이 끝나면 resolve (성공이면 첫 tick 예약, 실패면 error). running은 첫 프레임 처리 뒤 */
  readonly started: Promise<void>;
  stop(): void;
}

/**
 * 기본 예약: Mock은 픽스처 간격 타이머. 카메라는 requestVideoFrameCallback과 framePollMs 타이머 중 먼저 오는 것.
 * 창이 숨겨지거나 가려지면(감지 창은 항상 숨김) rVFC·rAF가 멈추므로 타이머가 받친다.
 * 같은 영상 프레임을 두 번 처리하지 않는 것은 tick이 video.currentTime으로 거른다.
 */
function defaultScheduler(provider: LandmarkProvider, video: HTMLVideoElement | null): Scheduler {
  return (cb) => {
    const interval = provider.frameIntervalMs;
    if (interval !== undefined) {
      const id = setTimeout(cb, interval);
      return () => clearTimeout(id);
    }
    let done = false;
    let frameId: number | null = null;
    const cancel = () => {
      done = true;
      clearTimeout(timer);
      if (frameId !== null) video?.cancelVideoFrameCallback(frameId);
    };
    const fire = () => {
      if (done) return;
      cancel();
      cb();
    };
    const timer = setTimeout(fire, thresholds.camera.framePollMs);
    if (video && typeof video.requestVideoFrameCallback === 'function') frameId = video.requestVideoFrameCallback(fire);
    return cancel;
  };
}

/** 웹캠을 열고 공급자를 로드한 뒤 루프를 돌린다. stop()은 언제 불러도 된다(로딩 중 포함). */
export function startDetection(options: DetectionOptions): Detection {
  const { provider, onFrame, onStatus } = options;
  const now = options.now ?? (() => performance.now());
  const openCamera = options.openCamera ?? openWebcam;
  const meter = new FpsMeter();
  const skip = new HandSkipPolicy();

  let stopped = false;
  let cancelNext: (() => void) | null = null;
  let webcam: Webcam | null = null;
  let cameraError: string | undefined;
  let status: DetectionStatus = { sessionState: 'loading', providerStatus: null, fps: 0, handsEveryOther: false };

  const emit = (patch: Partial<DetectionStatus>) => {
    status = { ...status, ...patch };
    onStatus?.(status);
  };

  const cleanup = () => {
    cancelNext?.();
    cancelNext = null;
    webcam?.stop();
    webcam = null;
    provider.close();
  };

  const video = provider.needsCamera ? options.video : null;
  const brightness = video ? (options.brightness === undefined ? createBrightnessSampler() : options.brightness) : null;
  const schedule = options.scheduler ?? defaultScheduler(provider, video);

  let lastVideoTime = -1;

  const tick = () => {
    if (stopped) return;
    // 영상 프레임이 바뀌지 않았으면 건너뛴다 (타이머가 rVFC보다 먼저 온 경우)
    if (webcam && video) {
      if (video.currentTime === lastVideoTime) {
        cancelNext = schedule(tick);
        return;
      }
      lastVideoTime = video.currentTime;
    }
    const t = now();
    let frame: Frame;
    try {
      frame = provider.detect(webcam ? video : null, t, { reuseHands: skip.nextReuseHands() });
    } catch (error) {
      console.error('[detector] detect 실패', error);
      emit({ sessionState: 'error' });
      cleanup();
      return;
    }

    const meta: FrameMeta = { ...frame.meta };
    const level = webcam && brightness ? brightness.sample(webcam.video, t) : undefined;
    if (level !== undefined) meta.brightness = level;
    const camError = cameraError ?? webcam?.error;
    if (camError !== undefined) meta.cameraError = camError;
    if (Object.keys(meta).length > 0) frame = { ...frame, meta };

    // 첫 프레임을 처리한 뒤에 running (GPU 첫 추론은 수 초 걸릴 수 있다)
    if (status.sessionState === 'loading') emit({ sessionState: 'running', cameraError: camError });

    const fps = meter.tick(t);
    if (fps !== null) {
      skip.update(fps);
      emit({ fps, handsEveryOther: skip.active, cameraError: camError });
    }
    onFrame?.(frame);
    if (!stopped) cancelNext = schedule(tick);
  };

  emit({});

  const started = (async () => {
    const cameraPromise: Promise<OpenWebcamResult | null> = video ? openCamera(video) : Promise.resolve(null);
    const loadPromise = provider.load((providerStatus) => {
      if (!stopped) emit({ providerStatus });
    });
    const [camera, load] = await Promise.allSettled([cameraPromise, loadPromise]);

    if (camera.status === 'fulfilled' && camera.value) {
      if (camera.value.ok) webcam = camera.value.webcam;
      else cameraError = camera.value.error;
    } else if (camera.status === 'rejected') {
      cameraError = String(camera.reason);
    }

    if (stopped) {
      cleanup();
      return;
    }
    if (load.status === 'rejected') {
      console.error('[detector] 모델 로드 실패', load.reason);
      emit({ sessionState: 'error', cameraError });
      cleanup();
      return;
    }
    // 카메라를 못 열어도 루프는 돈다: 얼굴 없음 + meta.cameraError (얼굴 미인식 안내는 task-06)
    // running은 첫 프레임을 처리한 뒤 tick에서 알린다
    cancelNext = schedule(tick);
  })();

  return {
    started,
    stop() {
      if (stopped) return;
      stopped = true;
      cleanup();
      emit({ sessionState: 'idle', fps: 0, handsEveryOther: false });
    },
  };
}

/** 상태를 data-* 속성으로 노출한다 (테스트는 이것을 기다린다, WORKFLOW 8) */
export function exposeStatus(status: DetectionStatus, target: DOMStringMap): void {
  target.sessionState = status.sessionState;
  target.providerStatus = status.providerStatus ?? '';
  target.fps = status.fps.toFixed(1);
  target.handsEveryOther = String(status.handsEveryOther);
  target.cameraError = status.cameraError ?? '';
}
