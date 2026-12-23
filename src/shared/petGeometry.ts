// 펫 크기 배율과 창 기하 (task-11, FR-24, SPEC 8.2.2, DEC-069). 순수 로직: Electron·브라우저 API를 쓰지 않는다.
// 배율 하나로 창 크기·펫 영역·말풍선 자리를 정한다(창·hit·말풍선·workArea 제한이 어긋나지 않게).
// - 펫 영역 = round(petAreaDip × 배율), 창 너비 = max(배율 1 너비, round(배율 1 너비 × 배율)), 말풍선 자리 = 배율 1 값(고정).
import { thresholds } from '../config/thresholds';
import type { PetMotion } from './types';

export interface PetGeometry {
  /** 창 내용 크기 (DIP) */
  windowDip: { width: number; height: number };
  /** 펫 영역 높이 = 펫 정사각형 한 변 (DIP) */
  petAreaDip: number;
  /** 말풍선 자리 높이 (DIP, 배율과 상관없이 고정) */
  balloonAreaDip: number;
}

const BASE = thresholds.pet;
const SCALE = thresholds.pet.scale;
/** data-pet-scale 소수 자리 */
const SCALE_DIGITS = 1;
/** 구간 수 계산의 부동소수 오차 제거 자리 (0.1/0.2 = 0.4999… → 0.5로 보고 반올림, DEC-070) */
const STEP_RATIO_DIGITS = 6;

/** 배율 값 검사: 숫자가 아니면 기본, min~max로 자르고 step(20% 구간)의 가장 가까운 값으로 (같은 거리면 위쪽) */
export function normalizePetScale(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return SCALE.default;
  const clamped = Math.min(SCALE.max, Math.max(SCALE.min, v));
  const steps = Math.round(Number(((clamped - SCALE.min) / SCALE.step).toFixed(STEP_RATIO_DIGITS)));
  return Number((SCALE.min + steps * SCALE.step).toFixed(SCALE_DIGITS));
}

/** DOM data-pet-scale 문자열 ("1.0", "0.8") */
export function petScaleLabel(scale: number): string {
  return normalizePetScale(scale).toFixed(SCALE_DIGITS);
}

/** 배율 → 창 크기·펫 영역·말풍선 자리. 배율 1이면 thresholds.pet.windowDip·petAreaDip 그대로 */
export function petGeometry(scale: number): PetGeometry {
  const s = normalizePetScale(scale);
  const balloonAreaDip = BASE.windowDip.height - BASE.petAreaDip;
  const petAreaDip = Math.round(BASE.petAreaDip * s);
  return {
    windowDip: { width: Math.max(BASE.windowDip.width, Math.round(BASE.windowDip.width * s)), height: petAreaDip + balloonAreaDip },
    petAreaDip,
    balloonAreaDip,
  };
}

/** 배율 1 기하 (기존 값) */
export const BASE_PET_GEOMETRY: PetGeometry = petGeometry(SCALE.default);

const PET_MOTIONS: readonly PetMotion[] = ['still', 'wander'];

/** 움직임 값 검사 ('still' | 'wander') */
export function isPetMotion(v: unknown): v is PetMotion {
  return PET_MOTIONS.includes(v as PetMotion);
}

/** 설정이 없을 때의 움직임 */
export const DEFAULT_PET_MOTION: PetMotion = 'still';
