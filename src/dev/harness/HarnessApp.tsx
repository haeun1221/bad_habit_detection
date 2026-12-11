// 브라우저 e2e 하네스 (SPEC 11장). 감지·펫·대시보드를 한 페이지에 띄우고 메모리 API로 연결한다.
// task-01: 쿼리(?mock, ?fast, ?dev)와 세션 상태 노출.
// task-02: "감지 시작"을 누르면 감지 루프를 돌린다. ?mock=<픽스처>면 Mock 공급자, 없으면 실제 MediaPipe + 웹캠
// (e2e에서는 Chromium 가짜 카메라). 상태는 body의 data-* 속성으로 노출한다.
// task-03: 프레임마다 특징·판정을 돌려 습관별 data-habit-state를 갱신한다(알림·기록 없음).
import { useCallback, useEffect, useRef, useState } from 'react';
import { createMediapipeProvider, mediapipeDeps } from '../../camera/mediapipeProvider';
import { createMockProvider } from '../../camera/mockProvider';
import { modelPaths } from '../../camera/modelPaths';
import type { LandmarkProvider } from '../../camera/provider';
import { devText, windowTitle } from '../../content/advice';
import { getApi } from '../../shared/api';
import { parseQuery } from '../../shared/query';
import type { Frame, HabitState } from '../../shared/types';
import { createHabitPipeline, initialHabitStates } from '../../windows/detector/habitPipeline';
import { HabitStateView, habitStatesKey } from '../../windows/detector/HabitStateView';
import { exposeStatus, startDetection, type Detection } from '../../windows/detector/loop';
import { loadHarnessFixture } from './fixtures';

export function HarnessApp() {
  const [query] = useState(() => parseQuery(window.location.search));
  const [api] = useState(() => getApi({ isDev: query.dev }));
  const [running, setRunning] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const detectionRef = useRef<Detection | null>(null);
  const framesRef = useRef(0);
  const [habitStates, setHabitStates] = useState<HabitState[]>(initialHabitStates);

  useEffect(() => {
    const body = document.body.dataset;
    body.sessionState = 'idle';
    body.mock = query.mock ?? '';
    body.fast = String(query.fast);
    body.dev = String(api.isDev);
    body.api = api.kind;
    body.provider = query.mock ? 'mock' : 'mediapipe';
  }, [query, api]);

  const stop = useCallback(() => {
    detectionRef.current?.stop();
    detectionRef.current = null;
    setRunning(false);
  }, []);

  useEffect(() => stop, [stop]);

  const start = () => {
    if (detectionRef.current) return;
    const mock = query.mock;
    const provider: LandmarkProvider = mock
      ? createMockProvider(() => loadHarnessFixture(mock))
      : createMediapipeProvider(mediapipeDeps(modelPaths(window.location.href)));
    framesRef.current = 0;
    // task-03: 프레임 → 특징 → 판정. ?fast=1이면 timing(true) (머무름 1/10)
    const pipeline = createHabitPipeline({ fast: query.fast, dev: query.dev });
    let lastKey = '';
    setHabitStates(initialHabitStates());
    const body = document.body.dataset;
    const t0 = performance.now();
    detectionRef.current = startDetection({
      provider,
      video: videoRef.current,
      onStatus: (s) => {
        exposeStatus(s, body);
        if (s.sessionState === 'running' && body.loadMs === undefined) body.loadMs = String(Math.round(performance.now() - t0));
        if (s.providerStatus) api.detector.status({ providerStatus: s.providerStatus, fps: s.fps });
      },
      onFrame: (frame: Frame) => {
        framesRef.current += 1;
        body.frameCount = String(framesRef.current);
        body.face = frame.face ? 'present' : 'none';
        body.hands = String(frame.hands.length);
        const states = pipeline.step(frame);
        const key = habitStatesKey(states);
        if (key !== lastKey) {
          lastKey = key;
          setHabitStates(states);
        }
      },
    });
    setRunning(true);
  };

  return (
    <main data-testid="harness">
      <h1>{windowTitle.harness}</h1>
      {running ? (
        <button type="button" data-testid="session-stop" onClick={stop}>
          {devText.harnessStop}
        </button>
      ) : (
        <button type="button" data-testid="session-start" onClick={start}>
          {devText.harnessStart}
        </button>
      )}
      <video ref={videoRef} muted playsInline width={160} height={120} />
      <HabitStateView states={habitStates} />
    </main>
  );
}
