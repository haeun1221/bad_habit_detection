// 대시보드 상태 바 + 감지 모드 영역 (SPEC 8.3 1~2번, FR-01, FR-03, DEC-023, DEC-024, task-05).
// 대시보드 창과 브라우저 하네스가 같이 쓴다. 설정·세션 상태는 api(IPC 또는 메모리)로만 읽고 쓴다.
// DOM: 상태 바 data-session-state·data-provider-status·data-fps, 시작/정지 버튼 data-testid=session-start|session-stop.
// task-06: 상태 바 아래 얼굴 미인식 안내 1줄(DEC-018, detector:faceNotice). data-testid=face-notice, data-face-notice=<이유|''>.
// task-06 검수 반영(DEC-051): 개발 실행(api.devBuild)일 때만 상태 바에 "개발 모드" 스위치. data-testid=dev-mode-switch, data-dev-mode=on|off.
// lesson 007(DEC-055): 녹화 도구가 카메라를 쓰는 동안 시작 버튼을 막고 이유 1줄, 녹화 도구가 감지를 멈췄으면 1줄(카메라가 꺼지면 지움).
//   상태 바 data-recorder-camera=in-use|off, data-recorder-stopped=true|false. 안내 data-testid=recorder-stopped, recorder-blocks-start.
// task-08(SPEC 8.3.1): 모양만 바뀜. 모델 상태는 틀 없는 보조 글자, 선택 감지 습관은 칩(chip, 진짜 체크박스를 보이게).
// 기본 화면 분리: 상태·버튼(StatusBlock)은 왼쪽 열 설명 아래, 감지 모드(ModeCell)는 오른쪽 칸 그리드에 따로 놓는다.
//   두 조각이 같은 설정·세션 상태를 쓰므로 useSessionControls 한 번의 결과를 둘에 넘긴다(기능·DOM 속성은 그대로).
// 검수 반영: 상태 줄 한 줄 = [감지 시작/정지] → "모델 상태 : 값"(틀 없는 글자). fps는 사용자에게 보이지 않음(data-fps 속성만 유지). 세 요소 높이(--space-control)·글자·굵기(--weight-status) 같음.
//   개발 모드 스위치는 상태 줄에서 빠져 테마 세그먼트 아래(DashboardContent)에 알약 토글 버튼 모양으로 놓인다(DevModeSwitch export).
//   감지 모드 칸 제목 아래 설명(dashboardText.modeDescription).
// 마리모 톤 목업: 시작·정지는 52px 알약, 모델 상태는 "● 모델 상태 · 값" 알약(점 data-status-dot=idle|running|error).
//   감지 모드는 카드 + 라디오형 알약 칩 2개, 선택 습관도 알약 칩. 진짜 radio·checkbox를 칩 전체 위에 투명하게 겹친다
//   (클릭·키보드·e2e .check() 그대로). 개발 모드 알약은 켜지면 포인트 색 점·테두리.
import { useEffect, useRef, useState } from 'react';
import { dashboardText, faceNoticeText, habitName } from '../../content/advice';
import { HABITS } from '../../detectors/index';
import { canStart } from '../../session/settings.pure';
import type { Api } from '../../shared/api';
import type { RecorderCameraPayload, SessionStatePayload } from '../../shared/ipc';
import { DEFAULT_PET_EFFECT_PREFERENCE } from '../../config/petEffects';
import type { FaceNoticeReason, Habit, PetEffectPreference, Settings } from '../../shared/types';
import { useDevMode } from '../useDevMode';

const FPS_DIGITS = 1;
const t = dashboardText;

/** 모델 상태 알약 점 색 종류: 감지 중 = 포인트, 오류 = 빨강, 그 밖(정지·로딩·준비됨) = 회색 */
export function modelStatusDot(s: SessionStatePayload): 'idle' | 'running' | 'error' {
  if (s.state === 'error' || s.providerStatus === 'error') return 'error';
  return s.state === 'running' ? 'running' : 'idle';
}

/** 상태 바 모델 상태 문구 (로딩 중/준비됨/감지 중/정지/오류/CPU 사용 중) */
export function modelStatusLabel(s: SessionStatePayload): string {
  if (s.state === 'idle') return t.modelStatus.idle;
  if (s.state === 'error' || s.providerStatus === 'error') return t.modelStatus.error;
  if (s.state === 'running') return s.providerStatus === 'gpu-failed-cpu' ? t.modelStatus.runningCpu : t.modelStatus.running;
  return s.providerStatus === 'ready' || s.providerStatus === 'gpu-failed-cpu' ? t.modelStatus.ready : t.modelStatus.loading;
}

const INITIAL_STATE: SessionStatePayload = { state: 'idle', providerStatus: null, fps: 0 };
const RECORDER_OFF: RecorderCameraPayload = { inUse: false, stoppedSession: false };

