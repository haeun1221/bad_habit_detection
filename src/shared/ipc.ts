// IPC 채널 이름과 payload 타입 (SPEC 6장)
// 핸들러는 task마다 추가한다. 구현: pet:click(task-01), detector:status, dev:openRecorder, dev:saveFixture(task-02),
// settings:*, session:*, detector:control|event|alert, pet:alert(보내기만), records:clear(task-05).
// task-06: pet:alert(펫 구독), pet:drag, pet:mouseRegion, detector:faceNotice, report:get, dev:falsePositive, dev:snapshot.
// task-06 검수 반영: pet:layout(DEC-050), devMode:get|set|changed(DEC-051).
// lesson 004: pet:layout에 seq, pet:layoutApplied(펫 → 메인), 시작 방향 명령줄 인자(PLACEMENT_ARG).
// lesson 007(DEC-055): recorder:get|camera(녹화 도구 카메라 사용 상태, 메인 → 창), dev:recorderCamera(녹화 도구 → 메인).
import type {
  FaceNoticeReason,
  Habit,
  HabitEvent,
  ProviderStatus,
  Session,
  SessionStateName,
  Settings,
  Fixture,
  Frame,
  PetPlacement,
  PetEffect,
} from './types';

/** 메인이 개발 실행(devBuild)을 preload에 알리는 명령줄 인자 (SPEC 1.1, webPreferences.additionalArguments) */
export const DEV_ARG = '--bhd-dev';

/**
 * 메인이 펫 창을 만들 때 복원한 말풍선 방향을 preload에 알리는 명령줄 인자 접두사 (lesson 004, additionalArguments).
 * 펫 창의 첫 렌더가 처음부터 저장된 방향이 되게 한다. 예: `--bhd-placement=below`
 */
export const PLACEMENT_ARG = '--bhd-placement=';

export const IPC = {
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  settingsChanged: 'settings:changed',
  sessionStart: 'session:start',
  sessionStop: 'session:stop',
  sessionState: 'session:state',
  /** 현재 세션 상태 읽기 (task-05: 나중에 열린 창이 처음 상태를 받는다) */
  sessionGet: 'session:get',
  detectorControl: 'detector:control',
  detectorStatus: 'detector:status',
  detectorEvent: 'detector:event',
  detectorAlert: 'detector:alert',
  detectorFaceNotice: 'detector:faceNotice',
  petAlert: 'pet:alert',
  petDrag: 'pet:drag',
  petClick: 'pet:click',
  petMouseRegion: 'pet:mouseRegion',
  petLayout: 'pet:layout',
  petLayoutApplied: 'pet:layoutApplied',
  /** 메인 → 펫: 펫 배경 효과 (task-09, SPEC 8.2.1) */
  petEffect: 'pet:effect',
  /** 대시보드 → 메인: 크기 슬라이더 미리보기 (저장 안 함, task-11, SPEC 8.2.2) */
  petPreviewScale: 'pet:previewScale',
  /** 메인 → 펫: 펫 배율·펫 영역 크기 (task-11) */
  petGeometry: 'pet:geometry',
  /** 펫 → 메인: 말풍선 표시 중인지 (0 ↔ 1+ 바뀔 때만, 돌아다니기 멈춤용, task-11) */
  petBusy: 'pet:busy',
  /** 메인 → 펫: 돌아다니기 걷는 중·방향 (바뀔 때만, 걷기 모션, DEC-070) */
  petWalk: 'pet:walk',
  devModeGet: 'devMode:get',
  devModeSet: 'devMode:set',
  devModeChanged: 'devMode:changed',
  devFalsePositive: 'dev:falsePositive',
  devSnapshot: 'dev:snapshot',
  devOpenRecorder: 'dev:openRecorder',
  devSaveFixture: 'dev:saveFixture',
  reportGet: 'report:get',
  recordsClear: 'records:clear',
  /** 녹화 도구 카메라 사용 상태 읽기 (DEC-055, 모든 창) */
  recorderGet: 'recorder:get',
  /** 메인 → 모든 창: 녹화 도구 카메라 사용 상태가 바뀜 (DEC-055) */
  recorderCamera: 'recorder:camera',
  /** 녹화 도구 → 메인: 카메라·모델 시작/끔 (DEC-055, 개발 모드 전용) */
  devRecorderCamera: 'dev:recorderCamera',
} as const;

