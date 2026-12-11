// 픽스처 로더·검증 (SPEC 9장, task-02): version, 필수 필드, 얼굴 478점 / 손 21점.
// 녹화 도구가 만든 픽스처(buildRecordedFixture → 메인 saveRecordedFixture)가 로더 검증을 통과하는지,
// tests/fixtures/recorded/와 false-positives/의 실제 파일이 모두 형식을 지키는지도 본다.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { RECORDED_SUBDIR, saveRecordedFixture } from '../../electron/main/fixtureStore';
import { buildRecordedFixture, toFixtureFrame } from '../../src/dev/recorder/fixture';
import { thresholds } from '../../src/config/thresholds';
import { serializeFixture } from '../../src/shared/fixtureFormat';
import { FACE_LANDMARK_COUNT, HAND_LANDMARK_COUNT } from '../../src/shared/mediapipe';
import type { Fixture, Frame } from '../../src/shared/types';
import { FALSE_POSITIVES_DIR, FixtureError, RECORDED_DIR, listFixtureFiles, loadFixtureFile, validateFixture } from '../fixtures/load';
import { SYNTHETIC, buildFixture, frontalFace, placeHand } from '../fixtures/synthetic/build';

const tmp = mkdtempSync(join(tmpdir(), 'bhd-fixtures-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function sample(): Fixture {
  return buildFixture({
    name: 'synthetic/sample',
    label: { habit: 'chinRest', expected: 'positive' },
    note: '테스트',
    fps: 15,
    seconds: 1,
    scene: () => ({ face: frontalFace(), hands: [placeHand({ handedness: 'Left', wrist: [0.45, 0.85], curl: 0.8 })] }),
  });
}

function errorsOf(value: unknown): string[] {
  const r = validateFixture(value);
  return r.ok ? [] : r.errors;
}

describe('validateFixture', () => {
  it('합성 픽스처는 통과한다 (얼굴 478점, 손 21점)', () => {
    const f = sample();
    expect(errorsOf(f)).toEqual([]);
    expect(f.frames).toHaveLength(15);
    expect(f.frames[0]?.face?.landmarks).toHaveLength(FACE_LANDMARK_COUNT);
    expect(f.frames[0]?.hands[0]?.landmarks).toHaveLength(HAND_LANDMARK_COUNT);
    expect(errorsOf(SYNTHETIC['synthetic/neutral']!())).toEqual([]);
  });

  it('version이 1이 아니면 실패', () => {
    expect(errorsOf({ ...sample(), version: 2 })).toEqual([expect.stringContaining('version')]);
    const noVersion: Record<string, unknown> = { ...sample() };
    delete noVersion['version'];
    expect(errorsOf(noVersion)[0]).toContain('version');
  });

  it('필수 필드(name, kind, label, note, fps, frames)가 없거나 틀리면 실패', () => {
    const f = sample();
    for (const key of ['name', 'kind', 'label', 'note', 'fps', 'frames'] as const) {
      const copy: Record<string, unknown> = { ...f };
      delete copy[key];
      expect(errorsOf(copy).some((e) => e.startsWith(key))).toBe(true);
    }
    expect(errorsOf({ ...f, label: { habit: null, expected: 'positive' } })).toEqual([expect.stringContaining('positive인데 habit이 null')]);
    expect(errorsOf({ ...f, kind: 'video' })[0]).toContain('kind');
    expect(errorsOf({ ...f, frames: [] })[0]).toContain('frames');
    expect(errorsOf(null)).toEqual(['픽스처가 객체가 아님']);
  });

  it('얼굴이 478점이 아니거나 손이 21점이 아니면 실패', () => {
    const f = sample();
    const frame = f.frames[1]!;
    const badFace: Frame = { ...frame, face: { ...frame.face!, landmarks: frame.face!.landmarks.slice(0, 468) } };
    expect(errorsOf({ ...f, frames: [f.frames[0], badFace] })).toEqual(['frames[1].face: landmarks 468점 (기대 478점)']);
    const badHand: Frame = { ...frame, hands: [{ handedness: 'Left', landmarks: frame.hands[0]!.landmarks.slice(0, 20) }] };
    expect(errorsOf({ ...f, frames: [f.frames[0], badHand] })).toEqual(['frames[1].hands[0]: landmarks 20점 (기대 21점)']);
    const badPoint: Frame = { ...frame, hands: [{ handedness: 'Up' as 'Left', landmarks: [...frame.hands[0]!.landmarks.slice(0, 20), [0, 0] as never] }] };
    expect(errorsOf({ ...f, frames: [f.frames[0], badPoint] })).toEqual([
      'frames[1].hands[0].handedness: Left/Right가 아님',
      'frames[1].hands[0]: landmarks[20]가 [x, y, z] 숫자가 아님',
    ]);
  });

  it('t는 0에서 시작하고 줄어들면 안 된다, 손은 최대 2개, matrix는 null 또는 16개', () => {
    const f = sample();
    const [a, b] = f.frames as [Frame, Frame];
    expect(errorsOf({ ...f, frames: [{ ...a, t: 5 }, b] })[0]).toContain('frames[0].t');
    expect(errorsOf({ ...f, frames: [a, { ...b, t: 100 }, { ...b, t: 50 }] })).toEqual(['frames[2].t: 앞 프레임보다 작음 (50 < 100)']);
    expect(errorsOf({ ...f, frames: [a, { ...b, hands: [...b.hands, ...b.hands, ...b.hands] }] })).toEqual(['frames[1].hands: 3개 (최대 2)']);
    expect(errorsOf({ ...f, frames: [a, { ...b, face: { ...b.face!, matrix: [1, 2] } }] })[0]).toContain('matrix');
    expect(errorsOf({ ...f, frames: [a, { ...b, face: null }] })).toEqual([]);
  });
});

describe('녹화 도구 → 저장 → 로더', () => {
  // 감지 루프에서 받은 것처럼 performance.now 기준 t와 반올림 전 좌표
  const raw: Frame[] = sample().frames.map((f, i) => ({
    ...f,
    t: 12_345.678 + i * 66.7,
    face: f.face && { ...f.face, landmarks: f.face.landmarks.map(([x, y, z]) => [x + 1e-7, y, z] as [number, number, number]) },
    meta: i === 0 ? { brightness: 0.4567891 } : undefined,
  })).map((f) => (f.meta ? f : { t: f.t, face: f.face, hands: f.hands }));

  it('buildRecordedFixture: t를 0부터로, 좌표를 반올림, fps는 실제 평균', () => {
    const fx = buildRecordedFixture({ name: 'chinrest-01', label: { habit: 'chinRest', expected: 'positive' }, note: '왼손', frames: raw });
    expect(fx.name).toBe('recorded/chinrest-01');
    expect(fx.kind).toBe('recorded');
    expect(fx.frames[0]?.t).toBe(0);
    expect(fx.frames[1]?.t).toBe(67);
    expect(fx.fps).toBe(15);
    expect(fx.frames[0]?.meta?.brightness).toBe(0.457);
    const x = fx.frames[0]!.face!.landmarks[0]![0];
    expect(x).toBe(Number(x.toFixed(thresholds.recorder.coordDecimals)));
    expect(errorsOf(fx)).toEqual([]);
    expect(toFixtureFrame({ t: 5, face: null, hands: [] }, 5)).toEqual({ t: 0, face: null, hands: [] });
  });

  it('메인 saveRecordedFixture로 저장한 JSON이 loadFixtureFile 검증을 통과하고, 같은 이름은 덮어쓰지 않는다', async () => {
    const fx = buildRecordedFixture({ name: 'neg-talking', label: { habit: null, expected: 'negative' }, note: '말하기', frames: raw });
    const saved = await saveRecordedFixture(tmp, fx);
    expect(saved).toEqual({ ok: true, path: join(tmp, RECORDED_SUBDIR, 'neg-talking.json'), frames: raw.length });
    const loaded = loadFixtureFile(join(tmp, RECORDED_SUBDIR, 'neg-talking.json'));
    expect(loaded).toEqual(fx);
    // 프레임이 한 줄에 하나
    const text = readFileSync(join(tmp, RECORDED_SUBDIR, 'neg-talking.json'), 'utf8');
    expect(text.split('\n').filter((l) => l.startsWith('    {"t":'))).toHaveLength(raw.length);
    expect(await saveRecordedFixture(tmp, fx)).toMatchObject({ ok: false, error: 'exists' });
  });

  it('잘못된 이름·형식은 저장하지 않는다', async () => {
    const fx = buildRecordedFixture({ name: 'x', label: { habit: null, expected: 'negative' }, note: '', frames: raw });
    expect(await saveRecordedFixture(tmp, { ...fx, name: 'recorded/../evil' })).toMatchObject({ ok: false, error: 'invalidName' });
    expect(await saveRecordedFixture(tmp, { ...fx, name: 'synthetic/x' })).toMatchObject({ ok: false, error: 'invalid' });
    expect(await saveRecordedFixture(tmp, { ...fx, version: 2 })).toMatchObject({ ok: false, error: 'invalid' });
  });

  it('loadFixtureFile: 형식 오류·JSON 오류는 FixtureError', () => {
    const bad = join(tmp, 'bad.json');
    writeFileSync(bad, serializeFixture({ ...sample(), fps: 0 }));
    expect(() => loadFixtureFile(bad)).toThrow(FixtureError);
    writeFileSync(bad, '{');
    expect(() => loadFixtureFile(bad)).toThrow(/JSON 파싱 실패/);
  });
});

describe('커밋된 녹화 픽스처·오탐 스냅샷', () => {
  const files = [...listFixtureFiles(RECORDED_DIR), ...listFixtureFiles(FALSE_POSITIVES_DIR)];
  it.runIf(files.length === 0)('아직 녹화 픽스처가 없다 (task-02 이후 사용자 녹화)', () => {
    expect(files).toEqual([]);
  });
  it.each(files)('%s 가 형식 검증을 통과한다', (file) => {
    expect(() => loadFixtureFile(file)).not.toThrow();
  });
});
