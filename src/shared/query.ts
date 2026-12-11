// 테스트용 쿼리 파싱 (SPEC 1.2): ?mock=<픽스처>, ?fast=1, ?dev=1

export interface TestQuery {
  /** MockProvider가 재생할 픽스처 이름. 없으면 null */
  mock: string | null;
  /** 시간 값 가속 */
  fast: boolean;
  /** 브라우저 하네스에서 개발 모드 흉내 */
  dev: boolean;
}

function isOn(value: string | null): boolean {
  return value === '1' || value === 'true' || value === '';
}

export function parseQuery(search: string): TestQuery {
  const params = new URLSearchParams(search);
  const mock = params.get('mock');
  return {
    mock: mock ? mock : null,
    fast: isOn(params.get('fast')),
    dev: isOn(params.get('dev')),
  };
}
