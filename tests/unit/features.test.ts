// 특징 계산 (SPEC 4.2, task-03): geometry, smoothing, faceZones, headPose, handShape, motion, computeFeatures.
// 녹화 픽스처로 blendshape 이름과 변환 행렬(column-major, roll 부호)을 확인한다(task-02에서 넘긴 확인).
import { describe, expect, it } from 'vitest';
import { thresholds, type Thresholds } from '../../src/config/thresholds';
import {
  buildZones,
  distanceToLips,
  faceFrameOf,
  imageAspect,
  inChinZone,
  inInnerMouth,
  inLipArea,
  inSideBand,
  inSupportZone,
  toFace,
} from '../../src/features/faceZones';
import { angleFromUpDeg, distanceToPolyline, expandPolygon, pointInPolygon, spread, type Vec2 } from '../../src/features/geometry';
import { handShape } from '../../src/features/handShape';
import { headPose, poseFromMatrix, rollFromLandmarks } from '../../src/features/headPose';
import { computeFeatures, createFeatureHistory } from '../../src/features/index';
import { MotionWindow } from '../../src/features/motion';
import { EmaFilter, FrameSmoother, OneEuroFilter } from '../../src/features/smoothing';
import { BLENDSHAPE, FACE, FACE_MATRIX_SIZE } from '../../src/shared/mediapipe';
import type { Frame } from '../../src/shared/types';
import { listFixtureFiles, loadFixtureFile, RECORDED_DIR } from '../fixtures/load';
import { ASPECT, facePoint, frontalFace, placeHandOnFace, rollMatrix } from '../fixtures/synthetic/build';

const th = thresholds as unknown as Thresholds;

describe('geometry', () => {
  const square: Vec2[] = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  it('점-다각형 포함', () => {
    expect(pointInPolygon([0.5, 0.5], square)).toBe(true);
    expect(pointInPolygon([1.5, 0.5], square)).toBe(false);
  });
  it('다각형 확장: 기준점에서 바깥으로 amount만큼', () => {
    const big = expandPolygon(square, Math.SQRT2 / 2);
    expect(big[0]![0]).toBeCloseTo(-0.5);
    expect(big[2]![1]).toBeCloseTo(1.5);
    expect(pointInPolygon([1.3, 0.5], big)).toBe(true);
  });
  it('꺾은선 거리, 위쪽 기준 각도, 흩어짐', () => {
    expect(distanceToPolyline([0.5, 2], square, true)).toBeCloseTo(1);
    expect(angleFromUpDeg([0, -1])).toBeCloseTo(0);
    expect(angleFromUpDeg([1, 0])).toBeCloseTo(90);
    expect(angleFromUpDeg([-1, 0])).toBeCloseTo(-90);
    expect(spread([[0, 0], [2, 0]])).toBeCloseTo(1);
  });
});

describe('smoothing', () => {
  const noisy = (i: number) => 0.5 + (i % 2 === 0 ? 0.01 : -0.01);
  it('One Euro: 정지한 점의 떨림을 줄이고, 이동하면 따라간다', () => {
    const f = new OneEuroFilter(th.smoothing.oneEuro);
    let out = 0;
    for (let i = 0; i < 60; i++) out = f.filter(noisy(i), i * 40);
    expect(Math.abs(out - 0.5)).toBeLessThan(0.005);
    for (let i = 60; i < 90; i++) out = f.filter(0.8, i * 40);
    expect(out).toBeCloseTo(0.8, 2);
  });
  it('EMA: alpha 비율로 섞는다', () => {
    const f = new EmaFilter(0.5);
    f.filter(0);
    expect(f.filter(1)).toBeCloseTo(0.5);
  });
  it('FrameSmoother: 얼굴이 사라지면 상태를 버리고 다시 시작한다', () => {
    const sm = new FrameSmoother('oneEuro', th.smoothing);
    const a = frontalFace({ center: [0.5, 0.45] });
    const b = frontalFace({ center: [0.6, 0.45] });
    sm.smooth({ t: 0, face: a, hands: [] });
    sm.smooth({ t: 40, face: null, hands: [] });
    const out = sm.smooth({ t: 80, face: b, hands: [] });
    expect(out.face!.landmarks[FACE.chin]![0]).toBeCloseTo(b.landmarks[FACE.chin]![0]);
  });
});

