// 감지 모드 구간 (SPEC 3장, DEC-023, FR-14) + 세션 기록 조작 + 세션 흐름(sessionController)
import { describe, expect, it } from 'vitest';
import { changeSegment, closeSegments, effectiveHabits, openSegment } from '../../src/session/segments.pure';
import { createSessionController, type SessionControllerDeps } from '../../src/session/sessionController.pure';
import { closeUnfinished, createSession, endSession, lastActivity, upsertEvent } from '../../src/session/sessionRecord.pure';
import { canStart, defaultSettings, mergeSettings, parseSettings } from '../../src/session/settings.pure';
import type { DetectorControlPayload, SessionStatePayload } from '../../src/shared/ipc';
import type { HabitEvent, Session, Settings } from '../../src/shared/types';

function ev(id: string, startedAt: number, endedAt: number | null, extra: Partial<HabitEvent> = {}): HabitEvent {
  return { id, habit: 'chinRest', startedAt, endedAt, durationMs: endedAt === null ? 0 : endedAt - startedAt, confidence: 0.5, alerted: true, ...extra };
}

describe('segments', () => {
  it('effectiveHabits: 전체면 3개, 선택이면 고른 것만 (순서 고정, 모르는 값 제거)', () => {
    expect(effectiveHabits('all', [])).toEqual(['chinRest', 'nailBiting', 'lipBiting']);
    expect(effectiveHabits('selected', ['lipBiting', 'chinRest'])).toEqual(['chinRest', 'lipBiting']);
    expect(effectiveHabits('selected', [])).toEqual([]);
  });

  it('모드나 선택이 바뀌면 열린 구간을 닫고 새 구간을 연다', () => {
    const s0 = [openSegment(100, 'all', [])];
    const s1 = changeSegment(s0, 200, 'selected', ['nailBiting']);
    expect(s1).toEqual([
      { startedAt: 100, endedAt: 200, mode: 'all', habits: ['chinRest', 'nailBiting', 'lipBiting'] },
      { startedAt: 200, endedAt: null, mode: 'selected', habits: ['nailBiting'] },
    ]);
    const s2 = changeSegment(s1, 300, 'selected', ['nailBiting', 'chinRest']);
    expect(s2).toHaveLength(3);
    expect(s2[1]!.endedAt).toBe(300);
    expect(s2[2]).toEqual({ startedAt: 300, endedAt: null, mode: 'selected', habits: ['chinRest', 'nailBiting'] });
  });

  it('같은 모드·습관이면 구간을 늘리지 않는다', () => {
    const s0 = [openSegment(100, 'selected', ['chinRest'])];
    expect(changeSegment(s0, 200, 'selected', ['chinRest'])).toEqual(s0);
  });

  it('전체 → 선택(3개 모두)도 모드가 바뀌었으므로 새 구간', () => {
    const s0 = [openSegment(100, 'all', [])];
    expect(changeSegment(s0, 200, 'selected', ['chinRest', 'nailBiting', 'lipBiting'])).toHaveLength(2);
  });

  it('closeSegments는 열린 구간만 닫는다', () => {
    const segs = [
      { startedAt: 0, endedAt: 50, mode: 'all' as const, habits: [] },
      { startedAt: 50, endedAt: null, mode: 'all' as const, habits: [] },
    ];
    expect(closeSegments(segs, 80).map((s) => s.endedAt)).toEqual([50, 80]);
  });
});

describe('sessionRecord', () => {
  it('upsertEvent: 같은 id는 바꾸고 새 id는 붙인다', () => {
    let s = createSession('s1', 0, 'all', []);
    s = upsertEvent(s, ev('e1', 10, null));
    s = upsertEvent(s, ev('e2', 20, null));
    s = upsertEvent(s, ev('e1', 10, 40));
    expect(s.events.map((e) => [e.id, e.endedAt])).toEqual([
      ['e1', 40],
      ['e2', null],
    ]);
  });

  it('endSession: 열린 이벤트·구간을 닫고 endedAt을 정한다', () => {
    let s = createSession('s1', 0, 'all', []);
    s = upsertEvent(s, ev('e1', 10, null));
    s = endSession(s, 100);
    expect(s.endedAt).toBe(100);
    expect(s.events[0]).toMatchObject({ endedAt: 100, durationMs: 90 });
    expect(s.segments[0]!.endedAt).toBe(100);
  });

  it('closeUnfinished: endedAt=null이면 마지막 기록 시각(이벤트·구간)으로 닫는다', () => {
    let s: Session = createSession('s1', 0, 'all', []);
    s = { ...s, segments: changeSegment(s.segments, 500, 'selected', ['chinRest']) };
    s = upsertEvent(s, ev('e1', 600, 900));
    s = upsertEvent(s, ev('e2', 1_000, null, { durationMs: 300 }));
    expect(lastActivity(s)).toBe(1_300);
    const closed = closeUnfinished(s);
    expect(closed.endedAt).toBe(1_300);
    expect(closed.events[1]).toMatchObject({ endedAt: 1_300, durationMs: 300 });
    expect(closed.segments.every((g) => g.endedAt !== null)).toBe(true);
    expect(closeUnfinished(closed)).toBe(closed);
  });
});

