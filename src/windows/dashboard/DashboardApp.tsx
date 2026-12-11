// 대시보드 창. task-01: 제목만 (SPEC 8.3). 내용은 task-05~07.
// task-02: 개발 모드에서만 좌표 녹화 도구 열기 버튼.
import { useState } from 'react';
import { appTitle, devText } from '../../content/advice';
import { getApi } from '../../shared/api';

export function DashboardApp() {
  const [api] = useState(() => getApi());
  const dev = api.isDev ? api.dev : undefined;
  return (
    <main data-testid="dashboard">
      <h1>{appTitle}</h1>
      {dev && (
        <button type="button" data-testid="open-recorder" onClick={() => dev.openRecorder()}>
          {devText.openRecorder}
        </button>
      )}
    </main>
  );
}
