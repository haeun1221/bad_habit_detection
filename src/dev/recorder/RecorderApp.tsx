// 좌표 녹화 도구 (FR-20, SPEC 9장, task-02). 개발 모드 전용 창.
// 카메라·모델 시작 → 미리보기(랜드마크 점 오버레이, fps) → 이름·라벨 입력 → 3초 카운트다운 → 녹화(최대 30초)
// → 메인이 tests/fixtures/recorded/<이름>.json으로 저장. 영상·이미지는 저장하지 않는다.
// task-03: 미리보기 중 판정 상태(data-habit-state)와 턱 괴기 점수·머무름을 개발용으로 보여 준다(알림·기록 없음).
// lesson 007(DEC-055): 카메라·모델 시작/끄기를 메인에 알린다(dev:recorderCamera). 메인이 진행 중 감지 세션을 멈췄으면 1줄 안내
//   (data-testid=recorder-stopped-session). 창이 닫히면 메인이 알아서 사용 끝으로 처리한다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createMediapipeProvider, mediapipeDeps } from '../../camera/mediapipeProvider';
import { modelPaths } from '../../camera/modelPaths';
import { thresholds } from '../../config/thresholds';
import { devText, habitName, providerStatusText, sessionStateText } from '../../content/advice';
import { getApi } from '../../shared/api';
import { alertCooldownMs, confirmedAlerts, createAlertPolicy, type AlertPolicy } from '../../session/alertPolicy.pure';
import { RECORDED_NAME_PATTERN } from '../../shared/fixtureFormat';
import type { FixtureExpected, Frame, Habit, HabitState } from '../../shared/types';
import { chinRestDebug, createHabitPipeline, initialHabitStates, mouthDebug, type HabitPipeline } from '../../windows/detector/habitPipeline';
import { HabitStateView, habitStatesKey } from '../../windows/detector/HabitStateView';
import { exposeStatus, startDetection, type Detection, type DetectionStatus } from '../../windows/detector/loop';
import { buildRecordedFixture } from './fixture';
import { drawOverlay } from './overlay';

type RecState = 'idle' | 'countdown' | 'recording' | 'saving';

const MS_PER_SECOND = 1000;
/** 녹화 중 경과 시간 표시 갱신 주기 */
const ELAPSED_REFRESH_MS = 200;
const HABITS: Habit[] = ['chinRest', 'nailBiting', 'lipBiting'];
const t = devText.recorder;

