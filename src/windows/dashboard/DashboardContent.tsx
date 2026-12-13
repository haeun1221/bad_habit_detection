// 대시보드 본문 (SPEC 8.3 1~4·6번, task-06). 대시보드 창과 브라우저 하네스가 같이 쓴다.
// 위에서 아래: 상태 바(+ 얼굴 미인식 안내) → 감지 모드 → 오늘 현황 → 리포트 → (해결 방법 제안: task-07) → 기록 전체 삭제.
import { useState } from 'react';
import type { ReportRange } from '../../report/index';
import type { Api } from '../../shared/api';
import { ClearRecords } from './ClearRecords';
import { ReportPanel } from './ReportPanel';
import { SessionControls } from './SessionControls';
import { TodayCards } from './TodayCards';
import { useRefreshTick, useSessions } from './useReport';

export function DashboardContent({ api }: { api: Api }) {
  const [range, setRange] = useState<ReportRange>('today');
  const [tick, refresh] = useRefreshTick(api);
  const today = useSessions(api, 'today', tick);
  const week = useSessions(api, '7d', tick);
  return (
    <>
      <SessionControls api={api} />
      <TodayCards api={api} data={today} />
      <ReportPanel range={range} onRange={setRange} rangeData={range === 'today' ? today : week} todayData={today} />
      <ClearRecords api={api} onCleared={refresh} />
    </>
  );
}
