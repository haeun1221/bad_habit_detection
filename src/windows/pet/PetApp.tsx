// 펫 창 (SPEC 8.2). task-01: 클릭 시 pet:click. task-06: 둥근 SVG 펫, 말풍선, 드래그, 클릭 통과(PetView).
import { useState } from 'react';
import { getApi } from '../../shared/api';
import { parseQuery } from '../../shared/query';
import { PetView } from './PetView';

export function PetApp() {
  const [api] = useState(() => getApi());
  const [query] = useState(() => parseQuery(window.location.search));
  return <PetView api={api} fast={query.fast} />;
}
