// 얼굴 좌표계와 얼굴 구역 (SPEC 4.2).
//
// 얼굴 좌표계: 원점 = 턱 끝(152), x축 = 234→454 방향(정면·반전 없는 영상에서 화면 오른쪽), y축 = x축에 수직인 아래쪽
// (이마 → 턱). 단위 = 얼굴 너비(234–454 거리). 머리가 기울어도(roll) 구역 판정이 같도록 얼굴에 붙인 좌표계다.
// MediaPipe 정규화 좌표는 x를 영상 너비, y를 영상 높이로 나눈 값이라 거리를 재기 전에 x에 영상 가로세로비를 곱한다.
// 가로세로비는 웹캠 요청 크기(thresholds.camera.width / height)를 쓴다.
//
// 구역(모두 얼굴 좌표계):
// - innerMouth: 안쪽 입술 윤곽(78→308, LIPS_INNER_*) 다각형
// - lipOuter: 바깥 입술 윤곽(61→291, LIPS_OUTER_*) 다각형. lipOutline 띠 = 이 윤곽선 ± zones.lipBand
// - chinZone: 아랫입술 바깥 윤곽 아래 ~ 턱 끝 아래 zones.chinBelow, 좌우로는 입꼬리 높이 아래의 볼 아래쪽(턱선을 zones.chinBelow만큼
//   바깥으로 넓힘)까지의 다각형
// - sideOutline(얼굴 옆선, DEC-036): FACE_OVAL의 454 → 턱 끝(152) → 234 구간. 얼굴 옆선 띠 = 광대선(234·454 높이)보다
//   아래에 있으면서 이 선에서 zones.sideBand 이내인 영역(윤곽 안팎 모두). 받침 구역(supportZone) = chinZone 또는 얼굴 옆선 띠
import type { Thresholds } from '../config/thresholds';
import { FACE, FACE_OVAL, LIPS_INNER_LOWER, LIPS_INNER_UPPER, LIPS_OUTER_LOWER, LIPS_OUTER_UPPER } from '../shared/mediapipe';
import type { Vec3 } from '../shared/types';
import { centroid, distance, distanceToPolyline, expandPolygon, pointInPolygon, type Vec2 } from './geometry';

export interface FaceFrame {
  /** 영상 가로세로비 (x에 곱한다) */
  aspect: number;
  /** 원점(턱 끝), 가로세로비를 맞춘 영상 좌표 */
  origin: Vec2;
  ux: Vec2;
  uy: Vec2;
  /** 얼굴 너비, 가로세로비를 맞춘 영상 좌표 단위 */
  width: number;
}

/** 영상 가로세로비 (너비/높이) */
export function imageAspect(th: Thresholds): number {
  return th.camera.width / th.camera.height;
}

/** 가로세로비를 맞춘 영상 좌표 (x에 aspect를 곱함) */
export function toImage(p: Vec3, aspect: number): Vec2 {
  return [p[0] * aspect, p[1]];
}

export function faceFrameOf(landmarks: readonly Vec3[], aspect: number): FaceFrame | null {
  const left = landmarks[FACE.widthLeft];
  const right = landmarks[FACE.widthRight];
  const chin = landmarks[FACE.chin];
  if (!left || !right || !chin) return null;
  const a = toImage(left, aspect);
  const b = toImage(right, aspect);
  const width = distance(a, b);
  if (!(width > 0)) return null;
  const ux: Vec2 = [(b[0] - a[0]) / width, (b[1] - a[1]) / width];
  const uy: Vec2 = [-ux[1], ux[0]];
  return { aspect, origin: toImage(chin, aspect), ux, uy, width };
}

/** 정규화 좌표 → 얼굴 좌표계 */
export function toFace(frame: FaceFrame, p: Vec3): Vec2 {
  const x = p[0] * frame.aspect - frame.origin[0];
  const y = p[1] - frame.origin[1];
  return [(x * frame.ux[0] + y * frame.ux[1]) / frame.width, (x * frame.uy[0] + y * frame.uy[1]) / frame.width];
}

export interface FaceZones {
  innerMouth: Vec2[];
  lipOuter: Vec2[];
  chinZone: Vec2[];
  mouthCenter: Vec2;
  /** 턱 끝 = 원점 */
  chin: Vec2;
  /** 얼굴 옆선: FACE_OVAL 454 → 152 → 234 (DEC-036) */
  sideOutline: Vec2[];
  /** 광대선 높이 = 234·454의 y (얼굴 좌표계에서 두 점의 y는 같다). 얼굴 옆선 띠는 이 높이 아래만 */
  cheekLineY: number;
}

/** 윗 윤곽(왼→오) + 아랫 윤곽(오→왼, 양 끝 제외)으로 닫힌 다각형 */
function ring(upper: readonly number[], lower: readonly number[], at: (i: number) => Vec2): Vec2[] {
  return [...upper.map(at), ...lower.slice(1, -1).reverse().map(at)];
}

