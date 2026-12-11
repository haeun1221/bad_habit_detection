// 개발 모드 녹화 픽스처 저장 (SPEC 9장, task-02). electron을 import하지 않아서 unit 테스트에서 임시 폴더로 검증한다.
// 저장 위치: <프로젝트 루트>/tests/fixtures/recorded/<이름>.json. 같은 이름이 있으면 덮어쓰지 않는다.
import { access, mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { RECORDED_NAME_PATTERN, RECORDED_PREFIX, serializeFixture, validateFixture } from '../../src/shared/fixtureFormat';
import type { SaveFixtureResult } from '../../src/shared/ipc';

export const RECORDED_SUBDIR = join('tests', 'fixtures', 'recorded');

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

  const dir = join(projectRoot, RECORDED_SUBDIR);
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
