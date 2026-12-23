// 펫 배경 효과 값 (task-09, FR-23, SPEC 8.2.1 표, DEC-067, task-11 DEC-069). 사용자 값 그대로. 판정 기준값이 아니라 펫 그림 모양 값이다.
import type { PetEffect } from '../shared/types';

export interface PetFloorShadow {
  /** 그림자 색 */
  color: string;
  /** blur 반경 (DIP) */
  blurDip: number;
  /** 펫 너비에 대한 비율 */
  widthRatio: number;
  /** 높이 (DIP) */
  heightDip: number;
}

/** CSS drop-shadow 하나 (x 오프셋은 0) */
export interface PetDropShadow {
  /** 아래로 내리는 거리 (DIP) */
  offsetYDip: number;
  /** blur 반경 (DIP) */
  blurDip: number;
  color: string;
}

export interface PetEffectStyle {
  /** 펫 이미지 외곽 빛 (첫 drop-shadow) */
  glow: PetDropShadow;
  /** 펫 이미지 그림자 (둘째 drop-shadow) */
  shadow: PetDropShadow;
  /** 바닥 그림자 (없으면 null) */
  floorShadow: PetFloorShadow | null;
}

/** 배율 1 값. task-11(DEC-069): 그림자 drop-shadow 0 4px 8px → 0 2px 4px, 바닥 그림자 blur 4 → 2, 높이 10 → 6 (기본 위치에서 잘리지 않게) */
export const petEffects: Record<PetEffect, PetEffectStyle> = {
  light: {
    glow: { offsetYDip: 0, blurDip: 1.5, color: 'rgba(255,255,255,0.9)' },
    shadow: { offsetYDip: 2, blurDip: 4, color: 'rgba(0,0,0,0.25)' },
    floorShadow: { color: 'rgba(0,0,0,0.28)', blurDip: 2, widthRatio: 0.7, heightDip: 6 },
  },
  dark: {
    glow: { offsetYDip: 0, blurDip: 5, color: 'rgba(166,215,133,0.6)' },
    shadow: { offsetYDip: 2, blurDip: 4, color: 'rgba(0,0,0,0.5)' },
    floorShadow: null,
  },
};

/** px 값 소수 자리 (배율을 곱한 값) */
const PX_DIGITS = 2;

/** 배율을 곱한 DIP 값 */
export function scaledDip(dip: number, scale: number): number {
  return Number((dip * scale).toFixed(PX_DIGITS));
}

/** CSS 길이: 0은 단위 없이 (표 값 그대로) */
function px(dip: number, scale: number): string {
  const v = scaledDip(dip, scale);
  return v === 0 ? '0' : `${v}px`;
}

function dropShadow(d: PetDropShadow, scale: number): string {
  return `drop-shadow(0 ${px(d.offsetYDip, scale)} ${px(d.blurDip, scale)} ${d.color})`;
}

/** 펫 이미지 CSS filter (외곽 빛 + 그림자). px 값은 배율을 곱한다 (SPEC 8.2.2) */
export function petEffectFilter(effect: PetEffect, scale = 1): string {
  const e = petEffects[effect];
  return `${dropShadow(e.glow, scale)} ${dropShadow(e.shadow, scale)}`;
}

/** 설정이 없을 때의 선택 */
export const DEFAULT_PET_EFFECT_PREFERENCE = 'auto' as const;
