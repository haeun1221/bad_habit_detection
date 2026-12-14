// 브라우저 e2e 하네스 (SPEC 11장). 감지·펫·대시보드를 한 페이지에 띄우고 메모리 API로 연결한다.
// task-01: 쿼리(?mock, ?fast, ?dev)와 세션 상태 노출.
// task-02: ?mock=<픽스처>면 Mock 공급자, 없으면 실제 MediaPipe + 웹캠(e2e에서는 Chromium 가짜 카메라). 상태는 body의 data-* 속성.
// task-03: 프레임마다 특징·판정을 돌려 습관별 data-habit-state를 갱신한다.
// task-05: Electron과 같은 흐름. 대시보드 상태 바·감지 모드(SessionControls) → 메모리 api(sessionController) →
//          detector:control → 감지 쪽(detectorSession) → 이벤트·알림 → 메모리 기록. 기록은 body data-session-count 등으로 노출.
// task-06: 펫(PetView: 말풍선, 개발 모드 "아니에요")과 대시보드 본문(DashboardContent: 얼굴 미인식 안내, 오늘 현황, 리포트, 기록 삭제).
//          오탐 스냅샷 수는 body data-false-positive-count.
// task-06 검수 반영: ?dev=1(개발 실행 + 개발 모드 켬), ?devBuild=1(개발 실행 + 꺼짐), ?placement=below(pet:layout 흉내).
//          body data-dev-build, data-dev-mode(감지 쪽이 devMode:get/changed로 갱신).
import { useEffect, useRef, useState } from 'react';
import { createMediapipeProvider, mediapipeDeps } from '../../camera/mediapipeProvider';
import { createMockProvider } from '../../camera/mockProvider';
import { modelPaths } from '../../camera/modelPaths';
import type { LandmarkProvider } from '../../camera/provider';
import { thresholds } from '../../config/thresholds';
import { windowTitle } from '../../content/advice';
import { asMemoryApi, getApi } from '../../shared/api';
import { parseQuery } from '../../shared/query';
import type { HabitState } from '../../shared/types';
import { DashboardContent } from '../../windows/dashboard/DashboardContent';
import { createDetectorSession } from '../../windows/detector/detectorSession';
import { initialHabitStates } from '../../windows/detector/habitPipeline';
import { HabitStateView } from '../../windows/detector/HabitStateView';
import { PetView } from '../../windows/pet/PetView';
import { loadHarnessFixture } from './fixtures';
import '../../windows/dashboard/dashboard.css';
import '../../windows/pet/petView.css';

export function HarnessApp() {
  const [query] = useState(() => parseQuery(window.location.search));
  const [api] = useState(() => getApi({ devBuild: query.devBuild, devMode: query.dev, placement: query.placement }));
  const videoRef = useRef<HTMLVideoElement>(null);
  const [habitStates, setHabitStates] = useState<HabitState[]>(initialHabitStates);

  useEffect(() => {
    const body = document.body.dataset;
    body.sessionState = 'idle';
    body.mock = query.mock ?? '';
    body.fast = String(query.fast);
    body.devBuild = String(api.devBuild);
    body.api = api.kind;
    body.provider = query.mock ? 'mock' : 'mediapipe';
  }, [query, api]);

  // 감지 쪽: detector:control을 받아 감지 루프 + 판정 + 이벤트 조립
  useEffect(() => {
    const body = document.body.dataset;
    let frames = 0;
    let t0 = 0;
    const mock = query.mock;
    const session = createDetectorSession({
      api,
      createProvider: (): LandmarkProvider =>
        mock ? createMockProvider(() => loadHarnessFixture(mock)) : createMediapipeProvider(mediapipeDeps(modelPaths(window.location.href))),
      video: videoRef.current,
      fast: query.fast,
      target: body,
      onHabitStates: setHabitStates,
      onStarted: () => {
        frames = 0;
        t0 = performance.now();
        delete body.loadMs;
      },
      onFrame: (frame) => {
        frames += 1;
        body.frameCount = String(frames);
        body.face = frame.face ? 'present' : 'none';
        body.hands = String(frame.hands.length);
        if (body.loadMs === undefined) body.loadMs = String(Math.round(performance.now() - t0));
      },
    });
    const off = api.detector.onControl((payload) => session.handle(payload));
    return () => {
      off();
      session.dispose();
    };
  }, [api, query]);

  // 메모리 기록 노출 (세션 수, 마지막 세션의 이벤트·구간 수, endedAt 여부, 알림 수)
  useEffect(() => {
    const memory = asMemoryApi(api);
    if (!memory) return;
    const body = document.body.dataset;
    const expose = () => {
      const sessions = memory.records.sessions();
      const last = sessions.at(-1);
      body.sessionCount = String(sessions.length);
      body.lastSessionEnded = String(last ? last.endedAt !== null : false);
      body.lastSessionSegments = String(last?.segments.length ?? 0);
      body.lastSessionEvents = last ? last.events.map((e) => `${e.habit}:${e.endedAt === null ? 'open' : 'closed'}:${e.alerted ? 'alerted' : 'silent'}`).join(',') : '';
      body.alertCount = String(memory.records.alerts().length);
      body.falsePositiveCount = String(memory.records.falsePositives().length);
    };
    expose();
    return memory.records.onChange(expose);
  }, [api]);

  return (
    <main data-testid="harness">
      <h1>{windowTitle.harness}</h1>
      {/* 대시보드(1400 DIP 디자인 폭)는 펫 옆에 둔다: 펫·말풍선과 감지 시작 버튼이 스크롤 없이 한 화면에 보이게 */}
      <div className="harness-layout">
        <div className="harness-row">
          <div className="harness-pet" style={thresholds.pet.windowDip}>
            <PetView api={api} fast={query.fast} />
          </div>
          <div>
            <video ref={videoRef} muted playsInline width={160} height={120} />
            <HabitStateView states={habitStates} />
          </div>
        </div>
        <DashboardContent api={api} />
      </div>
    </main>
  );
}
