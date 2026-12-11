// 렌더러가 쓰는 API. Electron이면 preload가 노출한 window.api,
// 아니면(브라우저 하네스) 메모리 구현을 쓴다. (SPEC 2장, 11장)
// task-01: pet.click만. 나머지 채널은 해당 task에서 추가한다.

export interface Api {
  /** 'electron' | 'memory' — 어떤 구현인지 */
  readonly kind: 'electron' | 'memory';
  /** 개발 모드 여부 (SPEC 1.1) */
  readonly isDev: boolean;
  readonly pet: {
    /** pet:click — 대시보드 열기/포커스 */
    click(): void;
  };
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
}

/** 브라우저 하네스용 메모리 구현 뼈대 */
export function createMemoryApi(options: MemoryApiOptions = {}): Api {
  return {
    kind: 'memory',
    isDev: options.isDev ?? false,
    pet: {
      click() {
        options.onPetClick?.();
      },
    },
  };
}

let memoryApi: Api | null = null;

/** Electron이면 window.api, 아니면 메모리 구현(처음 호출 때 만든 것을 재사용) */
export function getApi(options?: MemoryApiOptions): Api {
  if (typeof window !== 'undefined' && window.api) return window.api;
  memoryApi ??= createMemoryApi(options);
  return memoryApi;
}
