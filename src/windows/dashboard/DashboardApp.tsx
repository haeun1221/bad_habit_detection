// 대시보드 창 (SPEC 8.3). task-01: 제목. task-02: 개발 모드에서만 좌표 녹화 도구 열기 버튼(DEC-051: 스위치를 켰을 때만).
// task-05: 상태 바(모델 상태, fps, 시작/정지)와 감지 모드 영역. task-06: 얼굴 미인식 안내, 오늘 현황, 리포트, 기록 전체 삭제(DashboardContent).
// 해결 방법 제안은 task-07. task-08: h1은 DashboardContent 기본 화면 큰 제목(pageHeading, 글자는 appTitle과 같다),
// 녹화 도구 버튼(개발 모드만)은 [리포트 보기]와 같은 알약 디자인으로 왼쪽 열 맨 아래(같은 가로선, 왼쪽 끝). [리포트 보기]는 오른쪽 열 맨 아래 오른쪽 정렬.
// 마리모 톤 목업: 창 크기에 맞춰 1400×960 디자인을 통째로 맞춘다(fit).
import { useState } from 'react';
import { devText } from '../../content/advice';
import { getApi } from '../../shared/api';
import { useDevMode } from '../useDevMode';
import { DashboardContent } from './DashboardContent';
import './dashboard.css';

export function DashboardApp() {
  const [api] = useState(() => getApi());
  const [devMode] = useDevMode(api);
  const dev = devMode ? api.dev : undefined;
  return (
    <main data-testid="dashboard">
      <DashboardContent
        api={api}
        pageHeading
        fit
        footer={
          dev && (
            <button type="button" className="pill-button primary open-recorder" data-testid="open-recorder" onClick={() => dev.openRecorder()}>
              {devText.openRecorder}
            </button>
          )
        }
      />
    </main>
  );
}
