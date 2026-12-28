// 펫 마리모 포즈·모션·hit 영역 상수 (SPEC 8.2, 사용자 검수: 펫을 사용자가 만든 마리모 PNG로 교체).
// 판정·동작 기준값이 아니라 펫 그림의 모양·모션 값이라 thresholds.ts가 아니라 이 파일에 둔다(대시보드 theme.ts와 같은 예외).
// DOM·React를 import하지 않는 데이터와 순수 함수다(unit 테스트에서 읽을 수 있게).

import type { PetMotion } from '../../shared/types';

export type PetPose = 'idle' | 'greet' | 'alert' | 'stand' | 'walk';

export const PET_POSES: readonly PetPose[] = ['idle', 'greet', 'alert', 'stand', 'walk'];

/** 한 장 그림으로 그리는 포즈 (walk는 부위 레이어 묶음, DEC-070) */
export const PET_IMAGE_POSES: readonly Exclude<PetPose, 'walk'>[] = ['idle', 'greet', 'alert', 'stand'];

export interface PetPoseState {
  balloonCount: number;
  /** 펫을 누르고 있거나(클릭·드래그) 뗀 직후 greetHoldMs 동안 */
  greeting: boolean;
  /** 움직임 설정 (없으면 still) */
  motion?: PetMotion;
  /** 돌아다니기에서 지금 걷는 중 (메인 pet:walk) */
  walking?: boolean;
}

/**
 * 우선순위 alert > (누르고 있음·드래그) > 움직임. alert = 말풍선이 떠 있음.
 * - 가만히: 누르고 있으면 greet(인사), 아니면 idle.
 * - 돌아다니기(DEC-070): 누르고 있으면 stand(서 있는 자세), 걷는 중이면 walk(팔다리 휘적임), 멈춘 동안 stand.
 */
export function petPose(state: PetPoseState): PetPose {
  if (state.balloonCount > 0) return 'alert';
  const wander = state.motion === 'wander';
  if (state.greeting) return wander ? 'stand' : 'greet';
  if (wander) return state.walking ? 'walk' : 'stand';
  return 'idle';
}

/**
 * 모션 (ms, DIP, deg). prefers-reduced-motion이면 CSS에서 transition·animation을 모두 끈다(즉시 교체).
 * - crossfadeMs: 두 이미지를 겹쳐 opacity로 바꾸는 시간.
 * - greetHoldMs: 클릭·드래그를 끝낸 뒤 greet을 유지하는 시간.
 * - greet: 살짝 들썩(위로 liftDip, scale 만큼 커졌다 돌아옴).
 * - alert: 짧게 튀어오르며(jumpDip) 좌우로 흔들림(shakeDeg).
 * - idle: 다른 포즈에서 돌아올 때 살짝 눌렸다(squashScale) 펴짐.
 */
export const petMotion = {
  crossfadeMs: 220,
  greetHoldMs: 600,
  greet: { durationMs: 360, liftDip: 6, scale: 1.04 },
  alert: { durationMs: 420, jumpDip: 8, shakeDeg: 6, scale: 1.05 },
  idle: { durationMs: 260, squashScale: 0.97 },
  /**
   * 걷기(DEC-070): 왼쪽으로걸어감.png를 부위 레이어(몸통·팔 2·다리 2)로 나눠 관절(어깨·엉덩이)을 축으로 흔든다.
   * 한 주기(periodMs) = 두 걸음. 팔과 다리는 반대 위상(왼팔↔오른다리 같은 위상), 몸은 걸음마다(주기의 반) bobDip만큼 위아래.
   */
  walk: { periodMs: 1_100, armDeg: 12, legDeg: 14, bobDip: 3 },
} as const;

/** 걷기 레이어 (이미지 좌표 px, 495x495). 관절 = 회전 축. 같은 위상 부호: armBack·legFront가 +, armFront·legBack이 − */
export type WalkPart = 'legBack' | 'legFront' | 'armBack' | 'body' | 'armFront';

/** 그리는 순서(뒤 → 앞). armBack(그림 왼쪽 팔)·다리는 몸통 뒤, armFront(그림 오른쪽 팔)는 몸 위에 겹쳐 그려져 있어 몸통 앞 */
export const WALK_PARTS: readonly WalkPart[] = ['legBack', 'legFront', 'armBack', 'body', 'armFront'];

