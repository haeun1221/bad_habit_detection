// 펫 캐릭터 (SPEC 8.2, DEC-011): 직접 그린 둥근 캐릭터, 미소 표정 1개. 기존 캐릭터를 따라 그리지 않았다.
// viewBox 100x100 안의 도형 좌표(그림 데이터)다.
export function PetSvg() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className="pet-svg">
      {/* 그림자 */}
      <ellipse cx="50" cy="93" rx="30" ry="4" className="pet-shadow" />
      {/* 작은 귀 두 개 */}
      <circle cx="27" cy="22" r="9" className="pet-body" />
      <circle cx="73" cy="22" r="9" className="pet-body" />
      {/* 몸통 (조금 납작한 둥근 몸) */}
      <ellipse cx="50" cy="55" rx="40" ry="37" className="pet-body" />
      {/* 배 */}
      <ellipse cx="50" cy="66" rx="24" ry="20" className="pet-belly" />
      {/* 눈 */}
      <circle cx="37" cy="47" r="4.5" className="pet-eye" />
      <circle cx="63" cy="47" r="4.5" className="pet-eye" />
      <circle cx="38.5" cy="45.5" r="1.4" className="pet-eye-light" />
      <circle cx="64.5" cy="45.5" r="1.4" className="pet-eye-light" />
      {/* 볼 */}
      <ellipse cx="28" cy="57" rx="6" ry="3.5" className="pet-cheek" />
      <ellipse cx="72" cy="57" rx="6" ry="3.5" className="pet-cheek" />
      {/* 미소 */}
      <path d="M42 56 Q50 64 58 56" className="pet-mouth" />
    </svg>
  );
}
