// 웹캠 (SPEC 4.1, task-02): getUserMedia(640x480 목표), 정지 시 트랙 종료,
// 1초마다 64x36 평균 휘도, 카메라 오류는 이름 문자열로 Frame.meta.cameraError에 넣는다.
// 영상은 저장하지 않는다. 밝기 계산용 캔버스는 메모리 안에서만 쓴다.
import { thresholds } from '../config/thresholds';

/** 트랙이 끊겼을 때(카메라 분리 등) cameraError 값 */
export const CAMERA_ENDED = 'ended';

export interface Webcam {
  readonly video: HTMLVideoElement;
  /** 카메라 오류(없으면 undefined) */
  readonly error: string | undefined;
  stop(): void;
}

export type OpenWebcamResult = { ok: true; webcam: Webcam } | { ok: false; error: string };

function errorName(error: unknown): string {
  if (error instanceof DOMException || error instanceof Error) return error.name;
  return String(error);
}

/** video 요소에 웹캠을 연결한다. 실패하면 오류 이름을 돌려준다(throw하지 않음). */
export async function openWebcam(video: HTMLVideoElement, mediaDevices: MediaDevices | undefined = navigator.mediaDevices): Promise<OpenWebcamResult> {
  if (!mediaDevices?.getUserMedia) return { ok: false, error: 'NotSupportedError' };
  let stream: MediaStream;
  try {
    stream = await mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: thresholds.camera.width }, height: { ideal: thresholds.camera.height } },
    });
  } catch (error) {
    return { ok: false, error: errorName(error) };
  }

  let error: string | undefined;
  const tracks = stream.getVideoTracks();
  for (const track of tracks) track.addEventListener('ended', () => (error ??= CAMERA_ENDED));

  const stop = () => {
    for (const track of stream.getTracks()) track.stop();
    if (video.srcObject === stream) video.srcObject = null;
  };

  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch (playError) {
    stop();
    return { ok: false, error: errorName(playError) };
  }

  return {
    ok: true,
    webcam: {
      video,
      get error() {
        return error;
      },
      stop,
    },
  };
}

/** RGBA 바이트의 평균 휘도(Rec.601), 0~1 */
export function meanLuminance(rgba: ArrayLike<number>): number {
  const R = 0.299;
  const G = 0.587;
  const B = 0.114;
  const MAX = 255;
  const STRIDE = 4;
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 2 < rgba.length; i += STRIDE) {
    sum += R * rgba[i]! + G * rgba[i + 1]! + B * rgba[i + 2]!;
    count += 1;
  }
  return count === 0 ? 0 : sum / count / MAX;
}

export interface BrightnessSampler {
  /** 주기(brightnessIntervalMs)가 지났으면 새로 재서 돌려주고, 아니면 undefined */
  sample(video: HTMLVideoElement, now: number): number | undefined;
}

export function createBrightnessSampler(): BrightnessSampler {
  const { width, height } = thresholds.camera.brightnessSample;
  let ctx: CanvasRenderingContext2D | null = null;
  let last = -Infinity;
  return {
    sample(video, now) {
      if (now - last < thresholds.camera.brightnessIntervalMs) return undefined;
      if (video.readyState < video.HAVE_CURRENT_DATA) return undefined;
      if (!ctx) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return undefined;
      }
      last = now;
      ctx.drawImage(video, 0, 0, width, height);
      return meanLuminance(ctx.getImageData(0, 0, width, height).data);
    },
  };
}