export const walkJoints: Record<Exclude<WalkPart, 'body'>, { x: number; y: number; sign: 1 | -1 }> = {
  armBack: { x: 100, y: 305, sign: 1 },
  armFront: { x: 378, y: 292, sign: -1 },
  legBack: { x: 180, y: 400, sign: -1 },
  legFront: { x: 305, y: 402, sign: 1 },
};

/** 레이어의 CSS 인라인: 관절을 transform-origin(%)으로, 흔들 각도를 --pet-swing으로 */
export function walkPartStyle(part: WalkPart): Record<string, string> {
  if (part === 'body') return {};
  const j = walkJoints[part];
  const deg = part.startsWith('arm') ? petMotion.walk.armDeg : petMotion.walk.legDeg;
  const unit = 100 / PET_IMAGE_PX;
  return { transformOrigin: `${j.x * unit}% ${j.y * unit}%`, '--pet-swing': `${j.sign * deg}deg` };
}

/** CSS 변수(펫 루트 인라인). petView.css의 keyframes가 읽는다 */
export function petMotionStyle(): Record<string, string> {
  const m = petMotion;
  return {
    '--pet-crossfade': `${m.crossfadeMs}ms`,
    '--pet-greet-duration': `${m.greet.durationMs}ms`,
    '--pet-greet-lift': `${-m.greet.liftDip}px`,
    '--pet-greet-scale': String(m.greet.scale),
    '--pet-alert-duration': `${m.alert.durationMs}ms`,
    '--pet-alert-jump': `${-m.alert.jumpDip}px`,
    '--pet-alert-shake': `${m.alert.shakeDeg}deg`,
    '--pet-alert-shake-neg': `${-m.alert.shakeDeg}deg`,
    '--pet-alert-scale': String(m.alert.scale),
    '--pet-idle-duration': `${m.idle.durationMs}ms`,
    '--pet-idle-squash': String(m.idle.squashScale),
    '--pet-walk-period': `${m.walk.periodMs}ms`,
    '--pet-walk-step': `${m.walk.periodMs / 2}ms`,
    '--pet-walk-bob': `${-m.walk.bobDip}px`,
  };
}

/**
 * 포즈 간 크기·위치 맞춤 (사용자 검수: 클릭 전후 크기가 묘하게 다름).
 * 세 PNG(495x495)의 알파로 잰 몸통(새싹 제외 머리 꼭대기 ~ 발 바닥) 세로 범위와 머리 가로 중심(px, 이미지 좌표).
 * idle을 기준으로 다른 포즈 이미지를 scale + translate해 몸통 높이·세로 중심·가로 중심을 idle에 맞춘다.
 */
export const PET_IMAGE_PX = 495;

export const petPoseBody: Record<PetPose, { top: number; bottom: number; cx: number }> = {
  idle: { top: 105, bottom: 458, cx: 245 },
  greet: { top: 135, bottom: 480, cx: 243 },
  alert: { top: 81, bottom: 433, cx: 244 },
  // DEC-070: 서있는자세.png·왼쪽으로걸어감.png를 기존과 같은 방식(원본 794x1123에서 495x495, 배율 없이)으로 잘랐다.
  // 기존 세 장의 자른 자리는 (150, 265), 두 장은 발이 잘리지 않게 (150, 270). 몸통 높이가 같아(376px) 두 포즈의 보정 배율도 같다
  stand: { top: 117, bottom: 493, cx: 244 },
  walk: { top: 102, bottom: 478, cx: 239 },
};

export const PET_ALIGN_BASE: PetPose = 'idle';

export interface PetAlign {
  /** 배율 (transform-origin = 이미지 가운데) */
  scale: number;
  /** 이동 (이미지 한 변에 대한 %, viewBox 0~100 단위와 같다) */
  dx: number;
  dy: number;
}

/** 포즈 이미지에 거는 고정 보정. p' = 50 + scale*(p - 50) + d (viewBox 0~100, 가운데 기준) */
export function petPoseAlign(pose: PetPose): PetAlign {
  const base = petPoseBody[PET_ALIGN_BASE];
  const b = petPoseBody[pose];
  const unit = 100 / PET_IMAGE_PX;
  const mid = 50;
  const scale = (base.bottom - base.top) / (b.bottom - b.top);
  const cy = ((b.top + b.bottom) / 2) * unit;
  const baseCy = ((base.top + base.bottom) / 2) * unit;
  return {
    scale,
    dx: base.cx * unit - (mid + scale * (b.cx * unit - mid)),
    dy: baseCy - (mid + scale * (cy - mid)),
  };
}