describe('faceZones', () => {
  const face = frontalFace();
  const ff = faceFrameOf(face.landmarks, ASPECT)!;
  const local = (i: number) => toFace(ff, face.landmarks[i]!);
  const z = buildZones(local, th);

  it('얼굴 좌표계: 턱 끝이 원점, 234→454가 +x, 단위는 얼굴 너비', () => {
    expect(local(FACE.chin)[0]).toBeCloseTo(0);
    expect(local(FACE.chin)[1]).toBeCloseTo(0);
    expect(local(FACE.widthRight)[0] - local(FACE.widthLeft)[0]).toBeCloseTo(1);
    expect(imageAspect(th)).toBeCloseTo(ASPECT);
  });

  it('innerMouth는 안쪽 입술 윤곽(78→308, 13/14), lipOuter는 바깥 윤곽(61→291, 0/17)으로 만든다', () => {
    const open = frontalFace({ mouthOpen: 0.1 });
    const off = faceFrameOf(open.landmarks, ASPECT)!;
    const zo = buildZones((i) => toFace(off, open.landmarks[i]!), th);
    const mid = toFace(off, open.landmarks[FACE.upperLipInner]!);
    const low = toFace(off, open.landmarks[FACE.lowerLipInner]!);
    const center: Vec2 = [(mid[0] + low[0]) / 2, (mid[1] + low[1]) / 2];
    expect(inInnerMouth(center, zo)).toBe(true);
    expect(zo.innerMouth).toContainEqual(mid);
    expect(zo.lipOuter).toContainEqual(toFace(off, open.landmarks[FACE.upperLipOuter]!));
    expect(zo.lipOuter).toContainEqual(toFace(off, open.landmarks[FACE.lowerLipOuter]!));
    // 바깥 윤곽(0)은 안쪽 윤곽 밖에 있다
    expect(inInnerMouth(toFace(off, open.landmarks[FACE.upperLipOuter]!), zo)).toBe(false);
  });

  it('lipOutline 띠: 바깥 윤곽선 ± lipBand', () => {
    const lower = local(FACE.lowerLipOuter);
    expect(inLipArea([lower[0], lower[1] + th.zones.lipBand * 0.9], z, th)).toBe(true);
    expect(inLipArea([lower[0], lower[1] + th.zones.lipBand * 1.5], z, th)).toBe(false);
    expect(distanceToLips(z.mouthCenter, z)).toBe(0);
  });

  it('chinZone: 아랫입술 아래 ~ 턱 끝 아래 chinBelow, 좌우 볼 아래쪽', () => {
    expect(inChinZone([0, 0.5 * th.zones.chinBelow], z)).toBe(true); // 턱 끝 바로 아래
    expect(inChinZone([0, 1.5 * th.zones.chinBelow], z)).toBe(false); // 너무 아래
    expect(inChinZone([0.45, -0.15], z)).toBe(true); // 볼 아래쪽 턱선
    expect(inChinZone([0, -0.6], z)).toBe(false); // 코·눈 높이
    expect(inChinZone(z.mouthCenter, z)).toBe(false); // 입 안은 턱 구역이 아님
  });

  it('얼굴 옆선 띠 (DEC-036, lesson 001): 광대선 아래 옆선 ± sideBand, 받침 구역 = chinZone 또는 옆선 띠', () => {
    const band = th.zones.sideBand;
    // 옆선은 454 → 턱 끝 → 234, 광대선 = 234·454 높이
    expect(z.sideOutline[0]).toEqual(local(FACE.widthRight));
    expect(z.sideOutline.at(-1)).toEqual(local(FACE.widthLeft));
    expect(z.cheekLineY).toBeCloseTo(local(FACE.widthRight)[1]);
    // 광대선 아래·입꼬리 위의 옆선 점 (광대 쪽 받침): chinZone 밖이지만 받침 구역
    const cheek = z.sideOutline[2]!;
    expect(cheek[1]).toBeGreaterThan(z.cheekLineY);
    expect(inChinZone(cheek, z)).toBe(false);
    expect(inSideBand(cheek, z, th)).toBe(true);
    expect(inSupportZone(cheek, z, th)).toBe(true);
    // 윤곽 안쪽 띠 너비 이내도 받침 구역
    expect(inSupportZone([cheek[0] - band * 0.5, cheek[1]], z, th)).toBe(true);
    // 같은 높이에서 옆선 밖 0.4 → 받침 아님 (휴대폰 든 손 위치)
    expect(inSupportZone([cheek[0] + 0.4, cheek[1]], z, th)).toBe(false);
    // 광대선보다 위 → 옆선에 가까워도 받침 아님
    const top = local(FACE.widthRight);
    expect(inSupportZone([top[0], z.cheekLineY - band * 0.5], z, th)).toBe(false);
    // 입 가운데는 옆선 띠가 아님
    expect(inSideBand(z.mouthCenter, z, th)).toBe(false);
    // 기존 chinZone은 그대로 받침 구역
    expect(inSupportZone([0, 0.5 * th.zones.chinBelow], z, th)).toBe(true);
  });

  it('머리가 기울어도 얼굴 좌표계의 구역은 같다', () => {
    const opts = { rollDeg: 20 };
    const tilted = frontalFace(opts);
    const tf = faceFrameOf(tilted.landmarks, ASPECT)!;
    const p = facePoint(opts, 0.45, -0.15);
    const q = toFace(tf, [p[0], p[1], 0]);
    expect(q[0]).toBeCloseTo(0.45);
    expect(q[1]).toBeCloseTo(-0.15);
  });
});

