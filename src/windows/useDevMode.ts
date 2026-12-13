// 개발 모드(devMode) 지금 값 (SPEC 1.1, DEC-051). 펫·대시보드가 같이 쓴다.
// devMode:get으로 시작값을 읽고 devMode:changed를 구독한다. 읽기 전에는 false(꺼짐).
import { useEffect, useState } from 'react';
import type { Api } from '../shared/api';

export function useDevMode(api: Api): [on: boolean, set: (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    // 구독을 먼저 해서 get 응답과 변경 알림 사이의 변경을 놓치지 않는다. 알림이 먼저 왔으면 get 응답으로 덮지 않는다
    let changed = false;
    const off = api.devMode.onChanged((v) => {
      changed = true;
      setOn(v);
    });
    void api.devMode.get().then((v) => {
      if (alive && !changed) setOn(v);
    });
    return () => {
      alive = false;
      off();
    };
  }, [api]);
  // 낙관적 갱신 없음: 화면 값은 응답과 devMode:changed로만 정한다 (SPEC 8.3)
  const set = (next: boolean) => {
    void api.devMode.set?.(next).then(setOn);
  };
  return [on, set];
}
