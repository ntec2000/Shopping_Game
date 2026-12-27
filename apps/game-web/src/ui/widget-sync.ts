/** 고른 위젯을 회원마다 따로 두고, 계정에 못 올린 것은 될 때까지 다시 올린다 */
import { minePlan, type Plan } from './widget-data.ts';

/** 앞의 두 이름은 회원을 나누지 않던 때의 것. 처음 로그인한 주인에게 옮기고 지운다 */
const KEY = 'kkb-widgets', OLD_OWNER = 'kkb-widgets-dirty', DATA = 'com.kkakkabatalk.widgets';
type Account = { ready: boolean; session: { userId: string }; account: { get(k: string): unknown; has(k: string): boolean }; setAccount(k: string, v: object): Promise<unknown> };

export function widgetSync(get: (k: string) => string, put: (k: string, v: string) => void, client: () => Account | null | undefined, onFail: () => void) {
  let busy = false, tries = 0, wait: ReturnType<typeof setTimeout> | undefined;
  const at = (c = client()) => (c ? `${KEY}:${c.session.userId}` : KEY), unsent = (k: string) => `${k}:unsent`;
  const adopt = () => {
    const c = client(), owner = get(OLD_OWNER); if (!c || (owner && owner !== c.session.userId) || !(owner || get(KEY))) return;
    const k = at(c); if (!get(k) && !get(unsent(k))) { put(k, get(KEY)); if (owner) put(unsent(k), '1'); }
    put(KEY, ''); put(OLD_OWNER, '');
  };
  const mine = (): Plan | null => { adopt(); const k = at(); return minePlan(client()?.account.get(DATA), get(k), !!client() && !!get(unsent(k))); };
  const upload = () => {
    const c = client(); if (!c?.ready || busy) return;
    const k = at(c), sent = get(k); busy = true;
    void c.setAccount(DATA, minePlan(undefined, sent) ?? {}).then(
      () => { busy = false; tries = 0; if (get(k) === sent) put(unsent(k), ''); if (get(unsent(at()))) upload(); },
      () => { busy = false; if (!tries) onFail(); wait = setTimeout(() => { wait = undefined; lift(); }, 30_000 * 2 ** Math.min(tries++, 4)); });
  };
  /** 못 올린 것과 전에 이 기기에만 저장한 것을 올린다. 실패한 뒤에는 쉬었다가(30초부터 8분까지) 저절로 다시 */
  const lift = () => { adopt(); const c = client(), k = at(c); if (c?.ready && !wait && (get(unsent(k)) || (!c.account.has(DATA) && get(k)))) upload(); };
  const keep = (plan: Plan) => { adopt(); const k = at(); put(k, Object.keys(plan).length ? JSON.stringify(plan) : ''); if (client()) put(unsent(k), '1'); clearTimeout(wait); wait = undefined; tries = 0; upload(); };
  return { mine, lift, keep };
}
