// 하네스 ?mock=<이름> 픽스처 찾기 (개발 전용).
// synthetic/<이름>: tests/fixtures/synthetic/build.ts의 SYNTHETIC에서 만든다.
// recorded/<이름>: tests/fixtures/recorded/<이름>.json (Vite가 필요할 때 읽는다).
import { SYNTHETIC } from '../../../tests/fixtures/synthetic/build';
import { validateFixture } from '../../shared/fixtureFormat';
import type { Fixture } from '../../shared/types';

const recorded = import.meta.glob<unknown>('../../../tests/fixtures/recorded/*.json', { import: 'default' });

export async function loadHarnessFixture(name: string): Promise<Fixture> {
  const synthetic = SYNTHETIC[name];
  if (synthetic) return synthetic();
  const path = Object.keys(recorded).find((p) => p.endsWith(`/${name}.json`));
  const load = path ? recorded[path] : undefined;
  if (!load) throw new Error(`픽스처 없음: ${name}`);
  const check = validateFixture(await load());
  if (!check.ok) throw new Error(`픽스처 형식 오류: ${name}\n${check.errors.join('\n')}`);
  return check.fixture;
}