/**
 * 개발 모드 알약 토글 (DEC-051). 기본 꺼짐, 저장하지 않음. 화면 값은 응답과 devMode:changed로만 정한다.
 * 진짜 checkbox(role="switch")를 알약 전체 위에 투명하게 겹쳐 두고(클릭·키보드·.check() 그대로), 알약·점·글자는 그 뒤 span으로 그린다.
 */
export function DevModeSwitch({ api }: { api: Api }) {
  const [on, set] = useDevMode(api);
  return (
    <label className="dev-mode-toggle" data-on={String(on)}>
      <input
        type="checkbox"
        role="switch"
        aria-label={t.devModeSwitch}
        data-testid="dev-mode-switch"
        data-dev-mode={on ? 'on' : 'off'}
        checked={on}
        onChange={(e) => set(e.target.checked)}
      />
      <span className="dev-mode-pill" aria-hidden="true">
        <span className="dev-mode-dot" />
        {t.devModeSwitch}
      </span>
    </label>
  );
}

export type SessionControlsState = ReturnType<typeof useSessionControls>;

/** 상태 바·감지 모드가 함께 쓰는 설정·세션 상태와 동작 */
export function useSessionControls(api: Api) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [state, setState] = useState<SessionStatePayload>(INITIAL_STATE);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<FaceNoticeReason | null>(null);
  const [recorder, setRecorder] = useState<RecorderCameraPayload>(RECORDER_OFF);

  useEffect(() => {
    let alive = true;
    const offSettings = api.settings.onChanged((s) => setSettings(s));
    const offState = api.session.onState((s) => setState(s));
    const offNotice = api.faceNotice.onChanged((r) => setNotice(r));
    const offRecorder = api.recorder.onChanged((r) => setRecorder(r));
    void api.settings.get().then((s) => alive && setSettings((cur) => cur ?? s));
    void api.session.get().then((s) => alive && setState(s));
    void api.recorder.get().then((r) => alive && setRecorder(r));
    return () => {
      alive = false;
      offSettings();
      offState();
      offNotice();
      offRecorder();
    };
  }, [api]);

  const active = state.state !== 'idle';
  const startable = settings !== null && canStart(settings) && !recorder.inUse;

  const selectedMode = settings?.detectionMode === 'selected';
  const selected = settings?.selectedHabits ?? [];
  const noneSelected = selectedMode && selected.length === 0;

  // 마지막으로 보낸 settings:set 번호. 늦게 온 이전 요청의 응답이 최신 낙관 값을 덮지 않게 한다.
  const requestSeq = useRef(0);

  // 제어 컴포넌트라 IPC 응답을 기다리면 클릭 직후 React가 checked를 되돌린다.
  // 로컬 설정을 바로(낙관적으로) 바꾸고, 응답(메인이 되돌린 값 포함, DEC-044)이나 settings:changed 값으로 확정한다.
  const update = (patch: Partial<Settings>) => {
    const seq = ++requestSeq.current;
    setSettings((cur) => (cur ? { ...cur, ...patch } : cur));
    api.settings.set(patch).then(
      (s) => {
        if (seq === requestSeq.current) setSettings(s);
      },
      () => {
        // 실패하면 메인의 현재 값으로 되돌린다
        if (seq === requestSeq.current) void api.settings.get().then(setSettings);
      },
    );
  };

  const toggleHabit = (habit: Habit, on: boolean) => {
    const next = on ? [...selected, habit] : selected.filter((h) => h !== habit);
    update({ selectedHabits: HABITS.filter((h) => next.includes(h)) });
  };

  const onStart = () => {
    setBusy(true);
    void api.session.start().finally(() => setBusy(false));
  };
  const onStop = () => {
    setBusy(true);
    void api.session.stop().finally(() => setBusy(false));
  };

  return { api, settings, state, busy, notice, recorder, active, startable, selectedMode, selected, noneSelected, update, toggleHabit, onStart, onStop };
}

/** 상태 바: 감지 시작/정지, 모델 상태(라벨 + 알약), fps 한 줄 + 안내 줄 */
export function StatusBlock({ ctl }: { ctl: SessionControlsState }) {
  const { state, busy, notice, recorder, active, startable, onStart, onStop } = ctl;
  return (
    <section
      className="status-bar"
      data-testid="status-bar"
      aria-label={t.statusHeading}
      data-session-state={state.state}
      data-provider-status={state.providerStatus ?? ''}
      data-fps={state.fps.toFixed(FPS_DIGITS)}
      data-recorder-camera={recorder.inUse ? 'in-use' : 'off'}
      data-recorder-stopped={String(recorder.stoppedSession)}
    >
      {active ? (
        <button type="button" className="pill-button session-button stop" data-testid="session-stop" disabled={busy} onClick={onStop}>
          {t.stop}
        </button>
      ) : (
        <button type="button" className="pill-button primary session-button start" data-testid="session-start" disabled={busy || !startable} onClick={onStart}>
          {t.start}
        </button>
      )}
      <span className="status-model" data-testid="model-status" data-status-dot={modelStatusDot(state)}>
        <span className="status-dot" aria-hidden="true" />
        <span className="status-model-text">
          <span className="status-model-label">{t.modelStatusLabel}</span>
          <span className="status-model-value">{modelStatusLabel(state)}</span>
        </span>
      </span>
      <p className="status-hint">{t.cameraHint}</p>
      <p className="recorder-notice" data-testid="recorder-stopped" role="status" hidden={!recorder.stoppedSession}>
        {recorder.stoppedSession ? t.recorderStoppedSession : ''}
      </p>
      <p className="recorder-notice" data-testid="recorder-blocks-start" role="status" hidden={!recorder.inUse}>
        {recorder.inUse ? t.recorderBlocksStart : ''}
      </p>
      <p className="face-notice" data-testid="face-notice" data-face-notice={active && notice ? notice : ''} role="status" hidden={!active || !notice}>
        {active && notice ? faceNoticeText[notice] : ''}
      </p>
    </section>
  );
}

