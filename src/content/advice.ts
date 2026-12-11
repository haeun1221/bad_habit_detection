// 사용자에게 보이는 모든 문구 (PRD 4장 "말풍선 문구", "얼굴 미인식 안내 문구", FR-18).
// 문구는 이 파일에만 둔다. 해결 방법·맞춤 제안 템플릿은 task-07에서 추가한다.
import type { FaceNoticeReason, Habit } from '../shared/types';

export const appTitle = '나쁜 습관 교정기';

export const habitName: Record<Habit, string> = {
  chinRest: '턱 괴기',
  nailBiting: '손톱 물어뜯기',
  lipBiting: '입술 깨물기/뜯기',
};

/** 말풍선 문구. 일반 실행에서 여러 습관이면 한 줄에 하나씩 (DEC-016) */
export const balloonText: Record<Habit, string> = {
  chinRest: '턱을 괴고 있어요 🙂',
  nailBiting: '손톱을 물고 있어요',
  lipBiting: '입술을 깨물고 있어요',
};

/** 개발 모드 오탐 버튼 (DEC-021, DEC-030) */
export const falsePositiveButton = '아니에요';

/** 얼굴 미인식 안내 (DEC-018) */
export const faceNoticeText: Record<FaceNoticeReason, string> = {
  cameraUnavailable: '카메라를 쓸 수 없어요. 다른 앱이 카메라를 쓰고 있는지 확인해 주세요',
  cameraBlocked: '카메라가 가려져 있어요. 렌즈 덮개를 확인해 주세요',
  tooDark: '화면이 너무 어두워요. 조명을 켜 주세요',
  outOfFrame: '얼굴이 화면 밖으로 나갔어요. 화면 가운데로 와 주세요',
  tooFar: '얼굴이 너무 작게 보여요. 조금 더 가까이 앉아 주세요',
  notDetected: '얼굴이 인식되지 않아요. 얼굴이 보이도록 웹캠 각도를 조정해 주세요',
};

/** 의학 면책 안내 (FR-18) */
export const disclaimer = '의학적 조언이 아니며, 증상이 심하면 전문가와 상담하세요';

/** 창 제목 등 화면 라벨 */
export const windowTitle = {
  dashboard: appTitle,
  pet: appTitle,
  detector: `${appTitle} - 감지`,
  harness: `${appTitle} - 하네스`,
};

/** 펫 접근성 라벨 */
export const petAriaLabel = '펫 (클릭하면 대시보드가 열려요)';