export type IpcChannel = (typeof IPC)[keyof typeof IPC];

// ---- payload 타입 ----

export interface SessionStatePayload {
  state: SessionStateName;
  providerStatus: ProviderStatus | null;
  fps: number;
}

export interface DetectorControlPayload {
  cmd: 'start' | 'stop';
  habits: Habit[];
}

export interface DetectorStatusPayload {
  providerStatus: ProviderStatus;
  fps: number;
  /** 감지 창의 루프 상태 (task-05: 메인이 session:state의 loading/running/error로 쓴다) */
  sessionState?: SessionStateName;
}

export interface AlertPayload {
  eventId: string;
  habit: Habit;
  confidence: number;
}

export interface PetDragPayload {
  phase: 'start' | 'move' | 'end';
  screenX: number;
  screenY: number;
}

export interface PetMouseRegionPayload {
  interactive: boolean;
}

/** pet:layout — 말풍선 방향 (DEC-050). seq는 메인이 보낼 때마다 1씩 늘린다 (lesson 004) */
export interface PetLayoutPayload {
  placement: PetPlacement;
  seq: number;
}

/** pet:layoutApplied — 펫 창이 그 seq의 배치를 그린 뒤 답한다. placement는 그때 펫 루트의 data-placement (lesson 004) */
export interface PetLayoutAppliedPayload {
  seq: number;
  placement: PetPlacement;
}

/** pet:previewScale — 슬라이더 값(배율, 0.8~1.6). 메인이 normalizePetScale로 다시 맞춘다 */
export interface PetPreviewScalePayload {
  scale: number;
}

/** pet:geometry — 펫 창이 그릴 배율과 펫 영역 한 변 (DIP) */
export interface PetGeometryPayload {
  scale: number;
  petAreaDip: number;
}

/** pet:walk — 돌아다니기에서 걷는 중인지와 방향(-1 왼쪽, 1 오른쪽). 멈춤·가만히면 walking=false */
export interface PetWalkPayload {
  walking: boolean;
  dir: -1 | 1;
}

/** pet:busy — 말풍선이 하나 이상 떠 있으면 true */
export interface PetBusyPayload {
  balloon: boolean;
}

export interface FalsePositivePayload {
  eventId: string;
  habit: Habit;
}

/** dev:saveFixture 결과 (녹화 도구, 개발 모드 전용) */
export type SaveFixtureResult =
  | { ok: true; path: string; frames: number }
  | { ok: false; error: 'invalid' | 'invalidName' | 'exists' | 'io' | 'notDev'; detail?: string };

/** 녹화 도구 카메라 사용 상태 (DEC-055). 메인이 보관한다 */
export interface RecorderCameraPayload {
  /** 녹화 도구가 카메라·모델을 쓰는 중 (감지 시작이 막힘) */
  inUse: boolean;
  /** 녹화 도구가 카메라를 시작하면서 진행 중이던 감지 세션을 멈췄음 (카메라가 꺼지면 지움) */
  stoppedSession: boolean;
}

/** dev:recorderCamera 요청 */
export interface RecorderCameraRequest {
  inUse: boolean;
}

export interface ReportGetPayload {
  range: 'today' | '7d';
}

// ---- 방향별 채널 맵 ----

/** 렌더러 → 메인, ipcRenderer.invoke / ipcMain.handle */
export interface InvokeChannels {
  'settings:get': { req: void; res: Settings };
  'settings:set': { req: Partial<Settings>; res: Settings };
  /** 시작했으면 true (이미 진행 중이거나 선택 0개면 false) */
  'session:start': { req: void; res: boolean };
  'session:stop': { req: void; res: void };
  'session:get': { req: void; res: SessionStatePayload };
  /** 개발 모드(devMode) 지금 값. 설치본은 늘 false (DEC-051) */
  'devMode:get': { req: void; res: boolean };
  /** 대시보드 스위치. 결과는 바뀐 뒤 값 (개발 실행이 아니거나 대시보드가 아니면 바꾸지 않음) */
  'devMode:set': { req: boolean; res: boolean };
  /** 개발 모드 "아니에요": 이벤트 오탐 표시 + 링 버퍼 스냅샷 저장. 결과는 스냅샷 저장 결과 (task-06) */
  'dev:falsePositive': { req: FalsePositivePayload; res: SaveFixtureResult };
  /** 녹화 도구 → 메인: tests/fixtures/recorded/에 저장 (개발 모드 전용, task-02) */
  'dev:saveFixture': { req: Fixture; res: SaveFixtureResult };
  'report:get': { req: ReportGetPayload; res: Session[] };
  'records:clear': { req: void; res: void };
  /** 녹화 도구 카메라 사용 상태 (DEC-055) */
  'recorder:get': { req: void; res: RecorderCameraPayload };
  /** 녹화 도구 → 메인: 카메라·모델 시작(inUse true, 진행 중 감지를 멈춤)/끔. 결과는 바뀐 뒤 상태 (개발 모드 전용, DEC-055) */
  'dev:recorderCamera': { req: RecorderCameraRequest; res: RecorderCameraPayload };
}

