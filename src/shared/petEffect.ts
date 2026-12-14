// 펫 배경 효과 선택 → 실제 효과 (task-09, SPEC 8.2.1). 순수 함수: Electron·브라우저 API를 import하지 않는다.
import { DEFAULT_PET_EFFECT_PREFERENCE } from '../config/petEffects';
import type { PetEffect, PetEffectPreference } from './types';

/** auto → osDark면 dark, 아니면 light. light·dark는 그대로 */
export function resolvePetEffect(pref: PetEffectPreference | undefined, osDark: boolean): PetEffect {
  const p = pref ?? DEFAULT_PET_EFFECT_PREFERENCE;
  if (p === 'auto') return osDark ? 'dark' : 'light';
  return p;
}
