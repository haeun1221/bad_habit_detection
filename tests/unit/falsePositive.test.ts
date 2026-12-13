// 개발 모드 "아니에요" (SPEC 7장, 9장, DEC-021, task-06): 링 버퍼 3초, 스냅샷 픽스처가 로더 검증 통과,
// 오탐 표시한 이벤트는 리포트에서 빠지고 감지 창의 늦은 갱신에도 표시가 유지된다.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { thresholds } from '../../src/config/thresholds';
import { buildFalsePositiveFixture, snapshotStamp } from '../../src/dev/falsePositive';
import { FrameRingBuffer } from '../../src/dev/ringBuffer';
import { summary } from '../../src/report/index';
import { createSessionController } from '../../src/session/sessionController.pure';
import { defaultSettings } from '../../src/session/settings.pure';
import type { Frame, HabitEvent, Session } from '../../src/shared/types';
import { FALSE_POSITIVES_SUBDIR, saveFalsePositiveFixture } from '../../electron/main/fixtureStore';
import { loadFixtureFile } from '../fixtures/load';
import { frontalFace } from '../fixtures/synthetic/build';

const SNAP = thresholds.dev.snapshotMs;
const STEP = 66;

function frame(t: number): Frame {
  return { t, face: frontalFace({ center: [0.5 + 1e-7 * t, 0.45] }), hands: [], meta: { brightness: 0.4567891 } };
}

describe('FrameRingBuffer', () => {
  it('마지막 프레임 기준 dev.snapshotMs 안의 프레임만 남긴다', () => {
    const buf = new FrameRingBuffer();
    for (let t = 1_000; t <= 1_000 + 2 * SNAP; t += STEP) buf.push(frame(t));
    const snap = buf.snapshot();
    const last = snap.at(-1)!.t;
    expect(snap[0]!.t).toBeGreaterThanOrEqual(last - SNAP);
    expect(snap[0]!.t - STEP).toBeLessThan(last - SNAP);
    buf.clear();
    expect(buf.size).toBe(0);
  });
});

describe('오탐 스냅샷 픽스처', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'bhd-fp-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const now = new Date(2026, 11, 13, 9, 5, 7).getTime();
  const frames = () => Array.from({ length: 40 }, (_, i) => frame(5_000.4 + i * STEP));

  it('이름·종류·라벨·t(0부터 정수)·반올림', () => {
    const fx = buildFalsePositiveFixture({ habit: 'nailBiting', eventId: 'ev-1', frames: frames(), now });
    expect(snapshotStamp(now)).toBe('20261213-090507');
    expect(fx.name).toBe('false-positives/20261213-090507-nailBiting');
    expect(fx.kind).toBe('false-positive');
    expect(fx.label).toEqual({ habit: 'nailBiting', expected: 'negative' });
    expect(fx.frames[0]!.t).toBe(0);
    expect(fx.frames.every((f) => Number.isInteger(f.t))).toBe(true);
    expect(fx.frames[0]!.meta?.brightness).toBe(0.457);
    expect(fx.fps).toBeGreaterThan(0);
  });

  it('tests/fixtures/false-positives/<YYYYMMDD-HHmmss>-<habit>.json에 저장하고 로더 검증을 통과한다. 같은 이름은 덮어쓰지 않는다', async () => {
    const fx = buildFalsePositiveFixture({ habit: 'chinRest', eventId: 'ev-2', frames: frames(), now });
    const r = await saveFalsePositiveFixture(dir, fx);
    expect(r).toMatchObject({ ok: true, path: join(dir, FALSE_POSITIVES_SUBDIR, '20261213-090507-chinRest.json'), frames: 40 });
    const loaded = loadFixtureFile(join(dir, FALSE_POSITIVES_SUBDIR, '20261213-090507-chinRest.json'));
    expect(loaded).toEqual(fx);
    expect(await saveFalsePositiveFixture(dir, fx)).toMatchObject({ ok: false, error: 'exists' });
  });

  it('프레임이 없거나 종류가 다르면 저장하지 않는다', async () => {
    const empty = buildFalsePositiveFixture({ habit: 'chinRest', eventId: 'e', frames: [], now });
    expect(await saveFalsePositiveFixture(dir, empty)).toMatchObject({ ok: false, error: 'invalid' });
    const recorded = { ...buildFalsePositiveFixture({ habit: 'chinRest', eventId: 'e', frames: frames(), now }), kind: 'recorded' };
    expect(await saveFalsePositiveFixture(dir, recorded)).toMatchObject({ ok: false, error: 'invalid' });
    const badName = { ...buildFalsePositiveFixture({ habit: 'chinRest', eventId: 'e', frames: frames(), now }), name: 'false-positives/../x' };
    expect(await saveFalsePositiveFixture(dir, badName)).toMatchObject({ ok: false, error: 'invalidName' });
  });
});

describe('세션 흐름: 오탐 표시', () => {
  function setup() {
    let clock = new Date(2026, 11, 13, 9, 0, 0).getTime();
    const saved: Session[] = [];
    const c = createSessionController({
      now: () => clock,
      newId: () => `s${saved.length}`,
      settings: defaultSettings(),
      saveSettings: () => {},
      saveSession: (s) => saved.push(s),
      emitState: () => {},
      emitSettings: () => {},
      control: () => {},
      petAlert: () => {},
    });
    const tick = (ms: number) => (clock += ms);
    return { c, saved, tick, now: () => clock };
  }

  const event = (id: string, startedAt: number, endedAt: number | null): HabitEvent => ({
    id,
    habit: 'chinRest',
    startedAt,
    endedAt,
    durationMs: endedAt === null ? 0 : endedAt - startedAt,
    confidence: 0.9,
    alerted: true,
  });

  it('진행 중 세션의 열린 이벤트에 표시 → 저장, 나중에 온 종료 이벤트에도 표시 유지 → 리포트에서 빠짐', () => {
    const { c, saved, tick, now } = setup();
    c.start();
    tick(60_000);
    const start = now();
    c.onDetectorEvent(event('a', start, null));
    c.onDetectorEvent(event('b', start, start + 1_000));
    expect(c.markFalsePositive('a')).toBe(true);
    expect(saved.at(-1)!.events.find((e) => e.id === 'a')?.falsePositive).toBe(true);
    tick(5_000);
    c.onDetectorEvent(event('a', start, now()));
    expect(c.current()!.events.find((e) => e.id === 'a')).toMatchObject({ endedAt: now(), falsePositive: true });
    c.stop();
    const r = summary([saved.at(-1)!], 'today', now());
    expect(r.habits.chinRest.count).toBe(1);
  });

  it('정지 뒤(방금 끝난 세션)에도 표시할 수 있고, 없는 이벤트면 false', () => {
    const { c, saved, tick, now } = setup();
    c.start();
    tick(1_000);
    c.onDetectorEvent(event('a', now(), now() + 500));
    c.stop();
    expect(c.markFalsePositive('a')).toBe(true);
    expect(saved.at(-1)!.events[0]!.falsePositive).toBe(true);
    expect(c.markFalsePositive('zzz')).toBe(false);
  });
});