describe('headPose', () => {
  it('roll 부호: 양수 = 머리 위쪽이 454 쪽(화면 오른쪽). 행렬과 랜드마크가 같다', () => {
    const face = frontalFace({ rollDeg: 15 });
    expect(poseFromMatrix(rollMatrix(15)).rollDeg).toBeCloseTo(15);
    expect(rollFromLandmarks(face.landmarks, ASPECT)).toBeCloseTo(15);
    expect(headPose(face.landmarks, null, ASPECT)).toMatchObject({ source: 'landmarks', pitchDeg: null });
  });
});

describe('handShape / motion', () => {
  it('손가락 방향과 손바닥 중심 (얼굴 좌표계)', () => {
    const faceOpts = {};
    const face = frontalFace(faceOpts);
    const ff = faceFrameOf(face.landmarks, ASPECT)!;
    const hand = handShape(placeHandOnFace(faceOpts, { handedness: 'Left', wrist: [0.2, 0.1], angleDeg: 40 }), ff);
    expect(hand.wrist[0]).toBeCloseTo(0.2);
    expect(hand.wrist[1]).toBeCloseTo(0.1);
    // 중지 MCP는 손 방향 축에서 옆으로 약간 비켜 있어(합성 손 모양) 손 방향 40도와 몇 도 차이 난다
    expect(Math.abs(hand.fingerAngleDeg - 40)).toBeLessThan(8);
    expect(hand.size).toBeGreaterThan(0.3);
  });

  it('MotionWindow: 창 밖 표본을 버리고 흩어짐·방향 전환을 센다', () => {
    const w = new MotionWindow(1000);
    for (let i = 0; i <= 20; i++) w.push(i * 100, [i % 2 === 0 ? 0 : 0.1, 0]);
    expect(w.count).toBe(11);
    expect(w.std(3)).toBeCloseTo(0.05, 2);
    expect(w.reversals(3, 0.05)).toBe(9);
    expect(w.reversals(3, 0.2)).toBe(0);
    expect(new MotionWindow(1000).std(3)).toBeNull();
  });

  it('MotionWindow: 초당 방향 전환 횟수 (task-04)', () => {
    const w = new MotionWindow(1000);
    for (let i = 0; i <= 10; i++) w.push(i * 100, [i % 2 === 0 ? 0 : 0.1, 0]);
    expect(w.spanMs).toBe(1000);
    expect(w.reversalsPerSecond(3, 0.05)).toBeCloseTo(9);
    expect(new MotionWindow(1000).reversalsPerSecond(3, 0.05)).toBeNull();
  });

  it('computeFeatures: 손끝 5개·집기 중점의 움직임과 말하는 중 (task-04)', () => {
    const h = createFeatureHistory(th);
    const faceOpts = {};
    let f = null;
    for (let t = 0; t <= 500; t += 50) {
      const dx = t % 100 === 0 ? 0 : 0.01;
      f = computeFeatures({ t, face: frontalFace(), hands: [placeHandOnFace(faceOpts, { handedness: 'Right', wrist: [-0.3 + dx, 0.1], angleDeg: -30 })] }, h);
    }
    const hand = f!.hands[0]!;
    expect(hand.tipMotion).toHaveLength(5);
    expect(hand.tipMotion[1]!.std).toBeGreaterThan(0);
    expect(hand.pinchMotion.std).toBeGreaterThan(0);
    expect(hand.pinchMid[0]).toBeCloseTo((hand.tips[0]![0] + hand.tips[1]![0]) / 2);
    expect(f!.mouth.talking).toBe(false);
  });

  it('computeFeatures: 얼굴이 없으면 null, 있으면 손별 특징', () => {
    const h = createFeatureHistory(th);
    expect(computeFeatures({ t: 0, face: null, hands: [] }, h)).toBeNull();
    const faceOpts = {};
    const frame: Frame = { t: 0, face: frontalFace(), hands: [placeHandOnFace(faceOpts, { handedness: 'Right', wrist: [-0.3, 0.1], angleDeg: -30 })] };
    const f = computeFeatures(frame, h)!;
    expect(f.hands).toHaveLength(1);
    expect(f.hands[0]!.side).toBe(-1);
    expect(f.headMotion).toBeNull(); // 표본 1개
  });
});

