// 공급자 (SPEC 4.1, task-02): MediaPipe GPU→CPU 대체(가짜 생성 함수), 결과 변환, Mock 재생, 감지 루프 fps·격프레임,
// 그리고 SPEC 4.2 랜드마크 번호를 설치된 @mediapipe/tasks-vision의 연결 상수와 대조한다.
import { FaceLandmarker, HandLandmarker, type FaceLandmarkerResult, type HandLandmarkerResult } from '@mediapipe/tasks-vision';
import { describe, expect, it, vi } from 'vitest';
import {
  createMediapipeProvider,
  toFaceResult,
  toHandResults,
  type Delegate,
  type FaceRunner,
  type HandRunner,
  type MediapipeDeps,
} from '../../src/camera/mediapipeProvider';
import { createMockProvider } from '../../src/camera/mockProvider';
import { modelPaths } from '../../src/camera/modelPaths';
import type { LandmarkProvider } from '../../src/camera/provider';
import { meanLuminance } from '../../src/camera/webcam';
import { thresholds } from '../../src/config/thresholds';
import {
  FACE,
  FACE_LANDMARK_COUNT,
  FACE_OVAL,
  HAND,
  HAND_FINGERS,
  HAND_LANDMARK_COUNT,
  HAND_MCPS,
  HAND_TIPS,
  LIPS_INNER_LOWER,
  LIPS_INNER_UPPER,
  LIPS_OUTER_LOWER,
  LIPS_OUTER_UPPER,
} from '../../src/shared/mediapipe';
import type { Frame, ProviderStatus } from '../../src/shared/types';
import { FpsMeter, HandSkipPolicy, startDetection, type DetectionStatus } from '../../src/windows/detector/loop';
import { SYNTHETIC, buildFixture, frontalFace, placeHand } from '../fixtures/synthetic/build';

// ---- 가짜 MediaPipe ----

const VIDEO_READY = { readyState: 4, HAVE_CURRENT_DATA: 2 } as unknown as HTMLVideoElement;

function lm(n: number, v = 0.5) {
  return Array.from({ length: n }, (_, i) => ({ x: v, y: v, z: i / 1000, visibility: 0 }));
}

function faceResult(): FaceLandmarkerResult {
  return {
    faceLandmarks: [lm(FACE_LANDMARK_COUNT)],
    faceBlendshapes: [
      {
        headIndex: 0,
        headName: '',
        categories: [
          { index: 0, score: 0.25, categoryName: 'jawOpen', displayName: '' },
          { index: 1, score: 0.75, categoryName: 'mouthRollLower', displayName: '' },
        ],
      },
    ],
    facialTransformationMatrixes: [{ rows: 4, columns: 4, data: Array.from({ length: 16 }, (_, i) => i) }],
  };
}

function handResult(names: string[]): HandLandmarkerResult {
  const hands = names.map(() => lm(HAND_LANDMARK_COUNT, 0.3));
  const cats = names.map((n) => [{ index: 0, score: 0.9, categoryName: n, displayName: n }]);
  return { landmarks: hands, worldLandmarks: hands, handedness: cats, handednesses: cats };
}

interface FakeLog {
  created: string[];
  closed: string[];
  handDetects: number;
  timestamps: number[];
}

function fakeDeps(fail: { face?: Delegate[]; hand?: Delegate[] } = {}): { deps: MediapipeDeps; log: FakeLog } {
  const log: FakeLog = { created: [], closed: [], handDetects: 0, timestamps: [] };
  const deps: MediapipeDeps = {
    async createFace(delegate) {
      if (fail.face?.includes(delegate)) throw new Error(`face ${delegate} 실패`);
      log.created.push(`face:${delegate}`);
      const runner: FaceRunner = {
        detectForVideo(_v, ts) {
          log.timestamps.push(ts);
          return faceResult();
        },
        close: () => log.closed.push(`face:${delegate}`),
      };
      return runner;
    },
    async createHand(delegate) {
      if (fail.hand?.includes(delegate)) throw new Error(`hand ${delegate} 실패`);
      log.created.push(`hand:${delegate}`);
      const runner: HandRunner = {
        detectForVideo() {
          log.handDetects += 1;
          return handResult(['Left', 'Right']);
        },
        close: () => log.closed.push(`hand:${delegate}`),
      };
      return runner;
    },
  };
  return { deps, log };
}

