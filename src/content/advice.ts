// 사용자에게 보이는 모든 문구 (PRD 4장 "말풍선 문구", "얼굴 미인식 안내 문구", FR-18).
// 문구는 이 파일에만 둔다. 해결 방법·맞춤 제안 템플릿(adviceText)은 task-07.
// 말투 기준 (해결 방법 제안·맞춤 제안·면책 문구, 2026-12-14 사용자 지정). 문구를 추가할 때도 따른다.
// - 옆자리 동료가 팁을 건네듯 차분하고 담백하게 말한다.
// - 질문형(~어때요?, ~볼까요?)과 명령형(~하세요, ~두세요)을 쓰지 않는다.
// - 시키기보다 "이렇게 하면 어떻게 되는지"를 알려 준다 (예: ~만으로도 흐름이 끊겨요, ~하면 손이 덜 가요).
// - 같은 어미를 연달아 쓰지 않는다 (~요, ~고요, ~있어요, ~돼요 등을 섞는다).
// - 전문 용어("습관 반전 훈련" 등) 대신 구체적인 행동으로 풀어 쓴다.
// - 아이에게 가르치는 말투, 과장된 응원, 이모지를 쓰지 않는다.
import type { SaveFixtureResult } from '../shared/ipc';
import type { FaceNoticeReason, Habit, ProviderStatus, SessionStateName, Verdict } from '../shared/types';

/** 앱 이름 (곡선 따옴표 ’ U+2019). package.json name·폴더 이름은 그대로 */
export const appTitle = 'Mo’ Steady';

export const habitName: Record<Habit, string> = {
  chinRest: '턱 괴기',
  nailBiting: '손톱 물어뜯기',
  lipBiting: '입술 깨물기/뜯기',
};

/** 말풍선 문구. 일반 실행에서 여러 습관이면 한 줄에 하나씩 (DEC-016) */
export const balloonText: Record<Habit, string> = {
  chinRest: '턱을 괴고 있어요!',
  nailBiting: '손톱을 뜯고 있어요!',
  lipBiting: '입술을 깨물거나 뜯고 있어요!',
};

/** 개발 모드 오탐 버튼 (DEC-021, DEC-030) */
export const falsePositiveButton = '아니에요';

/** 얼굴 미인식 안내 (DEC-018) */
export const faceNoticeText: Record<FaceNoticeReason, string> = {
  cameraUnavailable: '카메라를 쓸 수 없어요. 다른 앱이 카메라를 쓰고 있는지 확인해 주세요',
  cameraBlocked: '카메라가 가려져 있어요. 렌즈 덮개를 확인해 주세요',
  tooDark: '화면이 너무 어두워요. 조명을 켜 주세요',
  outOfFrame: '얼굴이 화면 밖으로 나갔어요. 화면 가운데로 와 주세요',
  tooFar: '얼굴이 너무 작게 보여요. 카메라 가까이로 와 주세요',
  notDetected: '얼굴이 인식되지 않아요. 얼굴이 보이도록 웹캠 각도를 조정해 주세요',
};

/** 의학 면책 안내 (FR-18) */
export const disclaimer = '의학적 조언이 아닌 참고용 팁이에요. 불편함이 계속된다면 전문가와 상담해 보세요';

/** 창 제목 등 화면 라벨 */
export const windowTitle = {
  dashboard: appTitle,
  pet: appTitle,
  detector: `${appTitle} - 감지`,
  harness: `${appTitle} - 하네스`,
  recorder: `${appTitle} - 좌표 녹화 도구 (개발)`,
};

/** 시스템 트레이 메뉴 (task-12, SPEC 14.2). 툴팁은 appTitle + sessionStateText */
export const trayText = {
  start: '감지 시작',
  stop: '감지 정지',
  openDashboard: '대시보드 열기',
  petVisible: '펫 보이기',
  quit: '종료',
};

/** 펫 접근성 라벨 */
export const petAriaLabel = '펫 (클릭하면 대시보드가 열려요)';

/** 세션·모델 상태 표시 (녹화 도구·하네스). 대시보드 상태 바는 dashboardText.modelStatus */
export const sessionStateText: Record<SessionStateName, string> = {
  idle: '정지',
  loading: '로딩 중',
  running: '감지 중',
  error: '오류',
};

