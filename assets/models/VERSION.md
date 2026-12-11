# MediaPipe 모델·WASM 버전 (DEC-003)

런타임에는 네트워크를 쓰지 않는다. 앱과 하네스는 이 폴더를 Vite `publicDir`(`/models/...`)로 내보내고 로컬 경로로 읽는다.

## 패키지

| 항목 | 값 |
|---|---|
| npm 패키지 | `@mediapipe/tasks-vision` **1.3.0** (`npm install -E`, package.json에 정확한 버전) |
| WASM 복사 | `npm run models:wasm` (`scripts/copy-wasm.mjs`) → `wasm/` |

## 파일

| 파일 | 출처 | 받은 날짜 | 크기(byte) | sha256 |
|---|---|---|---|---|
| `face_landmarker.task` | https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task (Last-Modified 2023-05-03, x-goog-generation 1683136941468629) | 2026-12-11 | 3758596 | `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff` |
| `hand_landmarker.task` | https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task (Last-Modified 2023-04-26, x-goog-generation 1682480005356399) | 2026-12-11 | 7819105 | `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1` |
| `wasm/vision_wasm_internal.js` | `node_modules/@mediapipe/tasks-vision/wasm/` (1.3.0) | 2026-12-11 | 336957 | `63ccda62678e13d5070d638e067406717c299a6e72936979d7c6efc4ae9c272d` |
| `wasm/vision_wasm_internal.wasm` | `node_modules/@mediapipe/tasks-vision/wasm/` (1.3.0) | 2026-12-11 | 14936533 | `c17c385bfc0000852dacf350f92c19a0e4bc353c2e17d96a866259bc9f68fe8e` |

- `face_landmarker.task` 안: face_detector.tflite, face_landmarks_detector.tflite, geometry_pipeline_metadata_landmarks.binarypb, face_blendshapes.tflite
- `hand_landmarker.task` 안: hand_detector.tflite, hand_landmarks_detector.tflite
- 패키지의 `vision_wasm_module_internal.*`(ES 모듈 버전)는 쓰지 않아서 복사하지 않는다 (`FilesetResolver.forVisionTasks(base, false)`가 찾는 두 파일만).
