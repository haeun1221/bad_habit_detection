// 개발 모드 상태 (SPEC 1.1, 11.1, DEC-051)
import { describe, expect, it, vi } from 'vitest';
import { createDevModeState, getDevModeState, initDevMode, isDevBuild, isDevModeOn, rejectUnlessDevMode } from '../../electron/main/devMode';

describe('createDevModeState', () => {
  it('설치본(false): 시작 false, set(true) 뒤에도 false, 변경 알림 없음', () => {
    const s = createDevModeState(false);
    const cb = vi.fn();
    s.onChange(cb);
    expect(s.get()).toBe(false);
    expect(s.set(true)).toBe(false);
    expect(s.get()).toBe(false);
    expect(cb).not.toHaveBeenCalled();
  });

  it('개발 실행(true): 시작 false, set(true) → true·알림 1회, 같은 값 다시 set → 알림 없음, 끄면 알림', () => {
    const s = createDevModeState(true);
    const cb = vi.fn();
    s.onChange(cb);
    expect(s.get()).toBe(false);
    expect(s.set(true)).toBe(true);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenLastCalledWith(true);
    expect(s.set(true)).toBe(true);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(s.set(false)).toBe(false);
    expect(cb).toHaveBeenCalledTimes(2);
    expect(cb).toHaveBeenLastCalledWith(false);
  });

  it('구독 해제 뒤에는 알림 없음', () => {
    const s = createDevModeState(true);
    const cb = vi.fn();
    const off = s.onChange(cb);
    off();
    s.set(true);
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('메인 상태와 dev 핸들러 판단', () => {
  it('initDevMode: 개발 실행 여부는 고정, 개발 모드는 기본 꺼짐', () => {
    initDevMode(true);
    expect(isDevBuild()).toBe(true);
    expect(isDevModeOn()).toBe(false);
    getDevModeState().set(true);
    expect(isDevModeOn()).toBe(true);
    // 다시 시작하면 꺼짐 (저장하지 않음)
    initDevMode(true);
    expect(isDevModeOn()).toBe(false);
    initDevMode(false);
    getDevModeState().set(true);
    expect(isDevBuild()).toBe(false);
    expect(isDevModeOn()).toBe(false);
  });

  it('rejectUnlessDevMode: 꺼져 있으면 notDev, 켜져 있으면 null', () => {
    expect(rejectUnlessDevMode(false)).toEqual({ ok: false, error: 'notDev' });
    expect(rejectUnlessDevMode(true)).toBeNull();
  });
});
