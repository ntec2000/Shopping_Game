/**
 * 내가 정한 아이디(talk-api/my-id.php). 톡 서버의 원래 아이디는 바꿀 수 없어, 보이는 이름만 새 아이디로 바꾸고 안에서는 원래 아이디를 쓴다.
 * 서버에 아직 없거나 받지 못하면 원래 아이디를 그대로 보여 준다.
 */
import { acts, h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { autoName, social } from '../ui/access-gate.ts';
import { fullId, type MatrixClient } from './matrix.ts';
import { actBtn, client, paint, shortId } from './session.ts';
import { INFO, readInfo } from './terms.ts';

export const isNick = (x: string) => /^[a-z][a-z0-9_]{3,19}$/.test(x);
const RULE = '영어 소문자로 시작하고, 영어 소문자·숫자·밑줄(_)로 4~20자를 적어 주세요.', AUTO = 'kakao_, naver_, google_로 시작하는 아이디는 쓸 수 없어요.';
/** 아이디 칸 바로 아래에 보이는 보기. 이름의 이니셜에 숫자를 붙인다(안내만 하고 칸을 채우지는 않는다) */
const example = () => h('p', { class: 'muted' }, '예: 홍길동 → 이니셜과 숫자로 hgd1234');
const nicks = new Map<string, string | null>(), want = new Set<string>(); let timer = 0; // null: 정한 아이디가 없다
async function ask<T>(q: Record<string, unknown>, token = ''): Promise<T | null> {
  const r = await fetch('/talk-api/my-id.php', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(q), signal: AbortSignal.timeout(15000) });
  if (r.status === 404) { const x = await r.json().catch(() => null) as { code?: unknown } | null; if (x?.code === 'NOT_FOUND' && 'find' in q) throw Object.assign(new Error('없는 아이디예요.'), { status: 404 }); return null; } // 서버가 없는 아이디라고 답했다 / 아이디 서버가 아직 없다
  const v = await r.json().catch(() => null) as T & { message?: unknown; code?: unknown } | null;
  if (!r.ok || !v) throw Object.assign(new Error(typeof v?.message === 'string' ? tr(v.message.replace(/(\d+)(?=일 남았어요)/, '{0}')).replace('{0}', () => /(\d+)일 남았어요/.exec(String(v.message))?.[1] ?? '') : '아이디 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.'), { code: v?.code });
  return v;
}
/** 로그인한 사람으로 아이디 서버에 묻는다. 서버에 아직 없으면 null */
export const myId = <T,>(c: MatrixClient, q: Record<string, unknown>) => ask<T>(q, c.session.token);
/** 아는 아이디를 주고, 모르면 모아서 한 번에 물어본 뒤 다시 그린다 */
export function nickOf(id: string): string | null {
  if (!nicks.has(id)) { want.add(id); timer ||= window.setTimeout(() => void askNicks([]), 60); }
  return nicks.get(id) ?? null;
}
export async function askNicks(ids: string[]): Promise<void> {
  clearTimeout(timer); timer = 0;
  const c = client, list = [...new Set([...want, ...ids.filter((x) => !nicks.has(x))])].slice(0, 200); if (!c || !list.length) return;
  list.forEach((x) => { want.delete(x); nicks.set(x, null); }); // 실패해도 되풀이해 묻지 않는다: 다시 열면 새로 묻는다
  const got = (await ask<{ names?: Record<string, unknown> }>({ names: list }, c.session.token).catch(() => null))?.names ?? {};
  if (client !== c) return;
  for (const [id, v] of Object.entries(got)) if (typeof v === 'string' && isNick(v)) nicks.set(id, v);
  if (Object.keys(got).length) paint();
  if (want.size) await askNicks([]);
}
export const forgetNicks = () => { nicks.clear(); want.clear(); };

const bare = (input: string) => { const v = input.trim().toLowerCase(); return v.includes(':') ? v : v.replace(/^@/, ''); };
/** 사람이 적은 아이디 → 원래 아이디. 새 아이디를 먼저 찾고, 없으면 원래 아이디로 본다 */
export async function findId(c: MatrixClient, input: string): Promise<string | null> {
  const v = bare(input); let gone = false;
  const hit = isNick(v) ? (await ask<{ user?: unknown }>({ find: v }, c.session.token).catch((e: unknown) => { gone = (e as { status?: number })?.status === 404; return null; }))?.user : null;
  if (gone || /^@?(kakao|naver|google)_/.test(v)) return null; // 서버가 없다고 했거나 간편 로그인 번호: 없는 아이디
  if (typeof hit !== 'string') return fullId(v, c.session.userId);
  nicks.set(hit, v); return hit;
}
export async function setNick(c: MatrixClient, v: string): Promise<void> {
  const r = await ask<{ handle: string | null }>({ set: v }, c.session.token); if (!r) throw new Error('아직 아이디를 바꿀 수 없어요. 서버 준비가 끝나면 쓸 수 있어요.');
  nicks.set(c.session.userId, r.handle); paint();
}
/** 탈퇴할 때 아이디를 놓는다. 놓기 전 아이디를 돌려준다(탈퇴가 안 되면 되찾게) */
export async function dropNick(c: MatrixClient): Promise<string | null> {
  await askNicks([c.session.userId]); const old = nicks.get(c.session.userId) ?? null;
  await ask({ drop: true }, c.session.token);
  return old;
}

