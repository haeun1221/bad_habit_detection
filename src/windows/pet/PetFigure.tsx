// 펫 마리모 그림 (SPEC 8.2, DEC-011 대체: 사용자가 만든 마리모 PNG 3장).
// - 세 이미지(idle·greet·alert, 495x495 정사각형, 투명 배경, 같은 위치 기준)를 겹쳐 두고 보이는 것만 opacity 1(crossfade).
//   세 장 모두 처음부터 DOM에 있어 미리 로드된다(포즈가 바뀔 때 깜빡임 없음). Vite import로 번들(외부 요청 없음).
// - 포즈가 바뀌면 .pet-figure의 data-pose별 animation(petView.css)이 다시 시작된다. reduced-motion이면 모두 끔.
// - 포즈 간 크기·위치 맞춤: 이미지마다 petPoseAlign 보정(idle 기준). hit 타원도 같은 보정(alignedHitShapes).
// - 클릭 통과(lesson 003): 이미지는 hit 대상이 아니다. 위에 겹친 투명 SVG의 타원·원(petHitShapes[pose])만 hit 대상이다.
import alertSrc from './images/marimo-alert.png';
import greetSrc from './images/marimo-greet.png';
import idleSrc from './images/marimo-idle.png';
import { alignedHitShapes, PET_POSES, petPoseAlignTransform, type PetPose } from './petPose';

const IMAGES: Record<PetPose, string> = { idle: idleSrc, greet: greetSrc, alert: alertSrc };

/** 포즈별 고정 보정(petPoseAlign): 이미지 각각에 건다. 포즈 모션은 바깥 .pet-figure transform이라 보정 위에 곱해진다 */
const ALIGN_STYLE: Record<PetPose, { transform: string }> = {
  idle: { transform: petPoseAlignTransform('idle') },
  greet: { transform: petPoseAlignTransform('greet') },
  alert: { transform: petPoseAlignTransform('alert') },
};

/** 이미지·hit 좌표계 (petHitShapes는 0~100) */
const VIEWBOX = '0 0 100 100';

export function PetFigure({ pose }: { pose: PetPose }) {
  return (
    <>
      <span className="pet-figure" data-pose={pose} aria-hidden="true">
        {PET_POSES.map((p) => (
          <img key={p} src={IMAGES[p]} className="pet-img" data-pose-img={p} data-visible={String(p === pose)} style={ALIGN_STYLE[p]} alt="" draggable={false} />
        ))}
      </span>
      <svg viewBox={VIEWBOX} className="pet-hit" aria-hidden="true">
        {alignedHitShapes(pose).map((e, i) => (
          <ellipse key={i} cx={e.cx} cy={e.cy} rx={e.rx} ry={e.ry} className="pet-hit-shape" />
        ))}
      </svg>
    </>
  );
}