async function load(provider: LandmarkProvider): Promise<ProviderStatus[]> {
  const statuses: ProviderStatus[] = [];
  await provider.load((s) => statuses.push(s));
  return statuses;
}

describe('MediapipeProvider: GPU → CPU 대체', () => {
  it('GPU로 둘 다 만들어지면 ready', async () => {
    const { deps, log } = fakeDeps();
    const p = createMediapipeProvider(deps);
    expect(await load(p)).toEqual(['loading', 'ready']);
    expect(p.delegate).toBe('GPU');
    expect(log.created.sort()).toEqual(['face:GPU', 'hand:GPU']);
  });

  it('GPU 생성이 실패하면 CPU로 다시 만들고 gpu-failed-cpu, 먼저 만들어진 GPU 객체는 닫는다', async () => {
    const { deps, log } = fakeDeps({ face: ['GPU'] });
    const p = createMediapipeProvider(deps);
    expect(await load(p)).toEqual(['loading', 'gpu-failed-cpu']);
    expect(p.delegate).toBe('CPU');
    expect(log.created).toContain('face:CPU');
    expect(log.created).toContain('hand:CPU');
    expect(log.closed).toEqual(['hand:GPU']);
    expect(String(p.lastError)).toContain('face GPU 실패');
    // CPU로 감지가 된다
    const frame = p.detect(VIDEO_READY, 100);
    expect(frame.face?.landmarks).toHaveLength(FACE_LANDMARK_COUNT);
  });

  it('CPU도 실패하면 error를 보내고 reject', async () => {
    const { deps } = fakeDeps({ hand: ['GPU', 'CPU'] });
    const p = createMediapipeProvider(deps);
    const statuses: ProviderStatus[] = [];
    await expect(p.load((s) => statuses.push(s))).rejects.toThrow('hand CPU 실패');
    expect(statuses).toEqual(['loading', 'error']);
    expect(p.detect(VIDEO_READY, 1)).toEqual({ t: 1, face: null, hands: [] });
  });

  it('로딩 중에 close되면 만든 객체를 닫는다', async () => {
    const { deps, log } = fakeDeps();
    const p = createMediapipeProvider(deps);
    const loading = p.load(() => {});
    p.close();
    await loading;
    expect(log.closed.sort()).toEqual(['face:GPU', 'hand:GPU']);
  });
});

describe('MediapipeProvider: detect', () => {
  it('결과를 Frame으로 바꾼다 (blendshape 이름, 행렬 16개, handedness)', async () => {
    const { deps } = fakeDeps();
    const p = createMediapipeProvider(deps);
    await load(p);
    const frame = p.detect(VIDEO_READY, 10);
    expect(frame.t).toBe(10);
    expect(frame.face?.blendshapes).toEqual({ jawOpen: 0.25, mouthRollLower: 0.75 });
    expect(frame.face?.matrix).toHaveLength(16);
    expect(frame.face?.landmarks[0]).toEqual([0.5, 0.5, 0]);
    expect(frame.hands.map((h) => h.handedness)).toEqual(['Left', 'Right']);
    expect(frame.hands[0]?.landmarks).toHaveLength(HAND_LANDMARK_COUNT);
  });

  it('reuseHands면 Hand 추론을 건너뛰고 직전 손 결과를 쓴다', async () => {
    const { deps, log } = fakeDeps();
    const p = createMediapipeProvider(deps);
    await load(p);
    const a = p.detect(VIDEO_READY, 10);
    const b = p.detect(VIDEO_READY, 20, { reuseHands: true });
    expect(log.handDetects).toBe(1);
    expect(b.hands).toEqual(a.hands);
    // DEC-056: 재사용한 프레임에만 표시를 단다
    expect(a.meta?.handsReused).toBeUndefined();
    expect(b.meta?.handsReused).toBe(true);
    const c = p.detect(VIDEO_READY, 30);
    expect(c.meta?.handsReused).toBeUndefined();
    expect(log.handDetects).toBe(2);
  });

  it('timestamp를 엄격히 증가시킨다 (같은 t가 두 번 와도)', async () => {
    const { deps, log } = fakeDeps();
    const p = createMediapipeProvider(deps);
    await load(p);
    p.detect(VIDEO_READY, 50);
    p.detect(VIDEO_READY, 50);
    p.detect(VIDEO_READY, 49);
    expect(log.timestamps).toEqual([50, 51, 52]);
  });

  it('video가 없거나 준비 전이면 빈 프레임', async () => {
    const { deps } = fakeDeps();
    const p = createMediapipeProvider(deps);
    await load(p);
    expect(p.detect(null, 5)).toEqual({ t: 5, face: null, hands: [] });
    const notReady = { readyState: 1, HAVE_CURRENT_DATA: 2 } as unknown as HTMLVideoElement;
    expect(p.detect(notReady, 6)).toEqual({ t: 6, face: null, hands: [] });
  });

  it('얼굴이 없으면 face null, handedness가 Left/Right가 아니면 버린다', () => {
    expect(toFaceResult({ faceLandmarks: [], faceBlendshapes: [], facialTransformationMatrixes: [] })).toBeNull();
    expect(toHandResults(handResult(['Left', '']))).toHaveLength(1);
  });

  it('모델·WASM 경로는 페이지 기준 로컬 경로(../../models/)이고 네트워크 주소가 아니다', () => {
    const dev = modelPaths('http://localhost:5173/dev/recorder/index.html');
    expect(dev).toEqual({
      wasmBase: 'http://localhost:5173/models/wasm',
      face: 'http://localhost:5173/models/face_landmarker.task',
      hand: 'http://localhost:5173/models/hand_landmarker.task',
    });
    const built = modelPaths('file:///C:/app/out/renderer/windows/detector/index.html');
    expect(built.face).toBe('file:///C:/app/out/renderer/models/face_landmarker.task');
  });
});

