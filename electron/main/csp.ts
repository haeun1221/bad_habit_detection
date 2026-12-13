// 렌더러 Content-Security-Policy (DEC-034, task-06). 빌드본(electron-vite build → out/renderer)에만 넣는다.
// dev 모드(Vite 개발 서버의 React refresh 인라인 스크립트, HMR websocket)와 브라우저 하네스에는 넣지 않는다.
// 적용: electron.vite.config.ts의 renderer 플러그인이 build 때만 각 index.html <head> 맨 앞에 <meta http-equiv>로 주입한다.
// 앱 자체 파일만 허용('self' = file://의 out/renderer). 외부 출처는 하나도 허용하지 않는다(DEC-035 네트워크 차단과 같은 원칙).
// 예외:
//  - script-src 'wasm-unsafe-eval': MediaPipe tasks-vision wasm 컴파일
//  - style-src 'unsafe-inline': React style 속성, Recharts 차트 인라인 스타일
export const RENDERER_CSP_DIRECTIVES: Readonly<Record<string, readonly string[]>> = {
  'default-src': ["'self'"],
  'script-src': ["'self'", "'wasm-unsafe-eval'"],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'"],
  'font-src': ["'self'"],
  'connect-src': ["'self'"],
  'worker-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
};

export const RENDERER_CSP = Object.entries(RENDERER_CSP_DIRECTIVES)
  .map(([name, values]) => `${name} ${values.join(' ')}`)
  .join('; ');
