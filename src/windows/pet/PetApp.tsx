// 펫 창. task-01: 임시 원 하나, 클릭 시 pet:click (SPEC 8.2). 드래그·말풍선·클릭 통과는 task-06.
import { petAriaLabel } from '../../content/advice';
import { getApi } from '../../shared/api';

export function PetApp() {
  const api = getApi();
  return (
    <div className="pet-layout">
      <button type="button" className="pet" data-testid="pet" aria-label={petAriaLabel} onClick={() => api.pet.click()}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="46" className="pet-body" />
        </svg>
      </button>
    </div>
  );
}