describe('MockProvider', () => {
  const fixture = buildFixture({
    name: 'synthetic/test',
    label: { habit: null, expected: 'negative' },
    fps: 10,
    seconds: 0.3,
    scene: (_t, i) => ({ face: frontalFace(), hands: i === 1 ? [placeHand({ handedness: 'Right', wrist: [0.5, 0.9] })] : [] }),
  });

  it('픽스처 프레임을 차례로 재생하고, 간격은 1000/fps, t는 첫 detect 시각 + 픽스처 t', async () => {
    const p = createMockProvider(async () => fixture);
    expect(await load(p)).toEqual(['loading', 'ready']);
    expect(p.needsCamera).toBe(false);
    expect(p.frameIntervalMs).toBe(100);
    const frames = [p.detect(null, 1000), p.detect(null, 1103), p.detect(null, 1199)];
    expect(frames.map((f) => f.t)).toEqual([1000, 1100, 1200]);
    expect(frames.map((f) => f.hands.length)).toEqual([0, 1, 0]);
    expect(p.played).toBe(3);
  });

  it('끝나면 얼굴 없는 프레임, t는 줄어들지 않는다', async () => {
    const p = createMockProvider(async () => fixture);
    await load(p);
    for (let i = 0; i < fixture.frames.length; i++) p.detect(null, 1000 + i * 100);
    expect(p.finished).toBe(true);
    const after = p.detect(null, 1150);
    expect(after).toEqual({ t: 1200, face: null, hands: [] });
    expect(p.detect(null, 1500)).toEqual({ t: 1500, face: null, hands: [] });
  });

  it('픽스처를 못 읽으면 error 후 reject', async () => {
    const p = createMockProvider(() => Promise.reject(new Error('없음')));
    const statuses: ProviderStatus[] = [];
    await expect(p.load((s) => statuses.push(s))).rejects.toThrow('없음');
    expect(statuses).toEqual(['loading', 'error']);
  });

  it('?fast=1은 재생 속도를 바꾸지 않는다: 공급자는 fast를 모르고, fast는 timing()의 시간 값에만 적용된다 (DEC-033)', async () => {
    const p = createMockProvider(async () => SYNTHETIC['synthetic/neutral']!());
    await load(p);
    expect(p.frameIntervalMs).toBe(1000 / p.fixture!.fps);
  });
});

