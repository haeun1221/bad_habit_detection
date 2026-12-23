// 렌더러가 쓰는 API. Electron이면 preload가 노출한 window.api,
// 아니면(브라우저 하네스) 메모리 구현을 쓴다. (SPEC 2장, 11장)
// task-01: pet.click. task-02: detector.status, 개발 모드 전용 dev(녹화 도구).
// task-05: settings, session, detector.onControl|event|alert, records.clear. 메모리 구현은 메인과 같은 세션 흐름(sessionController)을 쓴다.
// task-06: pet.drag|mouseRegion|onAlert, detector.faceNotice, faceNotice.onChanged, report.get, dev.falsePositive|onSnapshotRequest.
// task-06 검수 반영: pet.onLayout(DEC-050), devBuild(이전 isDev)·devMode.get|set|onChanged(DEC-051).
// lesson 004: pet.initialPlacement(첫 렌더 방향), pet.layoutApplied(pet:layoutApplied).
// lesson 007(DEC-055): recorder.get|onChanged(녹화 도구 카메라 사용 상태), dev.recorderCamera(녹화 도구 → 메인).
import { buildFalsePositiveFixture } from '../dev/falsePositive';
import { rangeBounds } from '../report/index';
import { createRecorderGate } from '../session/recorderGate.pure';
import { createSessionController } from '../session/sessionController.pure';
import { withCurrentSession } from '../session/sessionRecord.pure';
import { defaultSettings } from '../session/settings.pure';
import { validateFixture } from './fixtureFormat';
import type {
  AlertPayload,
  DetectorControlPayload,
  DetectorStatusPayload,
  FalsePositivePayload,
  PetBusyPayload,
  PetDragPayload,
  PetGeometryPayload,
  PetWalkPayload,
  PetLayoutAppliedPayload,
  PetLayoutPayload,
  PetMouseRegionPayload,
  RecorderCameraPayload,
  ReportGetPayload,
  SaveFixtureResult,
  SessionStatePayload,
} from './ipc';
import { resolvePetEffect } from './petEffect';
import { normalizePetScale, petGeometry } from './petGeometry';
import type { FaceNoticeReason, Fixture, Frame, HabitEvent, PetEffect, PetPlacement, Session, Settings } from './types';

export interface DevApi {
  /** dev:openRecorder — 좌표 녹화 도구 창 열기 */
  openRecorder(): void;
  /** dev:saveFixture — tests/fixtures/recorded/<이름>.json 저장 */
  saveFixture(fixture: Fixture): Promise<SaveFixtureResult>;
  /** dev:falsePositive — 펫 말풍선 "아니에요": 이벤트 오탐 표시 + 직전 3초 스냅샷 저장 (task-06) */
  falsePositive(payload: FalsePositivePayload): Promise<SaveFixtureResult>;
  /** dev:snapshot — 감지 창: 메인의 스냅샷 요청에 링 버퍼 프레임으로 답한다 (task-06) */
  onSnapshotRequest(handler: () => Frame[]): Unsubscribe;
  /** dev:recorderCamera — 녹화 도구: 카메라·모델 시작(true, 진행 중 감지를 멈춤)/끔(false). 결과는 바뀐 뒤 상태 (DEC-055) */
  recorderCamera(inUse: boolean): Promise<RecorderCameraPayload>;
}

/** 구독 해제 함수 */
export type Unsubscribe = () => void;

