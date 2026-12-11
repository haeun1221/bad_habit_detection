// 외부 네트워크 차단 허용 목록 (DEC-035, electron/main/netGuard.ts)
import { describe, expect, it } from 'vitest';
import { isAllowedUrl } from '../../electron/main/netGuard';

const DEV = 'http://localhost:5173';

describe('isAllowedUrl', () => {
  it('외부 http/https/ws/wss는 막는다 (MediaPipe 지표 전송, 모델 저장소 포함)', () => {
    for (const url of [
      'https://odml.pa.googleapis.com/v1/log',
      'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task',
      'http://example.com/',
      'wss://example.com/socket',
      'ws://evil.test:5173/',
    ]) {
      expect(isAllowedUrl(url, DEV)).toBe(false);
      expect(isAllowedUrl(url, null)).toBe(false);
    }
  });

  it('개발 서버(같은 로컬 호스트·포트)는 허용, HMR websocket 포함', () => {
    expect(isAllowedUrl('http://localhost:5173/windows/pet/index.html', DEV)).toBe(true);
    expect(isAllowedUrl('http://localhost:5173/models/face_landmarker.task', DEV)).toBe(true);
    expect(isAllowedUrl('ws://localhost:5173/', DEV)).toBe(true);
    expect(isAllowedUrl('http://127.0.0.1:5173/x', 'http://127.0.0.1:5173')).toBe(true);
    expect(isAllowedUrl('http://127.0.0.1:5173/x', DEV)).toBe(true);
  });

  it('로컬이어도 다른 포트이거나 빌드본(devOrigin 없음)이면 막는다', () => {
    expect(isAllowedUrl('http://localhost:8080/', DEV)).toBe(false);
    expect(isAllowedUrl('http://localhost:5173/', null)).toBe(false);
    expect(isAllowedUrl('http://localhost:5173/', 'not a url')).toBe(false);
    // 개발 서버 주소가 로컬이 아니면 허용하지 않는다
    expect(isAllowedUrl('http://example.com:5173/', 'http://example.com:5173')).toBe(false);
  });

  it('네트워크가 아닌 스킴(file, devtools, data, blob)은 허용, 잘못된 URL은 막는다', () => {
    expect(isAllowedUrl('file:///C:/app/out/renderer/models/hand_landmarker.task', null)).toBe(true);
    expect(isAllowedUrl('devtools://devtools/bundled/inspector.html', null)).toBe(true);
    expect(isAllowedUrl('data:text/plain,hi', null)).toBe(true);
    expect(isAllowedUrl('blob:file:///1234', null)).toBe(true);
    expect(isAllowedUrl('::nonsense', DEV)).toBe(false);
  });
});