describe('감지 루프: fps와 Hand 격프레임', () => {
  it('FpsMeter는 창(fpsWindowMs)마다 fps를 낸다', () => {
    const m = new FpsMeter(1000);
    const out: (number | null)[] = [];
    for (let t = 0; t <= 1000; t += 100) out.push(m.tick(t));
    expect(out.slice(0, -1).every((v) => v === null)).toBe(true);
    expect(out.at(-1)).toBeCloseTo(10);
  });

  it(`fps < minFps(${thresholds.perf.minFps})이면 Hand를 한 프레임 걸러 추론, 회복하면 매 프레임`, () => {
    const s = new HandSkipPolicy(15);
    expect([s.nextReuseHands(), s.nextReuseHands()]).toEqual([false, false]);
    s.update(10);
    expect(s.active).toBe(true);
    expect([s.nextReuseHands(), s.nextReuseHands(), s.nextReuseHands(), s.nextReuseHands()]).toEqual([false, true, false, true]);
    s.update(20);
    expect(s.active).toBe(false);
    expect([s.nextReuseHands(), s.nextReuseHands()]).toEqual([false, false]);
  });

  it('startDetection: loading → running, 프레임 전달, fps가 낮으면 reuseHands로 부른다, stop → idle', async () => {
    let now = 0;
    const queue: (() => void)[] = [];
    const calls: boolean[] = [];
    const frames: Frame[] = [];
    const statuses: DetectionStatus[] = [];
    let closed = false;
    const provider: LandmarkProvider = {
      needsCamera: false,
      async load(onStatus) {
        onStatus('loading');
        onStatus('gpu-failed-cpu');
      },
      detect(_v, t, o) {
        calls.push(o?.reuseHands ?? false);
        return { t, face: null, hands: [] };
      },
      close: () => {
        closed = true;
      },
    };
    const d = startDetection({
      provider,
      video: null,
      now: () => now,
      scheduler: (cb) => {
        queue.push(cb);
        return () => {};
      },
      onFrame: (f) => frames.push(f),
      onStatus: (s) => statuses.push(s),
    });
    await d.started;
    expect(statuses[0]?.sessionState).toBe('loading');
    // 로드가 끝나도 첫 프레임 전에는 loading
    expect(statuses.at(-1)).toMatchObject({ sessionState: 'loading', providerStatus: 'gpu-failed-cpu' });
    expect(frames).toHaveLength(0);
    // 10fps로 2초: 첫 창(1초)이 끝나면 격프레임 시작
    for (let i = 0; i < 21; i++) {
      queue.shift()!();
      now += 100;
    }
    expect(frames).toHaveLength(21);
    expect(statuses.find((s) => s.sessionState === 'running')).toMatchObject({ providerStatus: 'gpu-failed-cpu' });
    const fpsStatus = statuses.find((s) => s.fps > 0)!;
    expect(fpsStatus.fps).toBeCloseTo(10);
    expect(fpsStatus.handsEveryOther).toBe(true);
    expect(calls.slice(0, 11).every((c) => !c)).toBe(true);
    expect(calls.slice(11, 15)).toEqual([false, true, false, true]);
    d.stop();
    expect(closed).toBe(true);
    expect(statuses.at(-1)?.sessionState).toBe('idle');
  });

  it('startDetection: 카메라를 못 열어도 running, 프레임에 meta.cameraError', async () => {
    const queue: (() => void)[] = [];
    const frames: Frame[] = [];
    const provider: LandmarkProvider = {
      needsCamera: true,
      async load(onStatus) {
        onStatus('ready');
      },
      detect: (_v, t) => ({ t, face: null, hands: [] }),
      close: () => {},
    };
    const d = startDetection({
      provider,
      video: {} as HTMLVideoElement,
      now: () => 0,
      openCamera: async () => ({ ok: false, error: 'NotAllowedError' }),
      brightness: null,
      scheduler: (cb) => {
        queue.push(cb);
        return () => {};
      },
      onFrame: (f) => frames.push(f),
    });
    await d.started;
    queue.shift()!();
    expect(frames[0]?.meta).toEqual({ cameraError: 'NotAllowedError' });
    d.stop();
  });

  it('startDetection: 모델 로드 실패면 error', async () => {
    const statuses: DetectionStatus[] = [];
    const provider: LandmarkProvider = {
      needsCamera: false,
      async load(onStatus) {
        onStatus('loading');
        onStatus('error');
        throw new Error('x');
      },
      detect: (_v, t) => ({ t, face: null, hands: [] }),
      close: () => {},
    };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const d = startDetection({ provider, video: null, onStatus: (s) => statuses.push(s), scheduler: () => () => {} });
    await d.started;
    spy.mockRestore();
    expect(statuses.at(-1)).toMatchObject({ sessionState: 'error', providerStatus: 'error' });
  });

  it('밝기는 RGBA 평균 휘도 0~1', () => {
    expect(meanLuminance([255, 255, 255, 255, 0, 0, 0, 255])).toBeCloseTo(0.5);
    expect(meanLuminance([])).toBe(0);
  });
});