describe('settings', () => {
  it('기본값: 전체 감지, firstRunDone=false, 테마 시스템 따름(DEC-061)', () => {
    expect(defaultSettings()).toEqual({ version: 1, detectionMode: 'all', selectedHabits: ['chinRest', 'nailBiting', 'lipBiting'], petPosition: null, firstRunDone: false, theme: 'system' });
  });

  it('mergeSettings: 올바른 필드만 반영한다', () => {
    const s = mergeSettings(defaultSettings(), { detectionMode: 'selected', selectedHabits: ['lipBiting', 'x', 'chinRest'], firstRunDone: true, extra: 1 });
    expect(s).toEqual({ version: 1, detectionMode: 'selected', selectedHabits: ['chinRest', 'lipBiting'], petPosition: null, firstRunDone: true, theme: 'system' });
    expect(mergeSettings(s, { detectionMode: 'bogus', petPosition: { x: 1, y: 2, displayId: 3 } })).toMatchObject({ detectionMode: 'selected', petPosition: { x: 1, y: 2, displayId: 3 } });
  });

  it('parseSettings: 깨진 값·다른 버전은 기본값', () => {
    expect(parseSettings(null)).toEqual(defaultSettings());
    expect(parseSettings({ version: 2, detectionMode: 'selected' })).toEqual(defaultSettings());
    expect(parseSettings({ version: 1, detectionMode: 'selected', selectedHabits: [] }).selectedHabits).toEqual([]);
  });

  it('theme (task-08, DEC-061): 세 값만 반영하고 잘못된 값은 무시, theme 없는 이전 파일은 system', () => {
    let s = defaultSettings();
    for (const theme of ['dark', 'light', 'system'] as const) {
      s = mergeSettings(s, { theme });
      expect(s.theme).toBe(theme);
    }
    const dark = mergeSettings(s, { theme: 'dark' });
    for (const bad of ['blue', 1, null, undefined, {}]) expect(mergeSettings(dark, { theme: bad }).theme).toBe('dark');
    // version 1인데 theme가 없는 이전 파일
    expect(parseSettings({ version: 1, detectionMode: 'selected', selectedHabits: ['chinRest'], petPosition: null, firstRunDone: true }).theme).toBe('system');
    expect(parseSettings({ version: 1, theme: 'light' }).theme).toBe('light');
    expect(parseSettings({ version: 1, theme: 'blue' }).theme).toBe('system');
  });

  it('canStart: 선택 감지에서 0개면 false', () => {
    expect(canStart({ detectionMode: 'selected', selectedHabits: [] })).toBe(false);
    expect(canStart({ detectionMode: 'all', selectedHabits: [] })).toBe(true);
    expect(canStart({ detectionMode: 'selected', selectedHabits: ['chinRest'] })).toBe(true);
  });
});

