// 외부 네트워크 차단 (PRD 제약 "서버 없음, 기기 안에서만 분석", DEC-035).
// http/https/ws/wss 요청은 개발 서버(ELECTRON_RENDERER_URL의 origin, localhost/127.0.0.1)만 허용하고 나머지는 cancel한다.
// file:, devtools:, data:, blob: 등 네트워크가 아닌 스킴은 그대로 둔다.
// 예: @mediapipe/tasks-vision의 사용 지표 전송(https://odml.pa.googleapis.com/v1/log)을 막는다.
// electron은 타입만 import한다(isAllowedUrl은 unit 테스트 대상).
import type { Session } from 'electron';

const NETWORK_PROTOCOLS = new Set(['http:', 'https:', 'ws:', 'wss:']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const DEFAULT_PORT: Record<string, string> = { 'http:': '80', 'https:': '443', 'ws:': '80', 'wss:': '443' };

function portOf(u: URL): string {
  return u.port || DEFAULT_PORT[u.protocol] || '';
}

/**
 * 요청 URL을 허용할지. devOrigin은 개발 서버 주소(ELECTRON_RENDERER_URL), 빌드본이면 null.
 * 개발 서버는 같은 로컬 호스트·포트만 허용하고 http↔ws(HMR)는 같은 서버로 본다.
 */
export function isAllowedUrl(url: string, devOrigin: string | null): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (!NETWORK_PROTOCOLS.has(u.protocol)) return true;
  if (!devOrigin) return false;
  let dev: URL;
  try {
    dev = new URL(devOrigin);
  } catch {
    return false;
  }
  if (!LOCAL_HOSTS.has(u.hostname) || !LOCAL_HOSTS.has(dev.hostname)) return false;
  return portOf(u) === portOf(dev);
}

const guarded = new WeakSet<Session>();

/** 세션에 차단기를 건다. 같은 세션에 두 번 걸지 않는다. */
export function installNetGuard(session: Session, devOrigin: string | null, devBuild: boolean): void {
  if (guarded.has(session)) return;
  guarded.add(session);
  session.webRequest.onBeforeRequest((details, callback) => {
    const allowed = isAllowedUrl(details.url, devOrigin);
    if (!allowed && devBuild) console.log(`[netGuard] blocked ${details.method} ${details.url}`);
    callback({ cancel: !allowed });
  });
}
