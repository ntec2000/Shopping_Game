import type { GameCtx } from './kit.ts';

/** 한 판이 끝나거나 화면을 떠나면 늦은 결과·소리를 버리고 자원을 한 번만 정리한다. */
export function gameSession(stage: HTMLElement, end: GameCtx['end'], sfx: GameCtx['sfx']) {
  let active = true, ended = false;
  const cleanups: (() => void)[] = [];
  const clean = (f: () => void) => { try { f(); } catch { /* 다른 자원도 끝까지 정리한다 */ } };
  const dispose = () => {
    if (!active) return;
    active = false;
    for (const f of cleanups.splice(0)) clean(f);
  };
  const ctx: GameCtx = {
    stage,
    onDispose: (f) => { if (active) cleanups.push(f); else clean(f); },
    sfx: (...args) => { if (active && !ended) sfx(...args); },
    // 3D가 지금 그리는 프레임을 마친 뒤 렌더러를 닫는다.
    end: (...args) => { if (active && !ended) { ended = true; queueMicrotask(dispose); end(...args); } },
  };
  return { ctx, dispose };
}
