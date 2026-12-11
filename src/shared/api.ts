// 렌더러가 쓰는 API. Electron이면 preload가 노출한 window.api,
// 아니면(브라우저 하네스) 메모리 구현을 쓴다. (SPEC 2장, 11장)
// task-01: pet.click. task-02: detector.status, 개발 모드 전용 dev(녹화 도구). 나머지 채널은 해당 task에서 추가한다.
import type { DetectorStatusPayload, SaveFixtureResult } from './ipc';
import type { Fixture } from './types';

export interface DevApi {
  /** dev:openRecorder — 좌표 녹화 도구 창 열기 */
  openRecorder(): void;
  /** dev:saveFixture — tests/fixtures/recorded/<이름>.json 저장 */
  saveFixture(fixture: Fixture): Promise<SaveFixtureResult>;
}

export interface Api {
  /** 'electron' | 'memory' — 어떤 구현인지 */
  readonly kind: 'electron' | 'memory';
  /** 개발 모드 여부 (SPEC 1.1) */
  readonly isDev: boolean;
  readonly pet: {
    /** pet:click — 대시보드 열기/포커스 */
    click(): void;
  };
  readonly detector: {
    /** detector:status — 로딩·성능 상태를 메인에 알린다 */
    status(payload: DetectorStatusPayload): void;
  };
  /** 개발 모드에서만 있다 (preload가 개발 모드일 때만 노출) */
  readonly dev?: DevApi;
}

declare global {
  interface Window {
    api?: Api;
  }
}

export interface MemoryApiOptions {
  isDev?: boolean;
  /** 하네스에서 펫 클릭에 반응할 때 */
  onPetClick?: () => void;
  /** 하네스에서 감지 상태를 받을 때 */
  onDetectorStatus?: (payload: DetectorStatusPayload) => void;
}

/** 브라우저 하네스용 메모리 구현 */
export function createMemoryApi(options: MemoryApiOptions = {}): Api {
  const saved = new Map<string, Fixture>();
  const dev: DevApi = {
    openRecorder() {},
    saveFixture(fixture) {
      if (saved.has(fixture.name)) return Promise.resolve({ ok: false, error: 'exists', detail: fixture.name });
      saved.set(fixture.name, fixture);
      return Promise.resolve({ ok: true, path: `memory:${fixture.name}`, frames: fixture.frames.length });
    },
  };
  return {
    kind: 'memory',
    isDev: options.isDev ?? false,
    pet: {
      click() {
        options.onPetClick?.();
      },
    },
    detector: {
      status(payload) {
        options.onDetectorStatus?.(payload);
      },
    },
    ...(options.isDev ? { dev } : {}),
  };
}

let memoryApi: Api | null = null;

/** Electron이면 window.api, 아니면 메모리 구현(처음 호출 때 만든 것을 재사용) */
export function getApi(options?: MemoryApiOptions): Api {
  if (typeof window !== 'undefined' && window.api) return window.api;
  memoryApi ??= createMemoryApi(options);
  return memoryApi;
}
