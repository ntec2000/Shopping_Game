/**
 * 휴대폰의 뒤로 가기. 떠 있는 창(설정, 사진, 게임, 통화)이 있으면 앱을 끄거나 화면을 옮기지 않고 그 창부터 닫는다.
 * 창을 열 때 같은 주소로 기록을 하나 더 쌓고(state.kkb = 겹친 창 수), 뒤로 가면 그 수에 맞춰 위에서부터 닫는다.
 * X로 닫은 창의 기록은 남겨 두었다가 뒤로 갈 때 그냥 지나친다(닫자마자 다른 화면으로 옮기는 곳이 많아, 그때 되돌리면 새 화면이 취소된다).
 */
interface Layer { close: () => void; hold: boolean }
const layers: Layer[] = [], EXIT = -1;
const depth = (): number | undefined => { const n = (history.state as { kkb?: unknown } | null)?.kkb; return typeof n === 'number' ? n : undefined; };
let cur = 0, href = '', on = false, leave: (() => void) | null = null, timer: ReturnType<typeof setTimeout> | undefined;
const push = (n: number, url?: string) => { history.pushState({ kkb: n }, '', url); cur = n; href = location.href; };

function listen() {
  if (on || typeof history === 'undefined' || typeof addEventListener !== 'function') return;
  on = true; cur = Math.max(0, depth() ?? 0); href = location.href;
  addEventListener('popstate', () => {
    const was = cur, d = depth(), same = location.href === href, n = Math.max(0, d ?? 0); cur = n; href = location.href;
    if (layers.length > n && (same || d !== undefined)) {
      if (same && layers.at(-1)!.hold) { push(layers.length); return; } // 꼭 답해야 하는 창은 그대로 둔다
      while (layers.length > n) layers.pop()!.close();
      if (d === EXIT) push(0);
    } else if (d === EXIT) {
      leave?.(); clearTimeout(timer);
      timer = setTimeout(() => { if (depth() === EXIT) push(0); }, 2500);
    } else if (same && d !== undefined && was > n) history.back(); // 이미 닫은 창의 기록
  });
  addEventListener('hashchange', () => { if (!history.state) history.replaceState({ kkb: 0 }, ''); cur = Math.max(0, depth() ?? 0); href = location.href; });
}

/** 떠 있는 창을 알린다. 돌려받은 함수는 창이 닫힐 때 부른다 */
export function holdBack(close: () => void, closable = true): () => void {
  listen(); if (!on) return () => {};
  const me: Layer = { close, hold: !closable }; layers.push(me);
  if ((depth() ?? 0) < layers.length) push(layers.length);
  return () => { const i = layers.indexOf(me); if (i >= 0) layers.splice(i, 1); };
}

/** 앱을 열 때 한 번: 알림이나 바로 가기로 안쪽 화면을 바로 열어도 뒤에 첫 화면이 있고, 첫 화면에서는 한 번 더 눌러야 닫힌다 */
export function startBack(onExit: () => void) {
  leave = onExit; listen(); if (!on || depth() !== undefined) return; // 새로 고침이면 기록이 이미 있다
  const want = location.hash;
  history.replaceState({ kkb: EXIT }, '', '#/'); push(0, '#/');
  if (want && want !== '#/' && want !== '#') push(0, want);
}