describe('sessionController', () => {
  function setup(settings: Settings = defaultSettings()) {
    let clock = 1_000;
    let n = 0;
    const saved: Session[] = [];
    const savedSettings: Settings[] = [];
    const states: SessionStatePayload[] = [];
    const controls: DetectorControlPayload[] = [];
    const alerts: string[] = [];
    const deps: SessionControllerDeps = {
      now: () => clock,
      newId: () => `s${++n}`,
      settings,
      saveSettings: (s) => savedSettings.push(s),
      saveSession: (s) => saved.push(s),
      emitState: (s) => states.push(s),
      emitSettings: () => {},
      control: (c) => controls.push(c),
      petAlert: (a) => alerts.push(a.eventId),
    };
    const c = createSessionController(deps);
    return { c, saved, savedSettings, states, controls, alerts, tick: (ms: number) => (clock += ms) };
  }

  it('시작 → loading, 감지 창에 start(감지 습관) → running → 정지하면 endedAt 저장·stop·idle', () => {
    const { c, saved, states, controls, tick } = setup();
    expect(c.start()).toBe(true);
    expect(c.start()).toBe(false);
    expect(states.at(-1)?.state).toBe('loading');
    expect(controls).toEqual([{ cmd: 'start', habits: ['chinRest', 'nailBiting', 'lipBiting'] }]);
    c.onDetectorStatus({ providerStatus: 'ready', fps: 15, sessionState: 'running' });
    expect(states.at(-1)).toEqual({ state: 'running', providerStatus: 'ready', fps: 15 });
    tick(5_000);
    c.stop();
    expect(controls.at(-1)).toEqual({ cmd: 'stop', habits: [] });
    expect(saved.at(-1)).toMatchObject({ startedAt: 1_000, endedAt: 6_000 });
    expect(states.at(-1)).toEqual({ state: 'idle', providerStatus: null, fps: 0 });
    // 정지 뒤 감지 창 상태는 무시
    c.onDetectorStatus({ providerStatus: 'ready', fps: 0, sessionState: 'idle' });
    expect(states.at(-1)?.state).toBe('idle');
  });

  it('선택 감지에서 0개면 시작하지 않는다', () => {
    const { c, controls } = setup({ ...defaultSettings(), detectionMode: 'selected', selectedHabits: [] });
    expect(c.start()).toBe(false);
    expect(controls).toEqual([]);
    expect(c.current()).toBeNull();
  });

  it('세션 중 모드 변경 → 같은 세션에 구간 2개, 감지 창에 새 습관 목록', () => {
    const { c, saved, controls, tick } = setup();
    c.start();
    tick(1_000);
    c.setSettings({ detectionMode: 'selected', selectedHabits: ['chinRest'] });
    expect(controls.at(-1)).toEqual({ cmd: 'start', habits: ['chinRest'] });
    c.setSettings({ firstRunDone: true }); // 모드와 상관없는 설정은 구간을 늘리지 않는다
    const controlCount = controls.length;
    c.setSettings({ theme: 'dark' }); // 테마만 바꿔도 구간을 늘리지 않고 감지 창에 다시 보내지 않는다 (task-08)
    expect(controls.length).toBe(controlCount);
    expect(c.getSettings().theme).toBe('dark');
    tick(1_000);
    c.stop();
    const s = saved.at(-1)!;
    expect(new Set(saved.map((x) => x.id)).size).toBe(1);
    expect(s.segments).toEqual([
      { startedAt: 1_000, endedAt: 2_000, mode: 'all', habits: ['chinRest', 'nailBiting', 'lipBiting'] },
      { startedAt: 2_000, endedAt: 3_000, mode: 'selected', habits: ['chinRest'] },
    ]);
  });

  it('이벤트: 진행 중은 autosave에서, 종료는 바로 저장. 알림은 세션 중에만 펫으로', () => {
    const { c, saved, alerts } = setup();
    c.start();
    const before = saved.length;
    c.onDetectorEvent(ev('e1', 1_000, null));
    expect(saved.length).toBe(before);
    c.onDetectorAlert({ eventId: 'e1', habit: 'chinRest', confidence: 0.5 });
    c.autosave();
    expect(saved.length).toBe(before + 1);
    c.autosave(); // 바뀐 것이 없으면 저장하지 않는다
    expect(saved.length).toBe(before + 1);
    c.onDetectorEvent(ev('e1', 1_000, 1_500));
    expect(saved.at(-1)!.events[0]!.endedAt).toBe(1_500);
    expect(alerts).toEqual(['e1']);
    c.stop();
    c.onDetectorAlert({ eventId: 'e2', habit: 'chinRest', confidence: 0.5 });
    expect(alerts).toEqual(['e1']);
  });

  it('정지 직후 온 종료 이벤트는 방금 끝난 세션에 반영, 모르는 이벤트는 버린다', () => {
    const { c, saved, tick } = setup();
    c.start();
    c.onDetectorEvent(ev('e1', 1_000, null));
    tick(3_000);
    c.stop();
    expect(saved.at(-1)!.events[0]!.endedAt).toBe(4_000);
    c.onDetectorEvent(ev('e1', 1_000, 3_500));
    expect(saved.at(-1)!.events[0]!.endedAt).toBe(3_500);
    expect(saved.at(-1)!.endedAt).toBe(4_000);
    const count = saved.length;
    c.onDetectorEvent(ev('zz', 1_000, 3_500));
    expect(saved.length).toBe(count);
  });
});

describe('sessionController: 세션 중 선택 0개', () => {
  it('세션 중에는 감지 습관이 0개가 되는 변경을 받지 않는다 (다른 필드는 반영)', () => {
    const saved: Settings[] = [];
    const c = createSessionController({
      now: () => 0,
      newId: () => 's',
      settings: { ...defaultSettings(), detectionMode: 'selected', selectedHabits: ['chinRest'] },
      saveSettings: (s) => saved.push(s),
      saveSession: () => {},
      emitState: () => {},
      emitSettings: () => {},
      control: () => {},
      petAlert: () => {},
    });
    c.start();
    const r = c.setSettings({ selectedHabits: [], firstRunDone: true });
    expect(r).toMatchObject({ detectionMode: 'selected', selectedHabits: ['chinRest'], firstRunDone: true });
    expect(c.current()!.segments).toHaveLength(1);
    c.stop();
    expect(c.setSettings({ selectedHabits: [] }).selectedHabits).toEqual([]);
  });
});
