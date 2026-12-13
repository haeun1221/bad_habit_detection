// 테스트용 쿼리 파싱 (SPEC 1.2): ?mock=<픽스처>, ?fast=1, ?dev=1, ?devBuild=1, ?placement=below
import type { PetPlacement } from './types';

export interface TestQuery {
  /** MockProvider가 재생할 픽스처 이름. 없으면 null */
  mock: string | null;
  /** 시간 값 가속 */
  fast: boolean;
  /** 브라우저 하네스: 개발 실행 + 개발 모드 켬 (?dev=1) */
  dev: boolean;
  /** 브라우저 하네스: 개발 실행 (?dev=1 또는 ?devBuild=1). ?devBuild=1만 있으면 개발 모드는 꺼진 채 시작 */
  devBuild: boolean;
  /** 브라우저 하네스: 메인의 pet:layout 흉내 (?placement=below, 없으면 above) */
  placement: PetPlacement;
}

function isOn(value: string | null): boolean {
  return value === '1' || value === 'true' || value === '';
}

export function parseQuery(search: string): TestQuery {
  const params = new URLSearchParams(search);
  const mock = params.get('mock');
  const dev = isOn(params.get('dev'));
  return {
    mock: mock ? mock : null,
    fast: isOn(params.get('fast')),
    dev,
    devBuild: dev || isOn(params.get('devBuild')),
    placement: params.get('placement') === 'below' ? 'below' : 'above',
  };
}
