// 펫 배경 효과 값 (task-09, FR-23, SPEC 8.2.1 표, DEC-067). 사용자 값 그대로. 판정 기준값이 아니라 펫 그림 모양 값이다.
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

export interface PetEffectStyle {
  /** 펫 이미지 외곽 빛 (CSS filter) */
  filter: string;
  /** 바닥 그림자 (없으면 null) */
  floorShadow: PetFloorShadow | null;
}

export const petEffects: Record<PetEffect, PetEffectStyle> = {
  light: {
    filter: 'drop-shadow(0 0 1.5px rgba(255,255,255,0.9)) drop-shadow(0 4px 8px rgba(0,0,0,0.25))',
    floorShadow: { color: 'rgba(0,0,0,0.28)', blurDip: 4, widthRatio: 0.7, heightDip: 10 },
  },
  dark: {
    filter: 'drop-shadow(0 0 5px rgba(166,215,133,0.6)) drop-shadow(0 4px 8px rgba(0,0,0,0.5))',
    floorShadow: null,
  },
};

/** 설정이 없을 때의 선택 */
export const DEFAULT_PET_EFFECT_PREFERENCE = 'auto' as const;
