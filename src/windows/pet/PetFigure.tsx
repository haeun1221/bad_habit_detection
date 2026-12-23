// 펫 마리모 그림 (SPEC 8.2, DEC-011 대체: 사용자가 만든 마리모 PNG 3장).
// - 세 이미지(idle·greet·alert, 495x495 정사각형, 투명 배경, 같은 위치 기준)를 겹쳐 두고 보이는 것만 opacity 1(crossfade).
//   세 장 모두 처음부터 DOM에 있어 미리 로드된다(포즈가 바뀔 때 깜빡임 없음). Vite import로 번들(외부 요청 없음).
// - 포즈가 바뀌면 .pet-figure의 data-pose별 animation(petView.css)이 다시 시작된다. reduced-motion이면 모두 끔.
// - 포즈 간 크기·위치 맞춤: 이미지마다 petPoseAlign 보정(idle 기준). hit 타원도 같은 보정(alignedHitShapes).
// - DEC-070: stand(서있는자세) 한 장 + walk(왼쪽으로걸어감을 부위 레이어 5장으로 나눔). walk는 관절(어깨·엉덩이)을 축으로
//   팔·다리를 CSS keyframes로 흔들고 몸을 걸음마다 위아래로 움직인다. 오른쪽으로 걸을 때(facing=right)는 묶음 전체와 hit을 좌우 반전.
// - 클릭 통과(lesson 003): 이미지는 hit 대상이 아니다. 위에 겹친 투명 SVG의 타원·원(petHitShapes[pose])만 hit 대상이다.
import alertSrc from './images/marimo-alert.png';
import greetSrc from './images/marimo-greet.png';
import idleSrc from './images/marimo-idle.png';
import standSrc from './images/marimo-stand.png';
import walkArmBackSrc from './images/marimo-walk-arm-l.png';
import walkArmFrontSrc from './images/marimo-walk-arm-r.png';
import walkBodySrc from './images/marimo-walk-body.png';
import walkLegBackSrc from './images/marimo-walk-leg-l.png';
import walkLegFrontSrc from './images/marimo-walk-leg-r.png';
import { petEffectFilter, petEffects, scaledDip } from '../../config/petEffects';
import type { PetEffect } from '../../shared/types';
import {
  alignedHitShapes,
  mirrorHit,
  PET_ALIGN_BASE,
  PET_IMAGE_POSES,
  PET_IMAGE_PX,
  petPoseAlignTransform,
  petPoseBody,
  WALK_PARTS,
  walkPartStyle,
  type PetPose,
  type WalkPart,
} from './petPose';

export type PetFacing = 'left' | 'right';

const IMAGES: Record<Exclude<PetPose, 'walk'>, string> = { idle: idleSrc, greet: greetSrc, alert: alertSrc, stand: standSrc };

const WALK_IMAGES: Record<WalkPart, string> = {
  legBack: walkLegBackSrc,
  legFront: walkLegFrontSrc,
  armBack: walkArmBackSrc,
  body: walkBodySrc,
  armFront: walkArmFrontSrc,
};

/** 포즈별 고정 보정(petPoseAlign): 이미지 각각에 건다. 포즈 모션은 바깥 .pet-figure transform이라 보정 위에 곱해진다 */
const ALIGN_STYLE: Record<PetPose, { transform: string }> = {
  idle: { transform: petPoseAlignTransform('idle') },
  greet: { transform: petPoseAlignTransform('greet') },
  alert: { transform: petPoseAlignTransform('alert') },
  stand: { transform: petPoseAlignTransform('stand') },
  walk: { transform: petPoseAlignTransform('walk') },
};

/** 이미지·hit 좌표계 (petHitShapes는 0~100) */
const VIEWBOX = '0 0 100 100';

const PERCENT = 100;
const HALF = 2;
/** 바닥(발 바닥) 세로 위치: 기준 포즈(idle) 몸통 바닥, 이미지 한 변에 대한 % (모든 포즈가 이 높이로 보정된다) */
const FLOOR_PERCENT = (petPoseBody[PET_ALIGN_BASE].bottom / PET_IMAGE_PX) * PERCENT;

/** 바닥 그림자 (task-09, SPEC 8.2.1): 발 바닥 높이에 가운데를 둔 흐린 타원. 포즈 모션과 함께 움직이지 않는다. px는 배율을 곱한다(task-11) */
function floorShadowStyle(effect: PetEffect, scale: number) {
  const f = petEffects[effect].floorShadow;
  if (!f) return null;
  const height = scaledDip(f.heightDip, scale);
  return {
    left: `${((1 - f.widthRatio) / HALF) * PERCENT}%`,
    width: `${f.widthRatio * PERCENT}%`,
    height,
    top: `calc(${FLOOR_PERCENT}% - ${height / HALF}px)`,
    background: f.color,
    filter: `blur(${scaledDip(f.blurDip, scale)}px)`,
  };
}

export function PetFigure({ pose, effect, scale = 1, facing = 'left' }: { pose: PetPose; effect: PetEffect; scale?: number; facing?: PetFacing }) {
  const floor = floorShadowStyle(effect, scale);
  const flip = pose === 'walk' && facing === 'right';
  const hits = flip ? mirrorHit(alignedHitShapes(pose)) : alignedHitShapes(pose);
  return (
    <>
      {floor && <span className="pet-floor-shadow" data-testid="pet-floor-shadow" aria-hidden="true" style={floor} />}
      <span className="pet-figure" data-pose={pose} aria-hidden="true" style={{ filter: petEffectFilter(effect, scale) }}>
        {PET_IMAGE_POSES.map((p) => (
          <img key={p} src={IMAGES[p]} className="pet-img" data-pose-img={p} data-visible={String(p === pose)} style={ALIGN_STYLE[p]} alt="" draggable={false} />
        ))}
        <span className="pet-walk-flip" data-facing={flip ? 'right' : 'left'}>
          <span className="pet-img pet-walk" data-pose-img="walk" data-visible={String(pose === 'walk')} style={ALIGN_STYLE.walk}>
            <span className="pet-walk-bob">
              {WALK_PARTS.map((part) => (
                <img key={part} src={WALK_IMAGES[part]} className="pet-walk-part" data-walk-part={part} style={walkPartStyle(part)} alt="" draggable={false} />
              ))}
            </span>
          </span>
        </span>
      </span>
      <svg viewBox={VIEWBOX} className="pet-hit" aria-hidden="true">
        {hits.map((e, i) => (
          <ellipse key={i} cx={e.cx} cy={e.cy} rx={e.rx} ry={e.ry} className="pet-hit-shape" />
        ))}
      </svg>
    </>
  );
}