const PET_EFFECT_OPTIONS: readonly PetEffectPreference[] = ['auto', 'light', 'dark'];

/** 펫 배경 효과 선택 (task-09, SPEC 8.2.1): 라디오형 알약 칩 3개. 저장은 settings:set, 펫 반영은 메인이 한다 */
export function PetEffectSelect({ ctl }: { ctl: SessionControlsState }) {
  const { settings, update } = ctl;
  const current = settings?.petEffect ?? DEFAULT_PET_EFFECT_PREFERENCE;
  // 드롭다운 (검수 2026-12-14): 개발 모드 알약과 같은 모양. 진짜 <select>를 알약 전체 위에 투명하게 겹친다(클릭·키보드는 select가 받는다)
  return (
    <label className="pet-effect" data-testid="pet-effect" data-pet-effect-pref={settings ? current : ''} title={t.petEffectDescriptions[current]}>
      <select
        data-testid="pet-effect-select"
        aria-label={t.petEffectHeading}
        value={current}
        disabled={!settings}
        onChange={(e) => update({ petEffect: e.target.value as (typeof PET_EFFECT_OPTIONS)[number] })}
      >
        {PET_EFFECT_OPTIONS.map((opt) => (
          <option key={opt} value={opt} data-testid={`pet-effect-option-${opt}`}>
            {t.petEffectOptions[opt]}
          </option>
        ))}
      </select>
      <span className="dev-mode-pill pet-effect-pill" aria-hidden="true">
        {t.petEffectHeading} · {t.petEffectOptions[current]}
        <span className="pet-effect-caret">▾</span>
      </span>
    </label>
  );
}

/** 감지 모드 칸: 전체/선택, 선택 습관 칩 */
export function ModeCell({ ctl }: { ctl: SessionControlsState }) {
  const { settings, active, selectedMode, selected, noneSelected, update, toggleHabit } = ctl;
  return (
    <section className="card mode" data-testid="detection-mode" aria-label={t.modeHeading} data-mode={settings?.detectionMode ?? ''}>
      <h2 className="card-title">{t.modeHeading}</h2>
      <p className="card-description">{t.modeDescription}</p>
      <div className="mode-options" role="radiogroup" aria-label={t.modeHeading}>
        <label className={`chip${settings?.detectionMode === 'all' ? ' selected' : ''}`}>
          <input
            type="radio"
            name="detection-mode"
            data-testid="mode-all"
            checked={settings?.detectionMode === 'all'}
            disabled={!settings}
            onChange={() => update({ detectionMode: 'all' })}
          />
          <span className="chip-radio" aria-hidden="true" />
          {t.modeAll}
        </label>
        <label className={`chip${selectedMode ? ' selected' : ''}`}>
          <input
            type="radio"
            name="detection-mode"
            data-testid="mode-selected"
            checked={selectedMode}
            // 세션 중에는 감지 습관이 0개가 되는 변경을 막는다 (DEC-023)
            disabled={!settings || (active && selected.length === 0)}
            onChange={() => update({ detectionMode: 'selected' })}
          />
          <span className="chip-radio" aria-hidden="true" />
          {t.modeSelected}
        </label>
      </div>
      {selectedMode && (
        <div className="mode-habits">
          {HABITS.map((habit) => {
            const checked = selected.includes(habit);
            return (
              <label key={habit} className={`chip small${checked ? ' selected' : ''}`}>
                <input
                  type="checkbox"
                  data-testid={`habit-check-${habit}`}
                  checked={checked}
                  disabled={active && checked && selected.length === 1}
                  onChange={(e) => toggleHabit(habit, e.target.checked)}
                />
                <span className="chip-check" aria-hidden="true" />
                {habitName[habit]}
              </label>
            );
          })}
        </div>
      )}
      {noneSelected && (
        <p className="mode-warning" role="alert" data-testid="select-hint">
          {t.selectAtLeastOne}
        </p>
      )}
      <p className="mode-hint">{t.modeChangeHint}</p>
    </section>
  );
}
