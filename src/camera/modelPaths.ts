// 모델·WASM 로컬 경로 (DEC-003: CDN 금지).
// assets/는 Vite publicDir라서 /models/...로 나간다(dev 서버, 하네스, electron-vite build의 out/renderer/models).
// 모든 렌더러 페이지는 깊이 2(windows/<창>/index.html, dev/<도구>/index.html)라서 '../../models/'로 찾는다.
// 빌드본(file://)에서도 같은 상대 경로가 out/renderer/models를 가리킨다.
const MODELS_FROM_PAGE = '../../models/';

export interface ModelPaths {
  wasmBase: string;
  face: string;
  hand: string;
}

export function modelPaths(pageUrl: string): ModelPaths {
  const base = new URL(MODELS_FROM_PAGE, pageUrl);
  return {
    // FilesetResolver는 끝에 '/'를 붙여 파일 이름을 잇는다
    wasmBase: new URL('wasm', base).href,
    face: new URL('face_landmarker.task', base).href,
    hand: new URL('hand_landmarker.task', base).href,
  };
}