export interface Api {
  /** 'electron' | 'memory' — 어떤 구현인지 */
  readonly kind: 'electron' | 'memory';
  /** 개발 실행(devBuild) 여부. 앱 실행 동안 고정 (SPEC 1.1, DEC-051). 개발 모드(스위치)는 devMode */
  readonly devBuild: boolean;
  readonly devMode: {
    /** devMode:get — 개발 모드 지금 값 (설치본은 늘 false) */
    get(): Promise<boolean>;
    /** devMode:changed */
    onChanged(cb: (on: boolean) => void): Unsubscribe;
    /** devMode:set — 대시보드 스위치. 결과는 바뀐 뒤 값. 개발 실행에서만 있다 */
    set?(on: boolean): Promise<boolean>;
  };
  readonly pet: {
    /** pet:click — 대시보드 열기/포커스 */
    click(): void;
    /** pet:drag — 드래그 중 창 이동 (메인이 workArea로 제한, end에 위치 저장) */
    drag(payload: PetDragPayload): void;
    /** pet:mouseRegion — 펫·말풍선 위면 interactive, 아니면 클릭 통과 */
    mouseRegion(payload: PetMouseRegionPayload): void;
    /** pet:alert — 말풍선 알림 */
    onAlert(cb: (payload: AlertPayload) => void): Unsubscribe;
    /** pet:layout — 말풍선 방향 (DEC-050). 이미 받은 값이 있으면 구독할 때 한 번 바로 알린다 */
    onLayout(cb: (payload: PetLayoutPayload) => void): Unsubscribe;
    /** 첫 렌더에 쓸 방향 (lesson 004). Electron은 메인이 펫 창을 만들 때 넘긴 복원 방향, 하네스는 ?placement */
    readonly initialPlacement: PetPlacement;
    /** pet:layoutApplied — 받은 pet:layout의 배치를 그렸다 (lesson 004) */
    layoutApplied(payload: PetLayoutAppliedPayload): void;
    /** pet:effect — 펫 배경 효과 (task-09). 이미 받은 값이 있으면 구독할 때 한 번 바로 알린다 */
    onEffect(cb: (effect: PetEffect) => void): Unsubscribe;
    /** pet:geometry — 배율·펫 영역 (task-11). 이미 받은 값이 있으면 구독할 때 한 번 바로 알린다 */
    onGeometry(cb: (geometry: PetGeometryPayload) => void): Unsubscribe;
    /** pet:walk — 돌아다니기 걷는 중·방향 (DEC-070). 이미 받은 값이 있으면 구독할 때 한 번 바로 알린다 */
    onWalk(cb: (walk: PetWalkPayload) => void): Unsubscribe;
    /** pet:busy — 말풍선 표시 중 여부 (0 ↔ 1+ 바뀔 때, task-11) */
    busy(payload: PetBusyPayload): void;
    /** pet:previewScale — 대시보드 크기 슬라이더 미리보기 (저장 안 함, task-11) */
    previewScale(scale: number): void;
  };
  readonly settings: {
    /** settings:get */
    get(): Promise<Settings>;
    /** settings:set — 바뀐 전체 설정을 돌려준다 */
    set(patch: Partial<Settings>): Promise<Settings>;
    /** settings:changed */
    onChanged(cb: (settings: Settings) => void): Unsubscribe;
  };
  readonly session: {
    /** session:start — 시작했으면 true */
    start(): Promise<boolean>;
    /** session:stop */
    stop(): Promise<void>;
    /** session:get — 지금 상태 (창을 연 직후 한 번) */
    get(): Promise<SessionStatePayload>;
    /** session:state */
    onState(cb: (state: SessionStatePayload) => void): Unsubscribe;
  };
  readonly detector: {
    /** detector:status — 로딩·성능·루프 상태를 메인에 알린다 */
    status(payload: DetectorStatusPayload): void;
    /** detector:event — 발생 시작·종료 */
    event(event: HabitEvent): void;
    /** detector:alert — 알림 */
    alert(payload: AlertPayload): void;
    /** detector:control — 감지 시작·정지 명령 (감지 창) */
    onControl(cb: (payload: DetectorControlPayload) => void): Unsubscribe;
    /** detector:faceNotice — 얼굴 미인식 이유(없으면 null)가 바뀔 때 (감지 창 → 메인 → 대시보드) */
    faceNotice(reason: FaceNoticeReason | null): void;
  };
  readonly faceNotice: {
    /** detector:faceNotice — 대시보드: 얼굴 미인식 안내 (창을 연 직후 메인이 마지막 값을 한 번 보낸다) */
    onChanged(cb: (reason: FaceNoticeReason | null) => void): Unsubscribe;
  };
  readonly report: {
    /** report:get — 기간(오늘 / 최근 7일)의 세션 (진행 중 세션 포함) */
    get(range: ReportGetPayload['range']): Promise<Session[]>;
  };
  readonly records: {
    /** records:clear — 세션 기록 전체 삭제 */
    clear(): Promise<void>;
  };
  readonly recorder: {
    /** recorder:get — 녹화 도구 카메라 사용 상태 (DEC-055, 창을 연 직후 한 번) */
    get(): Promise<RecorderCameraPayload>;
    /** recorder:camera — 바뀔 때 */
    onChanged(cb: (state: RecorderCameraPayload) => void): Unsubscribe;
  };
  /** 개발 실행에서만 있다 (preload가 개발 실행일 때만 노출). 실제 동작은 메인이 devMode로 막는다 */
  readonly dev?: DevApi;
}