export function buildZones(local: (index: number) => Vec2, th: Thresholds): FaceZones {
  const innerMouth = ring(LIPS_INNER_UPPER, LIPS_INNER_LOWER, local);
  const lipOuter = ring(LIPS_OUTER_UPPER, LIPS_OUTER_LOWER, local);
  const mouthCenter = centroid(innerMouth);

  // 턱선: 얼굴 윤곽에서 턱 끝(152)을 중심으로 이어지는 점 중 입꼬리(61·291) 높이보다 아래인 것.
  // 순서는 454 쪽(+x) → 턱 끝 → 234 쪽(−x)
  const cornerLeft = local(FACE.mouthLeft);
  const cornerRight = local(FACE.mouthRight);
  const top = (cornerLeft[1] + cornerRight[1]) / 2;
  const chinAt = FACE_OVAL.indexOf(FACE.chin);
  const n = FACE_OVAL.length;
  const arc: Vec2[] = [local(FACE.chin)];
  for (let k = 1; k < n / 2; k++) {
    const p = local(FACE_OVAL[(chinAt + k) % n]!);
    if (p[1] < top) break;
    arc.push(p);
  }
  for (let k = 1; k < n / 2; k++) {
    const p = local(FACE_OVAL[(chinAt - k + n) % n]!);
    if (p[1] < top) break;
    arc.unshift(p);
  }
  // 턱선만 입꼬리 사이 중점에서 바깥으로 zones.chinBelow만큼 넓힌다(아래로는 턱 끝 아래, 옆으로는 볼 아래쪽).
  // 위쪽 경계는 아랫입술 바깥 윤곽(61 → 17 → 291)이다: 가운데는 아랫입술 아래부터, 양옆은 입꼬리 높이부터.
  const anchor: Vec2 = [(cornerLeft[0] + cornerRight[0]) / 2, top];
  const chinZone = [...expandPolygon(arc, th.zones.chinBelow, anchor), ...LIPS_OUTER_LOWER.map(local)];

  // 얼굴 옆선: 턱 끝에서 양쪽으로 234·454까지 (순서는 454 쪽 → 턱 끝 → 234 쪽)
  const sideOutline: Vec2[] = [local(FACE.chin)];
  for (let k = 1; k < n; k++) {
    const idx = FACE_OVAL[(chinAt + k) % n]!;
    sideOutline.push(local(idx));
    if (idx === FACE.widthLeft) break;
  }
  for (let k = 1; k < n; k++) {
    const idx = FACE_OVAL[(chinAt - k + n) % n]!;
    sideOutline.unshift(local(idx));
    if (idx === FACE.widthRight) break;
  }
  const cheekLineY = (local(FACE.widthLeft)[1] + local(FACE.widthRight)[1]) / 2;
  return { innerMouth, lipOuter, chinZone, mouthCenter, chin: [0, 0], sideOutline, cheekLineY };
}

export function inInnerMouth(p: Vec2, z: FaceZones): boolean {
  return pointInPolygon(p, z.innerMouth);
}

/**
 * 안쪽 입술선(innerMouth 경계)에 대한 깊이 (DEC-040, lesson 002): innerMouth 안이면 +경계까지 거리, 밖이면 −경계까지 거리.
 * 깊이 ≥ zones.innerLineBand면 입 안, |깊이| < 띠면 선 위, 깊이 ≤ −띠면 선 바깥.
 */
export function innerMouthDepth(p: Vec2, z: FaceZones): number {
  const d = distanceToPolyline(p, z.innerMouth, true);
  return inInnerMouth(p, z) ? d : -d;
}

/** 바깥 입술 윤곽까지의 거리. 윤곽 안이면 0 */
export function distanceToLips(p: Vec2, z: FaceZones): number {
  return pointInPolygon(p, z.lipOuter) ? 0 : distanceToPolyline(p, z.lipOuter, true);
}

/** 바깥 입술 윤곽 안이거나 윤곽선에서 band(기본 zones.lipBand) 이내 (lipOutline 띠) */
export function inLipArea(p: Vec2, z: FaceZones, th: Thresholds, band: number = th.zones.lipBand): boolean {
  return distanceToLips(p, z) <= band;
}

export function inChinZone(p: Vec2, z: FaceZones): boolean {
  return pointInPolygon(p, z.chinZone);
}

/** 얼굴 옆선까지의 거리 (윤곽 안팎 구분 없음) */
export function distanceToSideOutline(p: Vec2, z: FaceZones): number {
  return distanceToPolyline(p, z.sideOutline);
}

/** 얼굴 옆선 띠 (DEC-036): 광대선 높이 아래이고 얼굴 옆선에서 zones.sideBand 이내 */
export function inSideBand(p: Vec2, z: FaceZones, th: Thresholds): boolean {
  return p[1] >= z.cheekLineY && distanceToSideOutline(p, z) <= th.zones.sideBand;
}

/** 받침 구역 (DEC-036, DEC-037): chinZone 또는 얼굴 옆선 띠 */
export function inSupportZone(p: Vec2, z: FaceZones, th: Thresholds): boolean {
  return inChinZone(p, z) || inSideBand(p, z, th);
}