export const providerStatusText: Record<ProviderStatus, string> = {
  loading: '모델 로딩 중',
  ready: '준비됨 (GPU)',
  'gpu-failed-cpu': 'CPU 사용 중 (GPU 사용 불가)',
  error: '모델 오류',
};

/** 대시보드 상태 바·감지 모드 (SPEC 8.3 1~2, task-05) */
export const dashboardText = {
  statusHeading: '상태',
  /** 기본 화면 상태 줄의 모델 상태 라벨 (뒤에 상태 값이 붙는다) */
  modelStatusLabel: '모델 상태 · ',
  /** 상태 바 모델 상태 (로딩 중/준비됨/감지 중/정지/오류/CPU 사용 중) */
  modelStatus: {
    idle: '정지',
    loading: '로딩 중',
    ready: '준비됨',
    running: '감지 중',
    runningCpu: '감지 중 (CPU 사용 중)',
    error: '오류',
  },
  fps: (fps: number) => `fps ${fps.toFixed(1)}`,
  start: '감지 시작',
  stop: '감지 정지',
  /** 시작 버튼 옆 안내 (DEC-024: 카메라는 시작 버튼을 눌러야 켜진다) */
  cameraHint: '감지 시작을 누르면 카메라가 켜지고, 정지하면 꺼져요. 영상은 저장하지 않아요.',
  modeHeading: '감지 모드',
  /** 감지 모드 칸 제목 아래 설명 (무엇을 감지하는지) */
  modeDescription: '웹캠으로 턱 괴기·손톱·입술 습관을 알아채고 펫이 말풍선으로 살짝 알려 줘요.',
  modeAll: '전체 감지 (3가지 모두)',
  modeSelected: '선택 감지',
  /** 선택 감지에서 하나도 고르지 않았을 때 (FR-03, DEC-023) */
  selectAtLeastOne: '습관을 1개 이상 골라 주세요',
  /** DEC-055: 녹화 도구가 카메라를 쓰는 동안 감지 시작을 막은 이유 */
  recorderBlocksStart:
    '좌표 녹화 도구가 카메라를 쓰는 중이라 감지를 시작할 수 없어요. 감지와 좌표 녹화 도구는 한 번에 하나만 쓸 수 있어요. 감지를 쓰려면 녹화 도구의 카메라를 끄거나 창을 닫아 주세요',
  /** DEC-055: 녹화 도구가 진행 중이던 감지를 멈춤 (녹화 도구 카메라가 꺼지면 지움) */
  recorderStoppedSession: '좌표 녹화 도구가 카메라를 써서 감지를 멈췄어요',
  /** 세션 중 모드·선택을 바꾸면 바로 반영된다 (DEC-023) */
  modeChangeHint: '감지 중에 바꾸면 바로 반영돼요.',
  /** 개발 모드 스위치 이름 (개발 실행에서만 보임, DEC-051) */
  devModeSwitch: '개발 모드',
  /** 펫 배경 효과 선택 (task-09, FR-23, SPEC 8.2.1) */
  petEffectHeading: '펫 배경 효과',
  petEffectOptions: { auto: '자동', light: '밝은 배경', dark: '어두운 배경' },
  /** 선택지 설명 (title 툴팁) */
  petEffectDescriptions: {
    auto: 'Windows 다크 모드를 따라 바꿔요',
    light: '밝은 바탕화면에 맞춘 외곽 빛과 바닥 그림자',
    dark: '어두운 바탕화면에 맞춘 연두 외곽 빛',
  },
  /** 펫 설정 버튼·패널 (task-11, FR-24, SPEC 8.2.2) */
  petSettingsButton: '펫 설정',
  petSettingsTitle: '펫 설정',
  petScaleHeading: '크기',
  petScaleDescription: '슬라이더를 움직이면 펫이 바로 커지고 작아져요.',
  alertIntervalHeading: '알림 간격',
  alertIntervalDescription: '같은 습관을 다시 알려 주기까지 기다리는 시간이에요.',
  petMotionHeading: '움직임',
  petMotionOptions: { still: '가만히', wander: '돌아다니기' },
  petMotionDescription: '돌아다니기를 고르면 화면 아래쪽을 천천히 걸어 다녀요. 말풍선이 뜨면 멈춰요.',
};

/** 펫 크기 값 표시: 배율 1 → "100%" */
export function petScaleText(scale: number): string {
  return `${Math.round(scale * PERCENT)}%`;
}

