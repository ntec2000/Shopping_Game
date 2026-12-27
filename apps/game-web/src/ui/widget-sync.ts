/** 고른 위젯을 회원마다 따로 두고, 계정에 못 올린 것은 될 때까지 다시 올린다. 못 올린 것은 바꾼 화면만 적어 다른 화면을 덮지 않는다 */
import { list, readPlan, SCREENS, type Plan, type Screen } from './widget-data.ts';

/** 회원이 정한 배치: 계정에 적힌 것이 기준이고, 없으면 이 기기 것 */
export function minePlan(account: unknown, local: string): Plan | null { return readPlan(account !== undefined ? account : parsed(local)); }
/** 아직 못 올린 바꿈: 바꾼 화면만. null은 '처음 배치로' */
export type Edit = Partial<Record<Screen, string[] | null>>;
const parsed = (s: string): unknown => { try { return JSON.parse(s || 'null'); } catch { return null; } };
export function readEdit(s: string): Edit {
  const o = (parsed(s) ?? {}) as Record<string, unknown>, out: Edit = {};
  for (const k of Object.keys(SCREENS) as Screen[]) { const l = o[k] === null ? null : list(o[k]); if (l !== undefined) out[k] = l; }
  return out;
}
/** 배치 위에 바꾼 화면만 얹는다 */
export function overlay(base: Plan | null, edit: Edit): Plan | null {
  const out: Plan = { ...base };
  for (const [k, l] of Object.entries(edit) as [Screen, string[] | null][]) { if (l) out[k] = l; else delete out[k]; }
  return Object.keys(out).length ? out : null;
}

/** 앞의 두 이름은 회원을 나누지 않던 때의 것. 처음 로그인한 주인에게 옮기고 지운다 */
const KEY = 'kkb-widgets', OLD_OWNER = 'kkb-widgets-dirty', DATA = 'com.kkakkabatalk.widgets';
type Account = { ready: boolean; session: { userId: string }; account: { get(k: string): unknown; has(k: string): boolean }; setAccount(k: string, v: object): Promise<unknown> };

export function widgetSync(get: (k: string) => string, put: (k: string, v: string) => void, client: () => Account | null | undefined, onFail: () => void) {
  let busy = false, tries = 0, wait: ReturnType<typeof setTimeout> | undefined;
  const at = (c = client()) => (c ? `${KEY}:${c.session.userId}` : KEY), unsent = (k: string) => `${k}:unsent`;
  const json = (v: object | null) => (v && Object.keys(v).length ? JSON.stringify(v) : '');
  const adopt = () => {
    const c = client(), owner = get(OLD_OWNER); if (!c || (owner && owner !== c.session.userId) || !(owner || get(KEY))) return;
    const k = at(c); if (!get(k) && !get(unsent(k))) put(owner ? unsent(k) : k, owner ? JSON.stringify(Object.fromEntries(Object.keys(SCREENS).map((s) => [s, readEdit(get(KEY))[s as Screen] ?? null]))) : get(KEY)); // 옛 화면은 배치를 통째로 적었다. 빠진 화면은 '처음 배치로'
    put(KEY, ''); put(OLD_OWNER, '');
  };
  const mine = (): Plan | null => { adopt(); const k = at(); return overlay(minePlan(client()?.account.get(DATA), get(k)), readEdit(get(unsent(k)))); };
  const upload = () => {
    const c = client(); if (!c?.ready || busy) return;
    const k = at(c), sent = readEdit(get(unsent(k))), plan = overlay(minePlan(c.account.get(DATA), get(k)), sent); busy = true;
    void c.setAccount(DATA, plan ?? {}).then(
      () => { // 올리는 동안 또 바꾼 화면만 남긴다
        busy = false; tries = 0; put(k, json(plan));
        const left = Object.fromEntries(Object.entries(readEdit(get(unsent(k)))).filter(([s, l]) => JSON.stringify(l) !== JSON.stringify(sent[s as Screen]))) as Edit;
        put(unsent(k), json(left)); if (get(unsent(at()))) upload();
      },
      () => { busy = false; if (!tries) onFail(); wait = setTimeout(() => { wait = undefined; lift(); }, 30_000 * 2 ** Math.min(tries++, 4)); });
  };
  /** 못 올린 것과 전에 이 기기에만 저장한 것을 올린다. 실패한 뒤에는 쉬었다가(30초부터 8분까지) 저절로 다시 */
  const lift = () => { adopt(); const c = client(), k = at(c); if (c?.ready && !wait && (get(unsent(k)) || (!c.account.has(DATA) && get(k)))) upload(); };
  /** 화면 하나를 바꾼다. null이면 처음 배치로 */
  const keep = (screen: Screen, l: string[] | null) => {
    adopt(); const k = at();
    if (client()) put(unsent(k), json({ ...readEdit(get(unsent(k))), [screen]: l })); else put(k, json(overlay(minePlan(undefined, get(k)), { [screen]: l })));
    clearTimeout(wait); wait = undefined; tries = 0; upload();
  };
  return { mine, lift, keep };
}
