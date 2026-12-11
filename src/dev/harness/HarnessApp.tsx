// 브라우저 e2e 하네스 (SPEC 11장). 감지·펫·대시보드를 한 페이지에 띄우고 메모리 API로 연결한다.
// task-01: 빈 페이지. 쿼리(?mock, ?fast, ?dev)와 세션 상태 idle만 노출한다.
import { useEffect, useState } from 'react';
import { windowTitle } from '../../content/advice';
import { getApi } from '../../shared/api';
import { parseQuery } from '../../shared/query';
import type { SessionStateName } from '../../shared/types';

export function HarnessApp() {
  const [query] = useState(() => parseQuery(window.location.search));
  const [api] = useState(() => getApi({ isDev: query.dev }));
  const [sessionState] = useState<SessionStateName>('idle');

  useEffect(() => {
    const body = document.body.dataset;
    body.sessionState = sessionState;
    body.mock = query.mock ?? '';
    body.fast = String(query.fast);
    body.dev = String(api.isDev);
    body.api = api.kind;
  }, [sessionState, query, api]);

  return (
    <main data-testid="harness">
      <h1>{windowTitle.harness}</h1>
    </main>
  );
}
