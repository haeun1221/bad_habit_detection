// 하네스 ?mock=<이름> 픽스처 찾기 (개발 전용).
// synthetic/<이름>: tests/fixtures/synthetic/build.ts의 SYNTHETIC에서 만든다.
// recorded/<이름>: tests/fixtures/recorded/<이름>.json (Vite가 필요할 때 읽는다).
// harness/<이름>: 하네스 e2e 전용 합성 장면 (습관 두 개가 함께 확정되는 등 라벨 하나로 표현할 수 없어 혼동 행렬에는 넣지 않는다).
import { buildFixture, chinRestAndNailScene, SYNTHETIC } from '../../../tests/fixtures/synthetic/build';
import { validateFixture } from '../../shared/fixtureFormat';
import type { Fixture } from '../../shared/types';

const recorded = import.meta.glob<unknown>('../../../tests/fixtures/recorded/*.json', { import: 'default' });

/** 손톱 손이 들어오는 시각: ?fast=1에서 턱 괴기와 손톱이 같은 프레임(약 1.1초)에 확정되게 맞춘 값 */
const CHIN_AND_NAIL_NAIL_START_MS = 600;
const CHIN_AND_NAIL_SECONDS = 8;

const HARNESS_ONLY: Record<string, () => Fixture> = {
  /** 턱 괴기 + 손톱이 함께 확정 (task-06: 개발 모드 말풍선 2개 쌓기 e2e) */
  'harness/chinrest-and-nail': () =>
    buildFixture({
      name: 'harness/chinrest-and-nail',
      label: { habit: null, expected: 'negative' },
      note: '턱 괴기(왼손) + 손톱(오른손 검지 입 안 반복), 하네스 e2e 전용',
      seconds: CHIN_AND_NAIL_SECONDS,
      scene: chinRestAndNailScene(CHIN_AND_NAIL_NAIL_START_MS),
    }),
};

export async function loadHarnessFixture(name: string): Promise<Fixture> {
  const only = HARNESS_ONLY[name];
  if (only) return only();
  const synthetic = SYNTHETIC[name];
  if (synthetic) return synthetic();
  const path = Object.keys(recorded).find((p) => p.endsWith(`/${name}.json`));
  const load = path ? recorded[path] : undefined;
  if (!load) throw new Error(`픽스처 없음: ${name}`);
  const check = validateFixture(await load());
  if (!check.ok) throw new Error(`픽스처 형식 오류: ${name}\n${check.errors.join('\n')}`);
  return check.fixture;
}