/** 보정을 CSS transform 문자열로 (translate %는 이미지 박스 기준, origin은 CSS에서 가운데) */
export function petPoseAlignTransform(pose: PetPose): string {
  const a = petPoseAlign(pose);
  return `translate(${a.dx}%, ${a.dy}%) scale(${a.scale})`;
}

/** 이미지 좌표(viewBox 0~100)의 점을 화면(보정 후) 좌표로 */
export function alignPoint(pose: PetPose, x: number, y: number): { x: number; y: number } {
  const a = petPoseAlign(pose);
  const mid = 50;
  return { x: mid + a.scale * (x - mid) + a.dx, y: mid + a.scale * (y - mid) + a.dy };
}

/**
 * 클릭 통과 hit 영역 (lesson 003): 이미지 박스가 아니라 마리모 몸에 맞춘 타원·원.
 * 좌표는 정사각형 이미지(495x495)를 viewBox 0~100으로 본 값이다(보정 전 이미지 좌표, 그릴 때 alignedHitShapes로 포즈 보정을 반영). 포즈마다 몸통 타원 + 팔 2 + 발 2.
 * 새싹(가는 줄기)과 투명 여백은 hit에서 뺀다. 값은 세 PNG의 알파 마스크를 5% 격자로 재어 맞췄다.
 */
export interface HitEllipse {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

const foot = (cx: number, cy: number): HitEllipse => ({ cx, cy, rx: 9, ry: 8 });

export const petHitShapes: Record<PetPose, readonly HitEllipse[]> = {
  idle: [
    { cx: 50, cy: 53, rx: 33, ry: 33 },
    { cx: 21, cy: 68, rx: 8, ry: 10 },
    { cx: 79, cy: 68, rx: 8, ry: 10 },
    foot(37, 83),
    foot(62, 83),
  ],
  greet: [
    { cx: 51, cy: 58, rx: 31, ry: 31 },
    { cx: 17, cy: 51, rx: 8, ry: 10 },
    { cx: 77, cy: 73, rx: 7, ry: 9 },
    foot(37, 88),
    foot(62, 88),
  ],
  alert: [
    { cx: 50, cy: 49, rx: 31, ry: 33 },
    { cx: 16, cy: 37, rx: 8, ry: 10 },
    { cx: 84, cy: 37, rx: 8, ry: 10 },
    foot(37, 78),
    foot(62, 78),
  ],
  stand: [
    { cx: 49, cy: 53, rx: 32, ry: 32 },
    { cx: 17, cy: 71, rx: 8, ry: 10 },
    { cx: 82, cy: 71, rx: 8, ry: 10 },
    foot(36, 93),
    foot(62, 93),
  ],
  // 왼쪽을 보는 그림 기준. 오른쪽으로 걸을 때는 PetFigure가 x를 뒤집는다(mirrorHit)
  walk: [
    { cx: 48, cy: 53, rx: 32, ry: 32 },
    { cx: 15, cy: 67, rx: 8, ry: 10 },
    { cx: 76, cy: 67, rx: 8, ry: 10 },
    foot(32, 90),
    foot(63, 90),
  ],
};

/** 그 포즈의 hit 타원을 화면 좌표(이미지와 같은 보정 적용 후)로. PetFigure가 그리는 값 */
export function alignedHitShapes(pose: PetPose): HitEllipse[] {
  const s = petPoseAlign(pose).scale;
  return petHitShapes[pose].map((e) => {
    const c = alignPoint(pose, e.cx, e.cy);
    return { cx: c.x, cy: c.y, rx: e.rx * s, ry: e.ry * s };
  });
}

/** 오른쪽을 볼 때(걷기 그림 좌우 반전) hit 타원도 좌우로 뒤집는다 */
export function mirrorHit(shapes: readonly HitEllipse[]): HitEllipse[] {
  return shapes.map((e) => ({ ...e, cx: 100 - e.cx }));
}

/** 점(화면 좌표, viewBox 0~100)이 그 포즈의 hit 영역 안인지 (unit 테스트용, 브라우저 hit test와 같은 모양) */
export function inPetHit(pose: PetPose, x: number, y: number): boolean {
  return alignedHitShapes(pose).some((e) => ((x - e.cx) / e.rx) ** 2 + ((y - e.cy) / e.ry) ** 2 <= 1);
}