/** 이름과 전화번호를 내 것으로 적는다. birth를 주면 서버가 관리자가 정한 가입 항목과 만 14세를 확인한다(생년월일은 저장하지 않는다). 다른 계정이 쓰고 있으면 code가 DUPLICATE인 오류. 서버에 아직 없으면(404) 그냥 지나간다 */
export const claimPerson = (c: MatrixClient, name: string, phone: string, first = false, birth?: string) => ask({ person: { name, phone, first, ...(birth === undefined ? {} : { birth }) } }, c.session.token);
/** 중복 확인이 생기기 전에 가입한 사람도 앱을 열 때 적어 둔다. 먼저 적은 계정이 있어도 쓰던 계정은 막지 않는다. 이때 온 정보는 옛것일 수 있어 적어 둔 것이 없을 때만 적는다(first) */
export function keepPerson(c: MatrixClient) {
  const go = () => {
    if (client === c && !c.ready) return;
    removeEventListener('kkb-talk', go); if (client !== c) return;
    const v = readInfo(c.account.get(INFO)); if (v.name && v.phone) void claimPerson(c, v.name, v.phone, true).catch(() => {});
  };
  addEventListener('kkb-talk', go);
}

/** 가입하거나 이름을 정할 때 함께 적는 아이디 칸. 간편 로그인인데 아직 정하지 않았으면 처음부터 빈칸을 보인다(자동으로 붙은 아이디는 보이지 않는다). 이미 정했으면 그 아이디를 보여 준다 */
export function idField(c: MatrixClient): { el: HTMLElement; save(): Promise<void> } {
  const me = c.session.userId, el = h('div', {}); let input: HTMLInputElement | null = null;
  if (!social(me) || nicks.get(me)) set(el, myIdRow(c));
  else {
    input = h('input', { class: 'inp', maxlength: 20, autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false' });
    set(el, h('label', { class: 'field' }, '내가 쓸 아이디', input), example(), h('p', { class: 'muted' }, RULE), actBtn('중복 확인', 'btn--ghost btn--block', async () => { await ask({ can: read() }, c.session.token); toast('쓸 수 있는 아이디예요.'); }));
  }
  const load = async () => {
    if (!input) return;
    const x = await ask<{ names?: Record<string, string> }>({ names: [me] }, c.session.token);
    if (x && !x.names?.[me]) return;
    input = null; if (x) set(el, myIdRow(c)); else set(el); // 이미 정했다 / 서버에 아이디 바꾸기가 아직 없어 물을 것이 없다
  };
  let ready = load(); ready.catch(() => {});
  const read = () => { const v = bare(input!.value); if (!isNick(v)) throw new Error(RULE); if (autoName(v)) throw new Error(AUTO); return v; };
  return { el, save: async () => { await ready.catch(() => (ready = load())); if (input) await setNick(c, read()); } };
}
/** 내 아이디와 바꾸기 단추 */
export function myIdRow(c: MatrixClient): HTMLElement {
  const me = c.session.userId, now = h('b', {}), draw = () => set(now, raw(shortId(me, me)));
  draw(); void askNicks([me]).then(draw);
  return h('div', { class: 'wel-check' }, h('span', { class: 'talk-row__t' }, h('small', {}, '내 아이디'), now), actBtn('아이디 바꾸기', 'btn--ghost btn--sm', async () => openMyId(c, draw)));
}
export function openMyId(c: MatrixClient, done: () => void = () => {}) {
  const me = c.session.userId, own = me.slice(1, me.indexOf(':'));
  const input = h('input', { class: 'inp', maxlength: 20, autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', value: nicks.get(me) ?? '' });
  const put = async (v: string) => { await setNick(c, v); done(); m.close(); toast(tr('아이디를 바꿨어요. 새 아이디는 {0}예요.').replace('{0}', () => shortId(me, me))); };
  const read = () => { const v = bare(input.value); if (v !== own && !isNick(v)) throw new Error(RULE); if (autoName(v)) throw new Error(AUTO); return v; };
  const save = actBtn('바꾸기', 'btn--block', async () => put(read()));
  const same = actBtn('중복 확인', 'btn--ghost btn--block', async () => { if (!await ask({ can: read() }, c.session.token)) throw new Error('아직 아이디를 바꿀 수 없어요. 서버 준비가 끝나면 쓸 수 있어요.'); toast('쓸 수 있는 아이디예요.'); });
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '아이디 바꾸기'), h('label', { class: 'field' }, '새 아이디', input), example(), h('p', { class: 'muted' }, RULE), same,
    h('p', { class: 'muted' }, '대화, 친구, 포인트는 그대로예요. 한 번 바꾸면 7일 뒤에 다시 바꿀 수 있고, 전에 쓰던 아이디는 30일 동안 다른 사람이 쓸 수 없어요.'),
    acts(save, nicks.get(me) && !social(me) ? actBtn('처음 아이디로 되돌리기', 'btn--ghost btn--block', () => put(own)) : null)), { label: '아이디 바꾸기' });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) save.click(); });
}