describe('SPEC 4.2 랜드마크 번호를 @mediapipe/tasks-vision 연결 상수와 대조', () => {
  const points = (c: { start: number; end: number }[]) => new Set(c.flatMap((e) => [e.start, e.end]));
  const chain = (c: { start: number; end: number }[], from: number, to: number): number[] => {
    // from에서 to까지 연결을 따라간다
    const next = new Map<number, number[]>();
    for (const { start, end } of c) {
      next.set(start, [...(next.get(start) ?? []), end]);
    }
    const walk = (node: number, path: number[]): number[] | null => {
      if (node === to) return path;
      for (const n of next.get(node) ?? []) {
        const r = walk(n, [...path, n]);
        if (r) return r;
      }
      return null;
    };
    return walk(from, [from]) ?? [];
  };

  it('얼굴 윤곽(FACE_OVAL)과 234/454/152', () => {
    expect(FaceLandmarker.FACE_LANDMARKS_FACE_OVAL.map((e) => e.start)).toEqual(FACE_OVAL);
    for (const i of [FACE.widthLeft, FACE.widthRight, FACE.chin]) expect(FACE_OVAL).toContain(i);
    // 152는 윤곽에서 10(이마 위)의 정반대
    expect(FACE_OVAL.indexOf(FACE.chin)).toBe(FACE_OVAL.length / 2);
  });

  it('입술 윤곽: 바깥 61→291 (윗 0, 아래 17), 안쪽 78→308 (윗 13, 아래 14)', () => {
    const lips = FaceLandmarker.FACE_LANDMARKS_LIPS;
    // 라이브러리 연결은 61→…→291 방향으로 저장되어 있다
    const all = [LIPS_OUTER_UPPER, LIPS_OUTER_LOWER, LIPS_INNER_UPPER, LIPS_INNER_LOWER];
    for (const contour of all) {
      for (let k = 0; k + 1 < contour.length; k++) {
        expect(lips.some((e) => e.start === contour[k] && e.end === contour[k + 1])).toBe(true);
      }
    }
    expect(LIPS_OUTER_UPPER).toContain(FACE.upperLipOuter);
    expect(LIPS_OUTER_LOWER).toContain(FACE.lowerLipOuter);
    expect(LIPS_INNER_UPPER).toContain(FACE.upperLipInner);
    expect(LIPS_INNER_LOWER).toContain(FACE.lowerLipInner);
    expect([LIPS_OUTER_UPPER[0], LIPS_OUTER_UPPER.at(-1)]).toEqual([FACE.mouthLeft, FACE.mouthRight]);
    expect(points(lips).size).toBe(40);
  });

  it('얼굴 연결 상수의 최대 번호 + 1 = 478 (홍채 포함)', () => {
    const iris = [...FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS, ...FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS];
    expect(Math.max(...points(iris)) + 1).toBe(FACE_LANDMARK_COUNT);
  });

  it('손: 손목 0에서 각 손가락 끝(4, 8, 12, 16, 20)까지 사슬, MCP 5/9/13/17', () => {
    const c = HandLandmarker.HAND_CONNECTIONS;
    expect(Math.max(...points(c)) + 1).toBe(HAND_LANDMARK_COUNT);
    expect(HAND_TIPS).toEqual([HAND.thumbTip, HAND.indexTip, HAND.middleTip, HAND.ringTip, HAND.pinkyTip]);
    HAND_FINGERS.forEach((finger, f) => {
      const tip = HAND_TIPS[f]!;
      // 손 끝은 더 이어지는 연결이 없다
      expect(c.some((e) => e.start === tip)).toBe(false);
      // 손가락 뿌리에서 끝까지 한 줄로 이어진다
      expect(chain(c, finger[0]!, tip)).toEqual([...finger]);
    });
    // 손목은 엄지 뿌리(1), 검지 MCP(5), 새끼 MCP(17)와 바로 이어지고, MCP끼리는 손바닥으로 이어진다(5-9-13-17)
    const fromWrist = c.filter((e) => e.start === HAND.wrist).map((e) => e.end).sort((a, b) => a - b);
    expect(fromWrist).toEqual([1, 5, 17]);
    expect(chain(c, 5, 17)).toEqual([...HAND_MCPS]);
    expect(HAND_FINGERS.slice(1).map((f) => f[0])).toEqual([...HAND_MCPS]);
  });
});
