// 개발 모드 녹화 픽스처 저장 (SPEC 9장, task-02). electron을 import하지 않아서 unit 테스트에서 임시 폴더로 검증한다.
// 저장 위치: <프로젝트 루트>/tests/fixtures/recorded/<이름>.json. 같은 이름이 있으면 덮어쓰지 않는다.
// task-06: 개발 모드 "아니에요" 스냅샷은 <프로젝트 루트>/tests/fixtures/false-positives/<YYYYMMDD-HHmmss>-<habit>.json (SPEC 7장).
import { access, mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FALSE_POSITIVE_PREFIX } from '../../src/dev/falsePositive';
import { RECORDED_NAME_PATTERN, RECORDED_PREFIX, serializeFixture, validateFixture } from '../../src/shared/fixtureFormat';
import type { SaveFixtureResult } from '../../src/shared/ipc';
import type { Fixture } from '../../src/shared/types';

export const RECORDED_SUBDIR = join('tests', 'fixtures', 'recorded');
export const FALSE_POSITIVES_SUBDIR = join('tests', 'fixtures', 'false-positives');
/** 오탐 스냅샷 파일 이름 (<YYYYMMDD-HHmmss>-<habit>) */
const FALSE_POSITIVE_NAME_PATTERN = /^\d{8}-\d{6}-(chinRest|nailBiting|lipBiting)$/;

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function saveRecordedFixture(projectRoot: string, value: unknown): Promise<SaveFixtureResult> {
  const check = validateFixture(value);
  if (!check.ok) return { ok: false, error: 'invalid', detail: check.errors.join('\n') };
  const fixture = check.fixture;
  if (fixture.kind !== 'recorded' || !fixture.name.startsWith(RECORDED_PREFIX)) {
    return { ok: false, error: 'invalid', detail: `kind=recorded, name=${RECORDED_PREFIX}<이름> 이어야 함` };
  }
  const base = fixture.name.slice(RECORDED_PREFIX.length);
  if (!RECORDED_NAME_PATTERN.test(base)) return { ok: false, error: 'invalidName', detail: base };

  return writeNew(join(projectRoot, RECORDED_SUBDIR), base, fixture);
}

/** 개발 모드 "아니에요" 스냅샷 저장 (kind false-positive, label expected negative). 같은 이름이 있으면 덮어쓰지 않는다 */
export async function saveFalsePositiveFixture(projectRoot: string, value: unknown): Promise<SaveFixtureResult> {
  const check = validateFixture(value);
  if (!check.ok) return { ok: false, error: 'invalid', detail: check.errors.join('\n') };
  const fixture = check.fixture;
  if (fixture.kind !== 'false-positive' || fixture.label.expected !== 'negative' || !fixture.name.startsWith(FALSE_POSITIVE_PREFIX)) {
    return { ok: false, error: 'invalid', detail: `kind=false-positive, expected=negative, name=${FALSE_POSITIVE_PREFIX}<이름> 이어야 함` };
  }
  const base = fixture.name.slice(FALSE_POSITIVE_PREFIX.length);
  if (!FALSE_POSITIVE_NAME_PATTERN.test(base)) return { ok: false, error: 'invalidName', detail: base };
  return writeNew(join(projectRoot, FALSE_POSITIVES_SUBDIR), base, fixture);
}

async function writeNew(dir: string, base: string, fixture: Fixture): Promise<SaveFixtureResult> {
  const file = join(dir, `${base}.json`);
  try {
    await mkdir(dir, { recursive: true });
    if (await exists(file)) return { ok: false, error: 'exists', detail: file };
    const tmp = `${file}.tmp`;
    await writeFile(tmp, serializeFixture(fixture), 'utf8');
    await rename(tmp, file);
  } catch (error) {
    return { ok: false, error: 'io', detail: String(error) };
  }
  return { ok: true, path: file, frames: fixture.frames.length };
}
