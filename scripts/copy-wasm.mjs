// @mediapipe/tasks-vision의 wasm 파일을 assets/models/wasm/으로 복사한다 (DEC-003, 런타임 CDN 금지).
// 쓰는 파일은 FilesetResolver.forVisionTasks(base, useModule=false)가 찾는 두 개뿐이다.
// 패키지 버전을 바꾸면 `npm run models:wasm`을 다시 실행하고 assets/models/VERSION.md를 고친다.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const to = join(root, 'assets', 'models', 'wasm');
const files = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];

mkdirSync(to, { recursive: true });
for (const file of files) {
  copyFileSync(join(from, file), join(to, file));
  console.log(`copied ${file}`);
}
