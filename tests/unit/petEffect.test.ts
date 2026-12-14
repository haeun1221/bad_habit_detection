import { describe, expect, it } from 'vitest';
import { petEffects } from '../../src/config/petEffects';
import { resolvePetEffect } from '../../src/shared/petEffect';

describe('resolvePetEffect (SPEC 8.2.1)', () => {
  it('자동 + 라이트 → light', () => expect(resolvePetEffect('auto', false)).toBe('light'));
  it('자동 + 다크 → dark', () => expect(resolvePetEffect('auto', true)).toBe('dark'));
  it('밝은 → light (osDark와 무관)', () => {
    expect(resolvePetEffect('light', false)).toBe('light');
    expect(resolvePetEffect('light', true)).toBe('light');
  });
  it('어두운 → dark (osDark와 무관)', () => {
    expect(resolvePetEffect('dark', false)).toBe('dark');
    expect(resolvePetEffect('dark', true)).toBe('dark');
  });
});

describe('petEffects 값 (SPEC 8.2.1 표)', () => {
  it('light·dark filter와 바닥 그림자가 표와 같다', () => {
    expect(petEffects.light.filter).toBe('drop-shadow(0 0 1.5px rgba(255,255,255,0.9)) drop-shadow(0 4px 8px rgba(0,0,0,0.25))');
    expect(petEffects.light.floorShadow).toEqual({ color: 'rgba(0,0,0,0.28)', blurDip: 4, widthRatio: 0.7, heightDip: 10 });
    expect(petEffects.dark.filter).toBe('drop-shadow(0 0 5px rgba(166,215,133,0.6)) drop-shadow(0 4px 8px rgba(0,0,0,0.5))');
    expect(petEffects.dark.floorShadow).toBeNull();
  });
});