/** 렌더러 → 메인, ipcRenderer.send / ipcMain.on */
export interface SendChannels {
  'detector:status': DetectorStatusPayload;
  'detector:event': HabitEvent;
  'detector:alert': AlertPayload;
  'detector:faceNotice': FaceNoticeReason | null;
  'pet:drag': PetDragPayload;
  'pet:click': void;
  'pet:mouseRegion': PetMouseRegionPayload;
  /** 펫 → 메인: pet:layout의 배치를 그렸다 (커밋 후 requestAnimationFrame 2번). 메인은 최신 seq면 창을 다시 보인다 (lesson 004) */
  'pet:layoutApplied': PetLayoutAppliedPayload;
  /** 대시보드 → 메인: 크기 미리보기 (task-11) */
  'pet:previewScale': PetPreviewScalePayload;
  /** 펫 → 메인: 말풍선 표시 중 (task-11) */
  'pet:busy': PetBusyPayload;
  /** 대시보드 → 메인: 좌표 녹화 도구 창 열기 (개발 모드 전용, task-02) */
  'dev:openRecorder': void;
  /** 감지 창 → 메인: dev:snapshot 요청에 대한 응답 (링 버퍼 3초, 개발 모드 전용, task-06) */
  'dev:snapshot': SnapshotReplyPayload;
}

/** 메인 → 렌더러, webContents.send / ipcRenderer.on */
export interface PushChannels {
  'settings:changed': Settings;
  'session:state': SessionStatePayload;
  'detector:control': DetectorControlPayload;
  'detector:faceNotice': FaceNoticeReason | null;
  'pet:alert': AlertPayload;
  /** 메인 → 펫: 말풍선 방향 (펫 창 로드 때 한 번, 바뀔 때만 다시, DEC-050). 보내기 전에 창을 숨긴다 (lesson 004) */
  'pet:layout': PetLayoutPayload;
  /** 메인 → 펫: 펫 배경 효과 (로드 때, 설정 변경 때, OS 테마 변경 때. task-09) */
  'pet:effect': PetEffect;
  /** 메인 → 펫: 배율·펫 영역 (로드 때, 배율이 바뀔 때. task-11) */
  'pet:geometry': PetGeometryPayload;
  /** 메인 → 펫: 걷는 중·방향 (바뀔 때, 로드 때. DEC-070) */
  'pet:walk': PetWalkPayload;
  /** 메인 → 모든 창: 개발 모드 변경 (DEC-051) */
  'devMode:changed': boolean;
  /** 메인 → 모든 창: 녹화 도구 카메라 사용 상태 (DEC-055) */
  'recorder:camera': RecorderCameraPayload;
  /** 메인 → 감지 창: 링 버퍼 스냅샷 요청 (개발 모드 전용, task-06) */
  'dev:snapshot': SnapshotRequestPayload;
}

/**
 * 메인 ↔ 감지 창 요청/응답 (링 버퍼 3초, SPEC 6장 dev:snapshot). Electron에는 메인 → 렌더러 invoke가 없어서
 * 같은 채널 이름으로 요청(메인 → 감지 창, requestId)과 응답(감지 창 → 메인, 같은 requestId + 프레임)을 주고받는다.
 */
export interface SnapshotRequestPayload {
  requestId: number;
}

export interface SnapshotReplyPayload {
  requestId: number;
  frames: Frame[];
}
