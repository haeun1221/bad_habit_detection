// 녹화한 프레임 → 픽스처 (SPEC 9장). 순수 함수. 좌표만 저장하고 영상은 저장하지 않는다.
import { thresholds } from '../../config/thresholds';
import { RECORDED_PREFIX } from '../../shared/fixtureFormat';
import { FIXTURE_VERSION, type Fixture, type FixtureLabel, type Frame, type Vec3 } from '../../shared/types';

const MS_PER_SECOND = 1000;

function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

function roundVec(p: Vec3, decimals: number): Vec3 {
  return [roundTo(p[0], decimals), roundTo(p[1], decimals), roundTo(p[2], decimals)];
}

/** 파일 크기를 줄이려고 좌표·blendshape·행렬을 반올림하고, t를 녹화 시작 기준으로 바꾼다 */
export function toFixtureFrame(frame: Frame, startT: number): Frame {
  const { coordDecimals: cd, blendshapeDecimals: bd } = thresholds.recorder;
  const out: Frame = {
    t: Math.round(frame.t - startT),
    face: frame.face && {
      landmarks: frame.face.landmarks.map((p) => roundVec(p, cd)),
      blendshapes: Object.fromEntries(Object.entries(frame.face.blendshapes).map(([k, v]) => [k, roundTo(v, bd)])),
      matrix: frame.face.matrix && frame.face.matrix.map((v) => roundTo(v, cd)),
    },
    hands: frame.hands.map((h) => ({ handedness: h.handedness, landmarks: h.landmarks.map((p) => roundVec(p, cd)) })),
  };
  if (frame.meta) {
    const meta = { ...frame.meta };
    if (meta.brightness !== undefined) meta.brightness = roundTo(meta.brightness, bd);
    out.meta = meta;
  }
  return out;
}

export interface RecordedFixtureInput {
  /** 파일 이름 (예: chinrest-01) */
  name: string;
  label: FixtureLabel;
  note: string;
  /** 감지 루프에서 받은 프레임 (t는 performance.now 기준) */
  frames: Frame[];
}

/** 녹화 프레임으로 픽스처를 만든다. fps는 실제 평균 처리 fps(반올림, 최소 1) */
export function buildRecordedFixture(input: RecordedFixtureInput): Fixture {
  const startT = input.frames[0]?.t ?? 0;
  const frames = input.frames.map((f) => toFixtureFrame(f, startT));
  const durationMs = frames.length > 1 ? frames[frames.length - 1]!.t : 0;
  const fps = durationMs > 0 ? Math.max(1, Math.round(((frames.length - 1) * MS_PER_SECOND) / durationMs)) : 1;
  return {
    version: FIXTURE_VERSION,
    name: `${RECORDED_PREFIX}${input.name}`,
    kind: 'recorded',
    label: input.label,
    note: input.note,
    fps,
    frames,
  };
}
