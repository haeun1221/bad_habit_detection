// 랜드마크 공급자 인터페이스 (SPEC 4.1). MediaPipe와 Mock이 같은 모양으로 Frame을 만든다.
import type { Frame, ProviderStatus } from '../shared/types';

export interface DetectOptions {
  /** true면 Hand 추론을 건너뛰고 직전 손 결과를 다시 쓴다 (fps < minFps일 때 격프레임) */
  reuseHands?: boolean;
}

export interface LandmarkProvider {
  /** 'loading' → 'ready' | 'gpu-failed-cpu' | 'error'. 실패하면 'error'를 보낸 뒤 reject */
  load(onStatus: (s: ProviderStatus) => void): Promise<void>;
  /** Mock은 video를 무시한다 */
  detect(video: HTMLVideoElement | null, t: number, options?: DetectOptions): Frame;
  close(): void;
  /**
   * 있으면 감지 루프가 이 간격(ms)으로 detect를 부른다(Mock: 픽스처 fps).
   * 없으면 영상 프레임(requestVideoFrameCallback, 없으면 requestAnimationFrame)에 맞춘다.
   */
  readonly frameIntervalMs?: number;
  /** 카메라가 필요한지 (Mock은 false) */
  readonly needsCamera: boolean;
}

/** 얼굴·손이 없는 빈 프레임 */
export function emptyFrame(t: number): Frame {
  return { t, face: null, hands: [] };
}
