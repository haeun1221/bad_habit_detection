// MediaPipe 공급자 (SPEC 4.1, DEC-003): Face Landmarker + Hand Landmarker, runningMode VIDEO.
// GPU delegate로 만들고, 실패하면 CPU로 다시 만들어 상태 'gpu-failed-cpu'를 보낸다.
// 생성 함수(MediapipeDeps)를 바꿔 끼울 수 있어서 unit 테스트에서 GPU 실패를 흉내 낼 수 있다.
import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
  type FaceLandmarkerResult,
  type HandLandmarkerResult,
} from '@mediapipe/tasks-vision';
import { thresholds } from '../config/thresholds';
import { FACE_MATRIX_SIZE } from '../shared/mediapipe';
import type { FaceResult, Frame, HandResult, ProviderStatus, Vec3 } from '../shared/types';
import type { ModelPaths } from './modelPaths';
import { emptyFrame, type DetectOptions, type LandmarkProvider } from './provider';

export type Delegate = 'GPU' | 'CPU';

/** detectForVideo timestamp 최소 증가폭(ms). MediaPipe 내부는 µs 정수라 같은 ms 안의 두 호출을 막는다 */
const MIN_TIMESTAMP_STEP_MS = 1;

/** detectForVideo/close만 쓰는 최소 모양 (테스트에서 가짜로 바꾼다) */
export interface FaceRunner {
  detectForVideo(video: HTMLVideoElement, timestamp: number): FaceLandmarkerResult;
  close(): void;
}
export interface HandRunner {
  detectForVideo(video: HTMLVideoElement, timestamp: number): HandLandmarkerResult;
  close(): void;
}

export interface MediapipeDeps {
  createFace(delegate: Delegate): Promise<FaceRunner>;
  createHand(delegate: Delegate): Promise<HandRunner>;
}

/** 실제 MediaPipe 생성 함수. 모델·WASM은 로컬 경로에서 읽는다. */
export function mediapipeDeps(paths: ModelPaths): MediapipeDeps {
  let fileset: ReturnType<typeof FilesetResolver.forVisionTasks> | null = null;
  const getFileset = () => (fileset ??= FilesetResolver.forVisionTasks(paths.wasmBase));
  return {
    async createFace(delegate) {
      return FaceLandmarker.createFromOptions(await getFileset(), {
        baseOptions: { modelAssetPath: paths.face, delegate },
        runningMode: 'VIDEO',
        numFaces: thresholds.model.numFaces,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
    },
    async createHand(delegate) {
      return HandLandmarker.createFromOptions(await getFileset(), {
        baseOptions: { modelAssetPath: paths.hand, delegate },
        runningMode: 'VIDEO',
        numHands: thresholds.model.numHands,
      });
    },
  };
}

// ---- 결과 변환 (순수) ----

function toVec3(p: { x: number; y: number; z: number }): Vec3 {
  return [p.x, p.y, p.z];
}

export function toFaceResult(result: FaceLandmarkerResult): FaceResult | null {
  const landmarks = result.faceLandmarks[0];
  if (!landmarks || landmarks.length === 0) return null;
  const blendshapes: Record<string, number> = {};
  for (const c of result.faceBlendshapes[0]?.categories ?? []) blendshapes[c.categoryName] = c.score;
  const data = result.facialTransformationMatrixes[0]?.data;
  return {
    landmarks: landmarks.map(toVec3),
    blendshapes,
    matrix: data && data.length === FACE_MATRIX_SIZE ? Array.from(data) : null,
  };
}

export function toHandResults(result: HandLandmarkerResult): HandResult[] {
  const hands: HandResult[] = [];
  result.landmarks.forEach((landmarks, i) => {
    const name = result.handedness[i]?.[0]?.categoryName;
    if (name !== 'Left' && name !== 'Right') return;
    hands.push({ handedness: name, landmarks: landmarks.map(toVec3) });
  });
  return hands;
}

// ---- 공급자 ----

async function createBoth(deps: MediapipeDeps, delegate: Delegate): Promise<{ face: FaceRunner; hand: HandRunner }> {
  const [face, hand] = await Promise.allSettled([deps.createFace(delegate), deps.createHand(delegate)]);
  if (face.status === 'fulfilled' && hand.status === 'fulfilled') return { face: face.value, hand: hand.value };
  // 하나만 성공했으면 닫고 실패로 처리한다
  if (face.status === 'fulfilled') face.value.close();
  if (hand.status === 'fulfilled') hand.value.close();
  throw face.status === 'rejected' ? face.reason : (hand as PromiseRejectedResult).reason;
}

export interface MediapipeProvider extends LandmarkProvider {
  /** 실제로 쓰는 delegate (load 전 null) */
  readonly delegate: Delegate | null;
  /** 마지막 load 실패 원인 (개발용 로그) */
  readonly lastError: unknown;
}

export function createMediapipeProvider(deps: MediapipeDeps): MediapipeProvider {
  let face: FaceRunner | null = null;
  let hand: HandRunner | null = null;
  let delegate: Delegate | null = null;
  let lastError: unknown = null;
  let closed = false;
  let lastTimestamp = -Infinity;
  let lastHands: HandResult[] = [];

  return {
    needsCamera: true,
    get delegate() {
      return delegate;
    },
    get lastError() {
      return lastError;
    },

    async load(onStatus: (s: ProviderStatus) => void) {
      onStatus('loading');
      let runners: { face: FaceRunner; hand: HandRunner };
      let status: ProviderStatus = 'ready';
      try {
        runners = await createBoth(deps, 'GPU');
        delegate = 'GPU';
      } catch (gpuError) {
        lastError = gpuError;
        try {
          runners = await createBoth(deps, 'CPU');
          delegate = 'CPU';
          status = 'gpu-failed-cpu';
        } catch (cpuError) {
          lastError = cpuError;
          onStatus('error');
          throw cpuError;
        }
      }
      if (closed) {
        // 로딩 중에 close가 불렸으면 바로 정리한다
        runners.face.close();
        runners.hand.close();
        return;
      }
      face = runners.face;
      hand = runners.hand;
      onStatus(status);
    },

    detect(video: HTMLVideoElement | null, t: number, options?: DetectOptions): Frame {
      if (!face || !hand || !video || video.readyState < video.HAVE_CURRENT_DATA) return emptyFrame(t);
      // VIDEO 모드는 timestamp가 엄격히 증가해야 한다
      const timestamp = t >= lastTimestamp + MIN_TIMESTAMP_STEP_MS ? t : lastTimestamp + MIN_TIMESTAMP_STEP_MS;
      lastTimestamp = timestamp;
      const faceResult = toFaceResult(face.detectForVideo(video, timestamp));
      // DEC-056: 재사용한 프레임에는 표시를 단다(좌표가 같은지로 추측하지 않게)
      if (options?.reuseHands) return { t, face: faceResult, hands: lastHands, meta: { handsReused: true } };
      lastHands = toHandResults(hand.detectForVideo(video, timestamp));
      return { t, face: faceResult, hands: lastHands };
    },

    close() {
      closed = true;
      face?.close();
      hand?.close();
      face = null;
      hand = null;
      lastHands = [];
    },
  };
}