declare global {
  interface Window {
    api?: Api;
  }
}

export interface MemoryApiOptions {
  /** 개발 실행 흉내 (?dev=1 또는 ?devBuild=1) */
  devBuild?: boolean;
  /** 개발 모드 시작값 (?dev=1이면 켬). devBuild가 아니면 무시 */
  devMode?: boolean;
  /** 메인의 pet:layout 흉내 (?placement=below) */
  placement?: PetPlacement;
  /** 하네스에서 펫 클릭에 반응할 때 */
  onPetClick?: () => void;
  /** 하네스에서 감지 상태를 받을 때 */
  onDetectorStatus?: (payload: DetectorStatusPayload) => void;
}

/** 메모리 구현의 기록 (하네스가 data-*로 보여 준다) */
export interface MemoryRecords {
  /** 저장된 세션 (같은 id는 마지막 저장본) */
  sessions(): Session[];
  /** pet:alert로 보낸 알림 */
  alerts(): AlertPayload[];
  /** dev:falsePositive로 저장한 스냅샷 픽스처 (개발 모드) */
  falsePositives(): Fixture[];
  /** 저장이 일어날 때마다 */
  onChange(cb: () => void): Unsubscribe;
  /** pet:layoutApplied로 받은 최신 seq (lesson 004, 오래된 seq는 무시). 0이면 아직 없음 */
  layoutAppliedSeq(): number;
}

export interface MemoryApi extends Api {
  readonly kind: 'memory';
  readonly records: Api['records'] & MemoryRecords;
}

function listeners<T>() {
  const set = new Set<(v: T) => void>();
  return {
    add(cb: (v: T) => void): Unsubscribe {
      set.add(cb);
      return () => set.delete(cb);
    },
    emit(v: T) {
      for (const cb of [...set]) cb(v);
    },
  };
}

function newId(): string {
  return globalThis.crypto.randomUUID();
}

