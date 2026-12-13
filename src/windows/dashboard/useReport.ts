// 대시보드 리포트 데이터 (task-06). report:get으로 기간의 세션을 읽는다.
// 다시 읽는 때: 처음, 기간 탭 변경, 세션 상태 알림(session:state — 감지 중에는 fps 갱신마다 약 1초), 창 포커스, 기록 삭제 직후.
import { useCallback, useEffect, useState } from 'react';
import type { ReportRange } from '../../report/index';
import type { Api } from '../../shared/api';
import type { Session } from '../../shared/types';

/** 다시 읽기 신호. bump()를 부르면 즉시 다시 읽는다 */
export function useRefreshTick(api: Api): [number, () => void] {
  const [tick, setTick] = useState(0);
  const bump = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    const off = api.session.onState(bump);
    window.addEventListener('focus', bump);
    return () => {
      off();
      window.removeEventListener('focus', bump);
    };
  }, [api, bump]);
  return [tick, bump];
}

export interface ReportData {
  sessions: Session[];
  /** 읽은 시각 (epoch ms, 리포트 계산의 now) */
  now: number;
}

/** 기간의 세션. 처음 읽기 전에는 null */
export function useSessions(api: Api, range: ReportRange, tick: number): ReportData | null {
  const [data, setData] = useState<ReportData | null>(null);
  useEffect(() => {
    let alive = true;
    api.report.get(range).then(
      (sessions) => {
        if (alive) setData({ sessions, now: Date.now() });
      },
      (error: unknown) => console.error('[dashboard] report:get', error),
    );
    return () => {
      alive = false;
    };
  }, [api, range, tick]);
  return data;
}
