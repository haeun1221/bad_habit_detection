// 대시보드 창 (SPEC 8.3). task-01: 제목. task-02: 개발 모드에서만 좌표 녹화 도구 열기 버튼.
// task-05: 상태 바(모델 상태, fps, 시작/정지)와 감지 모드 영역. task-06: 얼굴 미인식 안내, 오늘 현황, 리포트, 기록 전체 삭제(DashboardContent).
// 해결 방법 제안은 task-07.
import { useState } from 'react';
import { appTitle, devText } from '../../content/advice';
import { getApi } from '../../shared/api';
import { DashboardContent } from './DashboardContent';
import './dashboard.css';

export function DashboardApp() {
  const [api] = useState(() => getApi());
  const dev = api.isDev ? api.dev : undefined;
  return (
    <main data-testid="dashboard">
      <h1>{appTitle}</h1>
      <DashboardContent api={api} />
      {dev && (
        <button type="button" data-testid="open-recorder" onClick={() => dev.openRecorder()}>
          {devText.openRecorder}
        </button>
      )}
    </main>
  );
}