describe('녹화 픽스처의 실제 출력 확인 (task-02에서 넘긴 확인)', () => {
  const fixtures = listFixtureFiles(RECORDED_DIR).map(loadFixtureFile);

  it('녹화 픽스처가 있다', () => {
    expect(fixtures.length).toBeGreaterThan(0);
  });

  it('blendshape 5개 이름이 실제 얼굴 출력에 들어 있다', () => {
    for (const fx of fixtures) {
      const face = fx.frames.find((f) => f.face)?.face;
      expect(face, fx.name).toBeTruthy();
      for (const name of Object.values(BLENDSHAPE)) expect(face!.blendshapes, `${fx.name} ${name}`).toHaveProperty(name);
    }
  });

  it('변환 행렬은 column-major다: 평행 이동이 12~14번, 3·7·11번은 0, 15번은 1', () => {
    for (const fx of fixtures) {
      for (const f of fx.frames) {
        const m = f.face?.matrix;
        if (!m) continue;
        expect(m).toHaveLength(FACE_MATRIX_SIZE);
        expect([m[3], m[7], m[11], m[15]]).toEqual([0, 0, 0, 1]);
        expect(Math.abs(m[14]!)).toBeGreaterThan(1); // 카메라 앞 z 거리 (cm 단위 정도)
      }
    }
  });

  it('행렬 roll은 랜드마크 234→454 기울기와 부호·크기가 같다 (평균 차이 2도 이하)', () => {
    let sum = 0;
    let n = 0;
    for (const fx of fixtures) {
      for (const f of fx.frames) {
        if (!f.face?.matrix) continue;
        sum += Math.abs(poseFromMatrix(f.face.matrix).rollDeg - rollFromLandmarks(f.face.landmarks, ASPECT));
        n += 1;
      }
    }
    expect(n).toBeGreaterThan(0);
    expect(sum / n).toBeLessThan(2);
  });
});
