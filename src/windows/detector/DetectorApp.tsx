// 감지 창 (숨김). task-01: 빈 페이지, 세션 상태 idle만 노출 (SPEC 8.1).
import { useEffect, useState } from 'react';
import type { SessionStateName } from '../../shared/types';

export function DetectorApp() {
  const [sessionState] = useState<SessionStateName>('idle');

  useEffect(() => {
    document.body.dataset.sessionState = sessionState;
  }, [sessionState]);

  return null;
}
