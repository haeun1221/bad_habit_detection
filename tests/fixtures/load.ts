// 픽스처 로더·검증 (SPEC 9장, task-02). 검사 규칙은 src/shared/fixtureFormat.ts(녹화 저장과 같은 코드).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { validateFixture, type FixtureCheck } from '../../src/shared/fixtureFormat';
import type { Fixture } from '../../src/shared/types';

export { validateFixture, type FixtureCheck };

export const FIXTURES_DIR = resolve(__dirname);
export const RECORDED_DIR = join(FIXTURES_DIR, 'recorded');
export const FALSE_POSITIVES_DIR = join(FIXTURES_DIR, 'false-positives');

export class FixtureError extends Error {
  constructor(
    readonly file: string,
    readonly errors: string[],
  ) {
    super(`${file}: 픽스처 형식 오류\n  - ${errors.join('\n  - ')}`);
    this.name = 'FixtureError';
  }
}

/** JSON 파일 하나를 읽고 검증한다. 형식이 틀리면 FixtureError */
export function loadFixtureFile(file: string): Fixture {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new FixtureError(file, [`JSON 파싱 실패: ${String(error)}`]);
  }
  const check = validateFixture(value);
  if (!check.ok) throw new FixtureError(file, check.errors);
  return check.fixture;
}

/** 폴더의 *.json 파일 목록 (없으면 빈 배열) */
export function listFixtureFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => join(dir, f));
}

/** 녹화 픽스처 + 오탐 스냅샷 전부 */
export function loadAllRecorded(): Fixture[] {
  return [...listFixtureFiles(RECORDED_DIR), ...listFixtureFiles(FALSE_POSITIVES_DIR)].map(loadFixtureFile);
}