/** 알림 간격 선택지 이름(DEC-070): 60_000 → "1분", 1_800_000 → "30분" */
export function alertIntervalText(ms: number): string {
  return formatDuration(ms);
}

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const PAD = 2;
const pad2 = (n: number) => String(n).padStart(PAD, '0');

/** 지속 시간 표시: "1분 20초", "45초" */
export function formatDuration(ms: number): string {
  const total = Math.round(ms / MS_PER_SECOND);
  const m = Math.floor(total / SECONDS_PER_MINUTE);
  const s = total % SECONDS_PER_MINUTE;
  if (m === 0) return `${s}초`;
  return s === 0 ? `${m}분` : `${m}분 ${s}초`;
}

/** 시각 표시 (로컬): "09:05" */
export function formatClock(epochMs: number): string {
  const d = new Date(epochMs);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** 대시보드 오늘 현황·리포트·기록 삭제 (SPEC 8.3 3·4·6번, task-06) */
export const reportText = {
  todayHeading: '오늘 현황',
  todayCount: (n: number) => `${n}회`,
  /** 오늘 현황 제목 오른쪽: 오늘 합계 − 어제 합계 (어제 기록이 없으면 보이지 않음) */
  vsYesterday: (diff: number) => (diff < 0 ? `어제보다 ${-diff}회 줄었어요` : diff > 0 ? `어제보다 ${diff}회 늘었어요` : '어제와 같아요'),
  /** 지금 감지 모드에서 감지하지 않는 습관 */
  notDetecting: '감지 안 함',
  heading: '리포트',
  rangeToday: '오늘',
  range7d: '최근 7일',
  metricCount: '횟수',
  metricTotal: '총 지속 시간 (분)',
  metricAvg: '1회 평균 (초)',
  countValue: (n: number) => `${n}회`,
  perHour: (v: number | null) => (v === null ? '감지 안 함' : `시간당 ${v.toFixed(1)}회`),
  tableHabit: '습관',
  tableCount: '횟수',
  tableTotal: '총 지속',
  tableAvg: '1회 평균',
  tablePerHour: '시간당',
  empty: '아직 기록이 없어요',
  hourlyHeading: '오늘 시간대별 (1시간 단위)',
  hourLabel: (h: number) => `${h}시`,
  sessionsHeading: '오늘 세션',
  noSessions: '오늘 세션이 없어요',
  sessionItem: (start: number, end: number | null, count: number) => `${formatClock(start)} ~ ${end === null ? '진행 중' : formatClock(end)} · ${count}회`,
  sessionDetailHeading: (start: number, minutes: number) => `${formatClock(start)} 세션 (${minutes}분 단위)`,
  clear: '기록 전체 삭제',
  clearConfirm: '감지 기록을 모두 지울까요? 되돌릴 수 없어요. (설정은 남아요)',
  clearYes: '지우기',
  clearNo: '취소',
  cleared: '기록을 모두 지웠어요',
};

/**
 * 대시보드 두 화면 (기본 화면 = Figma Cover 레이아웃, 리포트 화면). 기본 화면 큰 제목은 두 줄이고 두 번째 줄(titleAccent)만 연두.
 * 두 줄을 공백으로 이으면 appTitle과 같다(창 제목·e2e h1 확인).
 */
export const homeText = {
  /** 제목 위 연두 알약 태그 */
  tag: '기기 안에서만 감지',
  titleLead: 'Mo’',
  titleAccent: 'Steady',
  /** 제목 아래 설명 (무엇을 감지하는지는 감지 모드 칸 설명 dashboardText.modeDescription) */
  description: ['마리모처럼 천천히, 더 꾸준히 자라나는 AI 습관 케어 펫'],
  /** 기본 화면 → 리포트 화면 */
  openReport: '리포트 보기 →',
  /** 리포트 화면 → 기본 화면 */
  backHome: '← 기본 화면',
  /** 리포트 화면 제목 */
  reportTitle: '리포트와 해결 방법',
  /** 제목 옆 마리모 그림 대체 글자 */
  petAlt: '마리모 펫',
};

/** 판정 상태 이름 (개발 표시: 녹화 도구·하네스) */
export const verdictText: Record<Verdict, string> = {
  none: '아님',
  candidate: '신호 있음',
  uncertain: '판단 보류',
  confirmed: '확정',
};

/** 손톱 판정 근거 이름 (개발 표시, src/detectors/nailBiting.ts의 reason) */
const nailReasonText: Record<string, string> = {
  noFace: '얼굴 없음',
  noHand: '손 없음',
  noTip: '입 안 손끝 없음',
  multiTip: '입 안·입술선 위 손끝 여럿(보류)',
  still: '반복 움직임 없음',
  match: '신호 있음',
};

/** 입술 판정 근거 이름 (개발 표시, src/detectors/lipBiting.ts의 reason) */
const lipReasonText: Record<string, string> = {
  noFace: '얼굴 없음',
  noHand: '손 없음(보류)',
  talking: '말하는 중(보류)',
  blendshape: '손 없이 물기·말아 넣기',
  pinch: '집어 뜯기',
  none: '신호 없음',
};

/** 개발 모드 전용 화면 문구 (녹화 도구, 대시보드 개발 버튼, 하네스) */
export const devText = {
  habitStatesHeading: '판정 상태 (개발)',
  habitState: (habit: string, verdict: string, confidence: number) => `${habit}: ${verdict} · 확신도 ${confidence.toFixed(2)}`,
  /** 턱 괴기 판정 근거: 점수, 받침, 입술 집기 자세(DEC-053: 집기 자세면 받침 아님), 머무름 */
  chinRestDebug: (score: number, supported: boolean | null, pinchPosture: boolean | null, dwellSec: number) =>
    `턱 괴기 점수 ${score} · ${supported === null ? '받침 -' : supported ? '받침 있음' : '받침 없음'}${pinchPosture ? ' (입술 집기 손이라 받침 아님)' : ''} · 머무름 ${dwellSec.toFixed(1)}초`,
  /** 손톱 판정 근거 (task-04): 입 안 손끝 수, 가장 깊은 손끝 깊이(DEC-040, 안 +/밖 −, 입술선 띠), 손끝 움직임 흩어짐, 머무름 */
  nailDebug: (reason: string, tipsInMouth: number, maxTipDepth: number | null, band: number, motionStd: number | null, dwellSec: number) =>
    `손톱: ${nailReasonText[reason] ?? reason} · 입 안 손끝 ${tipsInMouth}개 · 손끝 깊이 ${maxTipDepth === null ? '-' : maxTipDepth.toFixed(3)} (입술선 띠 ±${band}) · 움직임 ${motionStd === null ? '-' : motionStd.toFixed(3)} · 머무름 ${dwellSec.toFixed(1)}초`,
  /**
   * 입술 판정 근거 (task-04): 근거, (a) blendshape(꺼져 있으면 표시, DEC-038), 집기 거리, 집는 검지 끝 깊이(DEC-059), 말하는 중, 머무름.
   * 집기 신호인데 검지 끝이 안쪽 입술선 근처면 손톱·입술 둘 다 보류된 이유를 붙인다(DEC-059)
   */
  lipDebug: (
    reason: string,
    blendshape: number,
    noHandEnabled: boolean,
    pinch: number | null,
    pinchIndexDepth: number | null,
    pinchIndexNearInnerLine: boolean,
    talking: boolean,
    dwellSec: number,
  ) =>
    `입술: ${lipReasonText[reason] ?? reason}${reason === 'pinch' && pinchIndexNearInnerLine ? ' (검지 끝이 안쪽 입술선 근처라 손톱·입술 보류)' : ''} · 손 없이 깨물기 ${noHandEnabled ? '' : '판정 꺼짐(참고값) '}blendshape ${blendshape.toFixed(2)} · 집기 ${pinch === null ? '-' : pinch.toFixed(3)} · 집는 검지 깊이 ${pinchIndexDepth === null ? '-' : pinchIndexDepth.toFixed(3)}${talking ? ' · 말하는 중' : ''} · 머무름 ${dwellSec.toFixed(1)}초`,
  /** ambiguous_mouth (DEC-017) 개발 로그 */
  ambiguousMouth: (episodes: number, frames: number) => `손톱·입술 구분 보류(ambiguous_mouth) ${episodes}회 · ${frames}프레임`,
  ambiguousMouthLog: 'ambiguous_mouth',
  openRecorder: '좌표 녹화 도구 열기 (개발)',
  /** 개발 모드가 켜져 있을 때 펫에 붙는 표시 (DEC-051) */
  devBadge: 'DEV',
  /** 개발 모드 "아니에요" 스냅샷 픽스처 메모 (task-06) */
  falsePositiveNote: (habit: Habit, eventId: string, seconds: number) => `개발 모드 "아니에요": ${habitName[habit]} 오탐 직전 ${seconds}초 (이벤트 ${eventId})`,
  /** 개발 모드 "아니에요" 저장 결과 로그 (펫 창 console) */
  falsePositiveSaved: '오탐 스냅샷 저장',
  /** 개발 모드 말풍선의 확신도 표시 (DEC-030) */
  balloonConfidence: (confidence: number) => `확신도 ${confidence.toFixed(2)}`,
  falsePositiveFailed: '오탐 스냅샷 저장 실패',
  harnessStart: '감지 시작',
  harnessStop: '감지 정지',
  recorder: {
    heading: '좌표 녹화 도구 (개발 모드)',
    privacy: '영상은 저장하지 않아요. 얼굴·손 좌표만 tests/fixtures/recorded/에 JSON으로 저장해요.',
    previewStart: '카메라·모델 시작',
    previewStop: '카메라 끄기',
    nameLabel: '이름 (파일 이름, 소문자·숫자·하이픈)',
    namePlaceholder: 'chinrest-01',
    habitLabel: '습관',
    habitNone: '없음 (부정 픽스처)',
    expectedLabel: '기대',
    expectedPositive: 'positive (습관 맞음)',
    expectedNegative: 'negative (습관 아님)',
    noteLabel: '메모',
    notePlaceholder: '예: 왼손으로 왼쪽 턱 받침, 조명 어두움 (자세·상황 메모)',
    durationHint: (max: number) => `녹화는 최대 ${max}초예요. 10~20초쯤 되면 '녹화 끝내기'를 눌러 주세요. 길이는 자동으로 기록돼요.`,
    record: '녹화 시작',
    stop: '녹화 끝내기',
    countdown: (s: number) => `${s}초 뒤 녹화를 시작해요`,
    recording: (sec: number, max: number, frames: number) => `녹화 중 ${sec.toFixed(1)} / ${max}초 (${frames}프레임)`,
    saving: '저장 중…',
    status: (session: string, provider: string, fps: number) => `상태: ${session} · 모델: ${provider} · fps ${fps.toFixed(1)}`,
    detected: (face: boolean, hands: number) => `얼굴 ${face ? '인식' : '없음'} · 손 ${hands}개`,
    handsEveryOther: 'fps가 낮아 손 추론을 격프레임으로 하고 있어요',
    /** DEC-055: 카메라·모델을 시작하면서 진행 중이던 감지 세션을 멈춤 */
    stoppedSession: '감지를 멈췄어요. 녹화 도구와 감지가 함께 돌면 둘 다 느려져요. 녹화를 마치면 대시보드에서 다시 시작해 주세요.',
    cameraError: (name: string) => `카메라 오류: ${name}`,
    invalidName: '이름은 소문자·숫자·하이픈만 쓸 수 있어요 (예: chinrest-01)',
    positiveNeedsHabit: 'positive이면 습관을 골라 주세요',
    noFrames: '녹화된 프레임이 없어요',
    legend: '점 색: 얼굴(하늘색), SPEC 4.2 기준점(노랑), 왼손 Left(초록), 오른손 Right(분홍). 미리보기는 거울처럼 좌우 반전해서 보여요(저장 좌표는 반전하지 않음).',
    saveResult: (r: SaveFixtureResult) => {
      if (r.ok) return `저장했어요: ${r.path} (${r.frames}프레임)`;
      switch (r.error) {
        case 'exists':
          return `같은 이름의 파일이 이미 있어요. 다른 이름을 쓰거나 파일을 지워 주세요: ${r.detail ?? ''}`;
        case 'invalidName':
          return '이름은 소문자·숫자·하이픈만 쓸 수 있어요 (예: chinrest-01)';
        case 'invalid':
          return `픽스처 형식 오류: ${r.detail ?? ''}`;
        case 'notDev':
          return '개발 모드에서만 저장할 수 있어요';
        case 'io':
          return `파일 저장 실패: ${r.detail ?? ''}`;
      }
    },
  },
};

const HOURS_PER_HALF_DAY = 12;
const PERCENT = 100;

/** 1시간 구간 표시: 15 → "오후 3~4시", 9 → "오전 9~10시", 0 → "오전 12~1시", 11 → "오전 11~12시", 23 → "오후 11~12시" */
export function hourRangeLabel(hour: number): string {
  const period = hour < HOURS_PER_HALF_DAY ? '오전' : '오후';
  const clock = (h: number) => h % HOURS_PER_HALF_DAY || HOURS_PER_HALF_DAY;
  return `${period} ${clock(hour)}~${clock(hour + 1)}시`;
}

/** 해결 방법 제안 (SPEC 8.3 5번, SPEC 10장, FR-17, DEC-013) */
export const adviceText = {
  heading: '해결 방법 제안',
  /** 모든 습관 0회 */
  noHabits: '아직 감지된 습관이 없어요',
  /** 맞춤 제안 최소 조건(NFR-15)을 못 채웠을 때 */
  moreData: '기록이 더 쌓이면 맞춤 제안을 보여드려요',
  customHeading: '내 기록으로 본 패턴',
  generalHeading: '시도해 볼 방법',
  /** 습관 이름 앞 기호. 색은 본문 글자색(습관마다 다르게 하지 않는다) */
  habitMark: '◼',
  /**
   * 습관별 일반 해결 방법 2개 (DEC-013).
   * 손톱·입술: 습관 반전 훈련(알아차리기 → 경쟁 반응, 사용자 문구에는 이 용어를 쓰지 않는다), 손을 바쁘게 하는 도구 + 손톱·입술 관리.
   * 턱 괴기: 모니터·의자 높이, 정기 휴식.
   */
  generalTips: {
    nailBiting: [
      '손이 입 쪽으로 가는 순간을 알아차리고 1분쯤 주먹을 가볍게 쥐고 있으면, 그것만으로도 물어뜯는 흐름이 끊겨요.',
      '스트레스 볼처럼 말랑한 물건을 손 닿는 곳에 두면 손이 그쪽으로 먼저 가요. 손톱을 짧고 매끈하게 다듬어 두면 물어뜯을 거리도 줄고요.',
    ],
    lipBiting: [
      '입술을 깨물거나 뜯으려는 순간을 알아차리고 1분쯤 주먹을 가볍게 쥐거나 손을 무릎에 올려 두면, 그 사이에 하고 싶은 마음이 지나가요.',
      '펜이나 스트레스 볼을 손에 쥐고 있으면 입술로 손이 덜 가요. 립밤으로 입술을 촉촉하게 해 두면 뜯을 각질도 잘 생기지 않고요.',
    ],
    chinRest: [
      '모니터 윗부분을 눈높이에 맞추고 의자 높이도 조절해 두면, 팔꿈치와 허리가 편해져서 턱에 손이 덜 가요.',
      '30~50분마다 잠깐 일어나 목과 어깨를 풀어 주면 굳은 자세가 풀려서 턱을 받칠 일이 줄어들어요.',
    ],
  } satisfies Record<Habit, readonly [string, string]>,
  /** 맞춤: 가장 많은 시간대 */
  peakHour: (habit: Habit, hour: number) => `${hourRangeLabel(hour)}에 ${habitName[habit]}가 가장 자주 나타나요. 이 시간대를 알고 있으면 말풍선이 떴을 때 알아차리기 쉬워요.`,
  /** 맞춤: 1회 평균 지속 시간 */
  avgDuration: (habit: Habit, avgMs: number) => `${habitName[habit]}는 한 번 시작되면 평균 ${formatDuration(avgMs)} 이어져요. 알아차린 순간 손을 내리기만 해도 이 시간이 짧아져요.`,
  /** 맞춤: 직전 세션 대비 시간당 횟수 증감 (change: −0.3 = 30% 줄어듦) */
  trend: (change: number) => {
    const pct = Math.round(Math.abs(change) * PERCENT);
    if (pct === 0) return '직전 세션과 시간당 횟수가 비슷한 편이에요.';
    return change < 0 ? `직전 세션보다 시간당 횟수가 ${pct}% 줄었어요. 지금 하던 방식이 효과가 있는 것 같아요.` : `직전 세션보다 시간당 횟수가 ${pct}% 늘었어요. 피곤하거나 오래 앉아 있을 때 늘기 쉬워서, 잠깐 쉬어 가는 것도 도움이 돼요.`;
  },
};