/** 브라우저 하네스용 메모리 구현 (메인 프로세스와 같은 세션 흐름, 저장은 메모리) */
export function createMemoryApi(options: MemoryApiOptions = {}): MemoryApi {
  const saved = new Map<string, Fixture>();
  const falsePositives: Fixture[] = [];
  let snapshotHandler: (() => Frame[]) | null = null;

  const settingsChanged = listeners<Settings>();
  const stateChanged = listeners<SessionStatePayload>();
  const control = listeners<DetectorControlPayload>();
  const petAlert = listeners<AlertPayload>();
  const faceNotice = listeners<FaceNoticeReason | null>();
  const devModeChanged = listeners<boolean>();
  const recorderChanged = listeners<RecorderCameraPayload>();
  const previewScale = listeners<number>();
  const devBuild = options.devBuild ?? false;
  // 메인의 devMode 상태와 같은 동작 (electron/main/devMode.ts): 개발 실행이 아니면 켤 수 없고, 바뀔 때만 알린다
  let devModeOn = devBuild && options.devMode === true;
  const setDevMode = (next: boolean): boolean => {
    const value = devBuild && next === true;
    if (value !== devModeOn) {
      devModeOn = value;
      async(() => devModeChanged.emit(value));
    }
    return devModeOn;
  };
  const placement: PetPlacement = options.placement ?? 'above';
  let layoutSeq = 0;
  // 하네스가 받은 최신 seq의 답 (메인의 '다시 보임'에 해당). 0이면 아직 없음
  let layoutAppliedSeq = 0;
  const changed = listeners<void>();
  const sessions = new Map<string, Session>();
  const alerts: AlertPayload[] = [];

  // 감지 창 리스너는 비동기로 부른다 (IPC처럼 invoke 응답 뒤에 도착)
  const async = (fn: () => void) => queueMicrotask(fn);

  const dev: DevApi = {
    openRecorder() {},
    saveFixture(fixture) {
      if (!devModeOn) return Promise.resolve({ ok: false, error: 'notDev' });
      if (saved.has(fixture.name)) return Promise.resolve({ ok: false, error: 'exists', detail: fixture.name });
      saved.set(fixture.name, fixture);
      return Promise.resolve({ ok: true, path: `memory:${fixture.name}`, frames: fixture.frames.length });
    },
    falsePositive({ eventId, habit }) {
      // 개발 모드가 꺼져 있으면 오탐 표시·저장 없이 거부 (SPEC 6장)
      if (!devModeOn) return Promise.resolve({ ok: false, error: 'notDev' });
      // 메인과 같은 순서: 오탐 표시 → 감지 쪽 링 버퍼 스냅샷 → 픽스처 검증·저장(메모리)
      controller.markFalsePositive(eventId);
      changed.emit();
      const fixture = buildFalsePositiveFixture({ habit, eventId, frames: snapshotHandler?.() ?? [], now: Date.now() });
      const check = validateFixture(fixture);
      if (!check.ok) return Promise.resolve({ ok: false, error: 'invalid', detail: check.errors.join('\n') });
      falsePositives.push(fixture);
      changed.emit();
      return Promise.resolve({ ok: true, path: `memory:${fixture.name}`, frames: fixture.frames.length });
    },
    onSnapshotRequest(handler) {
      snapshotHandler = handler;
      return () => {
        if (snapshotHandler === handler) snapshotHandler = null;
      };
    },
    recorderCamera(inUse) {
      // 메인과 같은 규칙: 개발 모드가 꺼져 있으면 무시하고 지금 값
      if (!devModeOn) return Promise.resolve(recorder.get());
      return Promise.resolve(inUse ? recorder.cameraStart() : recorder.cameraEnd());
    },
  };

  const controller = createSessionController({
    now: () => Date.now(),
    newId,
    settings: defaultSettings(),
    saveSettings: () => {},
    saveSession: (s) => {
      sessions.set(s.id, s);
      changed.emit();
    },
    emitState: (s) => async(() => stateChanged.emit(s)),
    emitSettings: (s) => async(() => settingsChanged.emit(s)),
    control: (c) => async(() => control.emit(c)),
    petAlert: (a) => {
      alerts.push(a);
      changed.emit();
      async(() => petAlert.emit(a));
    },
  });

  // DEC-055: 녹화 도구 카메라 사용 중에는 감지 시작을 막는다 (메인 electron/main/ipc.ts와 같은 흐름)
  const recorder = createRecorderGate({
    isSessionActive: () => controller.current() !== null,
    stopSession: () => controller.stop(),
    emit: (s) => async(() => recorderChanged.emit(s)),
  });

  const currentPetEffect = (): PetEffect =>
    resolvePetEffect(controller.getSettings().petEffect, typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches);

  return {
    kind: 'memory',
    devBuild,
    devMode: {
      get: () => Promise.resolve(devModeOn),
      onChanged: (cb) => devModeChanged.add(cb),
      ...(devBuild ? { set: (on: boolean) => Promise.resolve(setDevMode(on)) } : {}),
    },
    pet: {
      click() {
        options.onPetClick?.();
      },
      drag() {},
      mouseRegion() {},
      onAlert: (cb) => petAlert.add(cb),
      // 하네스에는 창 이동이 없으므로 방향은 시작값 하나 (메인이 펫 창 로드 때 한 번 보내는 것과 같다).
      // 메인과 같은 seq handshake(lesson 004): 구독마다 새 seq로 보내고, 최신 seq의 답만 받는다. 숨김은 하네스에서 의미가 없다
      onLayout: (cb) => {
        let alive = true;
        layoutSeq += 1;
        const seq = layoutSeq;
        async(() => alive && cb({ placement, seq }));
        return () => {
          alive = false;
        };
      },
      initialPlacement: placement,
      layoutApplied({ seq }) {
        if (seq === layoutSeq) layoutAppliedSeq = seq;
      },
      // 메인의 pet:effect 흉내 (task-09): 구독할 때 지금 값, 설정이 바뀌면 다시. OS 다크는 prefers-color-scheme로 대신한다
      onEffect: (cb) => {
        const send = () => cb(currentPetEffect());
        async(send);
        const off = settingsChanged.add(send);
        const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
        mq?.addEventListener('change', send);
        return () => {
          off();
          mq?.removeEventListener('change', send);
        };
      },
      // 메인의 pet:geometry 흉내 (task-11): 구독할 때 지금 배율, 설정이 바뀌거나 미리보기가 오면 다시. 창 이동은 없다
      onGeometry: (cb) => {
        const send = (scale: number) => cb({ scale, petAreaDip: petGeometry(scale).petAreaDip });
        async(() => send(normalizePetScale(controller.getSettings().petScale)));
        const offSettings = settingsChanged.add((s) => send(normalizePetScale(s.petScale)));
        const offPreview = previewScale.add((scale) => send(scale));
        return () => {
          offSettings();
          offPreview();
        };
      },
      // 하네스에는 창 이동(돌아다니기 타이머)이 없다: 걷기 신호를 보내지 않는다(돌아다니기면 stand)
      onWalk: () => () => {},
      busy() {},
      previewScale(scale) {
        async(() => previewScale.emit(normalizePetScale(scale)));
      },
    },
    settings: {
      get: () => Promise.resolve(controller.getSettings()),
      set: (patch) => Promise.resolve(controller.setSettings(patch)),
      onChanged: (cb) => settingsChanged.add(cb),
    },
    session: {
      start: () => Promise.resolve(recorder.canStartSession() && controller.start()),
      stop: () => {
        controller.stop();
        return Promise.resolve();
      },
      get: () => Promise.resolve(controller.getState()),
      onState: (cb) => stateChanged.add(cb),
    },
    detector: {
      status(payload) {
        options.onDetectorStatus?.(payload);
        controller.onDetectorStatus(payload);
      },
      event: (e) => controller.onDetectorEvent(e),
      alert: (a) => controller.onDetectorAlert(a),
      onControl: (cb) => control.add(cb),
      faceNotice: (reason) => async(() => faceNotice.emit(reason)),
    },
    faceNotice: {
      onChanged: (cb) => faceNotice.add(cb),
    },
    report: {
      get(range) {
        const { from } = rangeBounds(range, Date.now());
        const all = withCurrentSession([...sessions.values()], controller.current());
        return Promise.resolve(all.filter((x) => x.startedAt >= from));
      },
    },
    records: {
      clear() {
        sessions.clear();
        controller.clearEvents();
        changed.emit();
        return Promise.resolve();
      },
      sessions: () => [...sessions.values()],
      alerts: () => [...alerts],
      falsePositives: () => [...falsePositives],
      onChange: (cb) => changed.add(cb),
      layoutAppliedSeq: () => layoutAppliedSeq,
    },
    recorder: {
      get: () => Promise.resolve(recorder.get()),
      onChanged: (cb) => recorderChanged.add(cb),
    },
    ...(devBuild ? { dev } : {}),
  };
}

let memoryApi: MemoryApi | null = null;

/** Electron이면 window.api, 아니면 메모리 구현(처음 호출 때 만든 것을 재사용) */
export function getApi(options?: MemoryApiOptions): Api {
  if (typeof window !== 'undefined' && window.api) return window.api;
  memoryApi ??= createMemoryApi(options);
  return memoryApi;
}

/** 메모리 구현이면 기록 조회 기능이 있는 MemoryApi */
export function asMemoryApi(api: Api): MemoryApi | null {
  return api.kind === 'memory' ? (api as MemoryApi) : null;
}
