// 펫 마리모 포즈·모션·hit 영역 상수 (SPEC 8.2, 사용자 검수: 펫을 사용자가 만든 마리모 PNG로 교체).
// 판정·동작 기준값이 아니라 펫 그림의 모양·모션 값이라 thresholds.ts가 아니라 이 파일에 둔다(대시보드 theme.ts와 같은 예외).
// DOM·React를 import하지 않는 데이터와 순수 함수다(unit 테스트에서 읽을 수 있게).

export type PetPose = 'idle' | 'greet' | 'alert';

export const PET_POSES: readonly PetPose[] = ['idle', 'greet', 'alert'];

/** 우선순위 alert > greet > idle. alert = 말풍선이 떠 있음, greet = 펫을 누르고 있거나 뗀 직후 greetHoldMs 동안 */
export function petPose(state: { balloonCount: number; greeting: boolean }): PetPose {
  if (state.balloonCount > 0) return 'alert';
  if (state.greeting) return 'greet';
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
} as const;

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
};

/** 그 포즈의 hit 타원을 화면 좌표(이미지와 같은 보정 적용 후)로. PetFigure가 그리는 값 */
export function alignedHitShapes(pose: PetPose): HitEllipse[] {
  const s = petPoseAlign(pose).scale;
  return petHitShapes[pose].map((e) => {
    const c = alignPoint(pose, e.cx, e.cy);
    return { cx: c.x, cy: c.y, rx: e.rx * s, ry: e.ry * s };
  });
}

/** 점(화면 좌표, viewBox 0~100)이 그 포즈의 hit 영역 안인지 (unit 테스트용, 브라우저 hit test와 같은 모양) */
export function inPetHit(pose: PetPose, x: number, y: number): boolean {
  return alignedHitShapes(pose).some((e) => ((x - e.cx) / e.rx) ** 2 + ((y - e.cy) / e.ry) ** 2 <= 1);
}
