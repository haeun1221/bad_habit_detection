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
 * 클릭 통과 hit 영역 (lesson 003): 이미지 박스가 아니라 마리모 몸에 맞춘 타원·원.
 * 좌표는 정사각형 이미지(495x495)를 viewBox 0~100으로 본 값이다. 포즈마다 몸통 타원 + 팔 2 + 발 2.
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

/** 점(viewBox 0~100)이 그 포즈의 hit 영역 안인지 (unit 테스트용, 브라우저 hit test와 같은 모양) */
export function inPetHit(pose: PetPose, x: number, y: number): boolean {
  return petHitShapes[pose].some((e) => ((x - e.cx) / e.rx) ** 2 + ((y - e.cy) / e.ry) ** 2 <= 1);
}
