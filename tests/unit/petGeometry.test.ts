// 펫 크기 배율·기하·배율 변경 위치 (task-11, SPEC 8.2.2, DEC-069)
import { describe, expect, it } from 'vitest';
import { thresholds } from '../../src/config/thresholds';
import { mergeSettings, defaultSettings } from '../../src/session/settings.pure';
import { normalizePetScale, petGeometry, petScaleLabel } from '../../src/shared/petGeometry';
import { placePet, rescalePet, restorePosition } from '../../electron/main/petPlacement';
import { petDefaultPosition } from '../../electron/main/windowOptions';

const primary = { x: 0, y: 0, width: 1920, height: 1040 };

describe('normalizePetScale', () => {
  it('숫자가 아니면 기본(1)', () => {
    for (const v of [undefined, null, '1.2', NaN, Infinity, {}]) expect(normalizePetScale(v)).toBe(1);
  });
  it('범위 밖은 min~max로 자른다', () => {
    expect(normalizePetScale(0.1)).toBe(thresholds.pet.scale.min);
    expect(normalizePetScale(5)).toBe(thresholds.pet.scale.max);
  });
  it('0.2 구간(80/100/120/140/160%)으로 정규화한다 (DEC-070)', () => {
    expect(normalizePetScale(1.04)).toBe(1);
    expect(normalizePetScale(1.09)).toBe(1);
    expect(normalizePetScale(1.11)).toBe(1.2);
    expect(normalizePetScale(0.7 + 0.1)).toBe(0.8);
    // 예전 10% 단위 저장값은 가장 가까운 구간으로 (같은 거리면 위쪽)
    expect(normalizePetScale(0.9)).toBe(1);
    expect(normalizePetScale(1.3)).toBe(1.4);
    expect(normalizePetScale(1.5)).toBe(1.6);
    for (const v of [0.8, 1, 1.2, 1.4, 1.6]) expect(normalizePetScale(v)).toBe(v);
  });
  it('data-pet-scale 문자열은 소수 한 자리', () => {
    expect(petScaleLabel(1)).toBe('1.0');
    expect(petScaleLabel(0.8)).toBe('0.8');
    expect(petScaleLabel(1.6)).toBe('1.6');
  });
});

describe('petGeometry', () => {
  it('배율 1이면 기존 160×320, 펫 영역 120', () => {
    expect(petGeometry(1)).toEqual({ windowDip: { width: 160, height: 320 }, petAreaDip: 120, balloonAreaDip: 200 });
  });
  it('0.8이면 펫 영역 96, 창 너비는 160 유지', () => {
    expect(petGeometry(0.8)).toEqual({ windowDip: { width: 160, height: 296 }, petAreaDip: 96, balloonAreaDip: 200 });
  });
  it('1.6이면 펫 영역 192, 창 256×392', () => {
    expect(petGeometry(1.6)).toEqual({ windowDip: { width: 256, height: 392 }, petAreaDip: 192, balloonAreaDip: 200 });
  });
});

describe('rescalePet', () => {
  it('발 위치(펫 영역 아래 가운데)를 고정한다', () => {
    const from = petGeometry(1);
    const to = petGeometry(1.6);
    const pet = { x: 800, y: 600 };
    const r = rescalePet(pet, from, to, primary);
    expect(r.pet.x + to.windowDip.width / 2).toBe(pet.x + from.windowDip.width / 2);
    expect(r.pet.y + to.petAreaDip).toBe(pet.y + from.petAreaDip);
    expect(r.placement).toBe('above');
  });

  it('기본 위치에서 키워도 workArea 안 (창 아래가 workArea 아래를 넘지 않음)', () => {
    const from = petGeometry(1);
    const to = petGeometry(1.6);
    const start = restorePosition(null, [{ id: 1, workArea: primary }], petDefaultPosition(primary, from), from);
    const r = rescalePet(start.pet, from, to, primary);
    expect(r.window.x + to.windowDip.width).toBeLessThanOrEqual(primary.width);
    expect(r.window.y + to.windowDip.height).toBeLessThanOrEqual(primary.height);
    expect(r.window.x).toBeGreaterThanOrEqual(0);
  });

  it('오른쪽 끝에서 키우면 workArea 안으로 자른다', () => {
    const from = petGeometry(1);
    const to = petGeometry(1.6);
    const r = rescalePet({ x: primary.width - 160, y: 800 }, from, to, primary);
    expect(r.window.x).toBe(primary.width - to.windowDip.width);
  });

  it('배율 1 → 1은 그대로', () => {
    const g = petGeometry(1);
    expect(rescalePet({ x: 300, y: 600 }, g, g, primary)).toEqual(placePet({ x: 300, y: 600 }, primary));
  });
});

describe('Settings 펫 설정 병합 (task-11)', () => {
  it('배율은 맞추고, 알림 간격은 선택지만, 움직임은 still|wander만', () => {
    const base = defaultSettings();
    expect(mergeSettings(base, { petScale: 1.26 }).petScale).toBe(1.2);
    expect(mergeSettings(base, { petScale: 'big' }).petScale).toBeUndefined();
    expect(mergeSettings(base, { alertIntervalMs: 300_000 }).alertIntervalMs).toBe(300_000);
    expect(mergeSettings(base, { alertIntervalMs: 12_345 }).alertIntervalMs).toBeUndefined();
    // DEC-070: 예전 선택지(30초·3분)는 무효 → 저장 안 함(읽을 때 기본 1분)
    expect(mergeSettings(base, { alertIntervalMs: 30_000 }).alertIntervalMs).toBeUndefined();
    expect(mergeSettings(base, { alertIntervalMs: 180_000 }).alertIntervalMs).toBeUndefined();
    expect(mergeSettings(base, { petMotion: 'wander' }).petMotion).toBe('wander');
    expect(mergeSettings(base, { petMotion: 'fly' }).petMotion).toBeUndefined();
  });
});