export function RecorderApp() {
  const [api] = useState(() => getApi());
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const detectionRef = useRef<Detection | null>(null);

  const [status, setStatus] = useState<DetectionStatus | null>(null);
  const [detected, setDetected] = useState({ face: false, hands: 0 });
  const [recState, setRecState] = useState<RecState>('idle');
  const [countdown, setCountdown] = useState(0);
  const [progress, setProgress] = useState({ sec: 0, frames: 0 });
  const [message, setMessage] = useState('');
  const [stoppedSession, setStoppedSession] = useState(false);

  const [name, setName] = useState('');
  const [habit, setHabit] = useState<Habit | ''>('');
  const [expected, setExpected] = useState<FixtureExpected>('positive');
  const [note, setNote] = useState('');

  // 녹화 중 프레임 (렌더링과 무관하므로 ref)
  const recordingRef = useRef(false);
  const framesRef = useRef<Frame[]>([]);
  const finishRef = useRef<() => void>(() => {});

  // 판정 (개발 표시)
  const pipelineRef = useRef<HabitPipeline | null>(null);
  const habitKeyRef = useRef('');
  const [habitStates, setHabitStates] = useState<HabitState[]>(initialHabitStates);
  const [chinDebug, setChinDebug] = useState<{ score: number; supported: boolean | null; pinchPosture: boolean | null; dwellSec: number }>({
    score: 0,
    supported: null,
    pinchPosture: null,
    dwellSec: 0,
  });
  // task-04: 손톱·입술 판단 근거 (문구가 바뀔 때만 다시 그림)
  const [mouthLines, setMouthLines] = useState<{ nail: string; lip: string; ambiguous: string; nailReason: string; lipReason: string }>({
    nail: '',
    lip: '',
    ambiguous: '',
    nailReason: 'none',
    lipReason: 'none',
  });

  // lesson 009(DEC-070): 녹화 도구가 확정해도 펫 알림을 보낸다(감지 세션과 같은 알림 간격·재알림, 세션 기록은 안 함).
  // 간격은 settings.alertIntervalMs. 녹화 도구는 fast를 쓰지 않는다
  const cooldownRef = useRef(alertCooldownMs(undefined, false));
  const policyRef = useRef<AlertPolicy | null>(null);
  const alertCountRef = useRef(0);
  useEffect(() => {
    const apply = (ms: unknown) => {
      cooldownRef.current = alertCooldownMs(ms, false);
      document.body.dataset.alertCooldownMs = String(cooldownRef.current);
    };
    apply(undefined);
    let changed = false;
    const off = api.settings.onChanged((s) => {
      changed = true;
      apply(s.alertIntervalMs);
    });
    void api.settings.get().then((s) => {
      if (!changed) apply(s.alertIntervalMs);
    });
    return off;
  }, [api]);

  const onFrame = useCallback((frame: Frame) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (canvas && video && video.videoWidth > 0) {
      if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
      if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) drawOverlay(ctx, frame);
    }
    setDetected((d) => (d.face === (frame.face !== null) && d.hands === frame.hands.length ? d : { face: frame.face !== null, hands: frame.hands.length }));
    const pipeline = pipelineRef.current;
    if (pipeline) {
      const states = pipeline.step(frame);
      policyRef.current ??= createAlertPolicy(() => cooldownRef.current);
      for (const s of confirmedAlerts(policyRef.current, states, Date.now())) {
        alertCountRef.current += 1;
        document.body.dataset.recorderAlertCount = String(alertCountRef.current);
        api.detector.alert({ eventId: `recorder-${globalThis.crypto.randomUUID()}`, habit: s.habit, confidence: s.confidence });
      }
      const key = habitStatesKey(states);
      if (key !== habitKeyRef.current) {
        habitKeyRef.current = key;
        setHabitStates(states);
      }
      const dbg = chinRestDebug(pipeline);
      if (dbg) {
        const dwellSec = Math.floor(dbg.dwellMs / MS_PER_SECOND);
        setChinDebug((c) =>
          c.score === dbg.score && c.supported === dbg.supported && c.pinchPosture === dbg.pinchPosture && c.dwellSec === dwellSec
            ? c
            : { score: dbg.score, supported: dbg.supported, pinchPosture: dbg.pinchPosture, dwellSec },
        );
      }
      const m = mouthDebug(pipeline);
      const next = {
        nail: m.nail ? devText.nailDebug(m.nail.reason, m.nail.tipsInMouth, m.nail.maxTipDepth, pipeline.detectors.th.zones.innerLineBand, m.nail.motionStd, Math.floor(m.nail.dwellMs / MS_PER_SECOND)) : '',
        lip: m.lip ? devText.lipDebug(m.lip.reason, m.lip.blendshape, m.lip.noHandEnabled, m.lip.pinch, m.lip.pinchIndexDepth, m.lip.pinchIndexNearInnerLine, m.lip.talking, Math.floor(m.lip.dwellMs / MS_PER_SECOND)) : '',
        ambiguous: devText.ambiguousMouth(m.ambiguousMouth.episodes, m.ambiguousMouth.frames),
        nailReason: m.nail?.reason ?? 'none',
        lipReason: m.lip?.reason ?? 'none',
      };
      setMouthLines((c) => (c.nail === next.nail && c.lip === next.lip && c.ambiguous === next.ambiguous ? c : next));
    }
    if (!recordingRef.current) return;
    framesRef.current.push(frame);
    const first = framesRef.current[0]!;
    if (frame.t - first.t >= thresholds.recorder.maxMs) finishRef.current();
  }, [api]);

  const startPreview = useCallback(() => {
    if (detectionRef.current) return;
    setMessage('');
    pipelineRef.current = createHabitPipeline({ fast: false, dev: true });
    habitKeyRef.current = '';
    setHabitStates(initialHabitStates());
    // DEC-055: 감지 세션과 동시에 돌지 않게 메인에 알린다 (메인이 진행 중 세션을 멈춤)
    void api.dev?.recorderCamera(true).then((r) => setStoppedSession(r.stoppedSession));
    const provider = createMediapipeProvider(mediapipeDeps(modelPaths(window.location.href)));
    detectionRef.current = startDetection({
      provider,
      video: videoRef.current,
      onFrame,
      onStatus: (s) => {
        setStatus(s);
        exposeStatus(s, document.body.dataset);
      },
    });
  }, [api, onFrame]);

  const stopPreview = useCallback(() => {
    recordingRef.current = false;
    framesRef.current = [];
    if (detectionRef.current) void api.dev?.recorderCamera(false);
    setStoppedSession(false);
    detectionRef.current?.stop();
    detectionRef.current = null;
    setRecState('idle');
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) drawOverlay(ctx, null);
  }, [api]);

  useEffect(() => stopPreview, [stopPreview]);

  useEffect(() => {
    document.body.dataset.recorderState = recState;
  }, [recState]);

  const finish = useCallback(async () => {
    if (!recordingRef.current) return;
    recordingRef.current = false;
    const frames = framesRef.current;
    framesRef.current = [];
    if (frames.length === 0) {
      setMessage(t.noFrames);
      setRecState('idle');
      return;
    }
    setRecState('saving');
    setMessage(t.saving);
    const fixture = buildRecordedFixture({ name, label: { habit: habit === '' ? null : habit, expected }, note, frames });
    if (!api.dev) {
      setMessage(t.saveResult({ ok: false, error: 'notDev' }));
    } else {
      setMessage(t.saveResult(await api.dev.saveFixture(fixture)));
    }
    setRecState('idle');
  }, [api, name, habit, expected, note]);

  useEffect(() => {
    finishRef.current = () => void finish();
  }, [finish]);

  // 카운트다운 → 녹화 시작
  useEffect(() => {
    if (recState !== 'countdown') return;
    const id = setTimeout(() => {
      if (countdown > 1) {
        setCountdown(countdown - 1);
        return;
      }
      framesRef.current = [];
      recordingRef.current = true;
      setProgress({ sec: 0, frames: 0 });
      setRecState('recording');
    }, MS_PER_SECOND);
    return () => clearTimeout(id);
  }, [recState, countdown]);

  // 녹화 중 경과 시간 표시
  useEffect(() => {
    if (recState !== 'recording') return;
    const id = setInterval(() => {
      const frames = framesRef.current;
      const first = frames[0];
      const last = frames[frames.length - 1];
      setProgress({ sec: first && last ? (last.t - first.t) / MS_PER_SECOND : 0, frames: frames.length });
    }, ELAPSED_REFRESH_MS);
    return () => clearInterval(id);
  }, [recState]);

  const startRecording = () => {
    if (!RECORDED_NAME_PATTERN.test(name)) {
      setMessage(t.invalidName);
      return;
    }
    if (expected === 'positive' && habit === '') {
      setMessage(t.positiveNeedsHabit);
      return;
    }
    setMessage('');
    setCountdown(Math.round(thresholds.recorder.countdownMs / MS_PER_SECOND));
    setRecState('countdown');
  };

  const running = status?.sessionState === 'running';
  const previewOn = status !== null && status.sessionState !== 'idle';
  const busy = recState !== 'idle';
  const maxSec = thresholds.recorder.maxMs / MS_PER_SECOND;

  return (
    <main className="recorder" data-testid="recorder">
      <h1>{t.heading}</h1>
      <p className="privacy">{t.privacy}</p>

      <div className="preview">
        <video ref={videoRef} muted playsInline />
        <canvas ref={canvasRef} data-testid="overlay" />
      </div>

      <section className="panel">
        {!previewOn ? (
          <button type="button" onClick={startPreview} data-testid="preview-start">
            {t.previewStart}
          </button>
        ) : (
          <button type="button" onClick={stopPreview} disabled={busy} data-testid="preview-stop">
            {t.previewStop}
          </button>
        )}
        {stoppedSession && <div data-testid="recorder-stopped-session">{t.stoppedSession}</div>}

        {status && (
          <div className="status" data-testid="status">
            <div>
              {t.status(
                sessionStateText[status.sessionState],
                status.providerStatus ? providerStatusText[status.providerStatus] : '-',
                status.fps,
              )}
            </div>
            {running && <div>{t.detected(detected.face, detected.hands)}</div>}
            {running && (
              <div
                data-testid="habit-debug"
                data-chin-support={chinDebug.supported === null ? 'none' : String(chinDebug.supported)}
                data-nail-reason={mouthLines.nailReason}
                data-lip-reason={mouthLines.lipReason}
              >
                <div>{devText.habitStatesHeading}</div>
                <HabitStateView states={habitStates} />
                <div>{devText.chinRestDebug(chinDebug.score, chinDebug.supported, chinDebug.pinchPosture, chinDebug.dwellSec)}</div>
                <div>{mouthLines.nail}</div>
                <div>{mouthLines.lip}</div>
                <div>{mouthLines.ambiguous}</div>
              </div>
            )}
            {status.handsEveryOther && <div>{t.handsEveryOther}</div>}
            {status.cameraError && <div>{t.cameraError(status.cameraError)}</div>}
          </div>
        )}

        <label>
          {t.nameLabel}
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePlaceholder} disabled={busy} />
        </label>
        <label>
          {t.habitLabel}
          <select value={habit} onChange={(e) => setHabit(e.target.value as Habit | '')} disabled={busy}>
            <option value="">{t.habitNone}</option>
            {HABITS.map((h) => (
              <option key={h} value={h}>
                {habitName[h]} ({h})
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.expectedLabel}
          <select value={expected} onChange={(e) => setExpected(e.target.value as FixtureExpected)} disabled={busy}>
            <option value="positive">{t.expectedPositive}</option>
            <option value="negative">{t.expectedNegative}</option>
          </select>
        </label>
        <label>
          {t.noteLabel}
          <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.notePlaceholder} rows={2} disabled={busy} />
        </label>
        <div className="hint" data-testid="record-duration-hint">{t.durationHint(maxSec)}</div>

        {recState === 'recording' ? (
          <button type="button" onClick={() => void finish()} data-testid="record-stop">
            {t.stop}
          </button>
        ) : (
          <button type="button" onClick={startRecording} disabled={!running || busy} data-testid="record-start">
            {t.record}
          </button>
        )}

        {recState === 'countdown' && <div className="countdown">{t.countdown(countdown)}</div>}
        {recState === 'recording' && <div className="recording">{t.recording(progress.sec, maxSec, progress.frames)}</div>}
        {message && <div className="message">{message}</div>}
      </section>

      <p className="legend">{t.legend}</p>
    </main>
  );
}
