// 감지 창 (숨김, SPEC 8.1). task-01: 세션 상태 idle 노출. task-03: 습관별 data-habit-state 자리.
// task-05: detector:control을 받아 웹캠 + MediaPipe 감지 루프 + 판정 + 이벤트·알림 전송(detectorSession). 정지하면 카메라를 끈다.
import { useEffect, useRef, useState } from 'react';
import { createMediapipeProvider, mediapipeDeps } from '../../camera/mediapipeProvider';
import { modelPaths } from '../../camera/modelPaths';
import { getApi } from '../../shared/api';
import { parseQuery } from '../../shared/query';
import type { HabitState } from '../../shared/types';
import { createDetectorSession } from './detectorSession';
import { initialHabitStates } from './habitPipeline';
import { HabitStateView } from './HabitStateView';

export function DetectorApp() {
  const [habitStates, setHabitStates] = useState<HabitState[]>(initialHabitStates);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const api = getApi();
    const query = parseQuery(window.location.search);
    const body = document.body.dataset;
    body.sessionState = 'idle';
    const session = createDetectorSession({
      api,
      createProvider: () => createMediapipeProvider(mediapipeDeps(modelPaths(window.location.href))),
      video: videoRef.current,
      fast: query.fast,
      dev: api.isDev,
      target: body,
      onHabitStates: setHabitStates,
    });
    const off = api.detector.onControl((payload) => session.handle(payload));
    return () => {
      off();
      session.dispose();
    };
  }, []);

  return (
    <>
      <video ref={videoRef} muted playsInline hidden />
      <HabitStateView states={habitStates} />
    </>
  );
}
