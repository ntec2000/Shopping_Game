/** 톡 관리자(talk-api/my-admin.php). 총관리자는 서버 PC에서 정하고, 여기서 다른 사람을 관리자로 지정하고 해제한다. 권한은 늘 서버가 확인한다 */
import '../guard.css';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { actBtn, shortId, talkPage } from '../talk/session.ts';
import { askNicks, findId } from '../talk/nick.ts';
import { REASONS } from '../talk/room-tools.ts';
import type { MatrixClient } from '../talk/matrix.ts';

type Role = 'owner' | 'admin' | null;
interface View { role: Role; admins: { user: string | null; role: 'owner' | 'admin' }[]; log: { at: number; by: string; do: string; user: string }[] }
interface Status { server: Record<'users' | 'rooms' | 'mediaMb', number | null>; reports: { at: string | null; reporter: string | null; sender?: string | null; reason: string | null }[] | null }
const ROLE = { owner: '총관리자', admin: '관리자' }, DID: Record<string, string> = { owner: '총관리자로 정함', add: '관리자로 지정', remove: '관리자 해제', suspend: '이용 정지', lift: '정지 풀기', release: '이름·전화번호 중복 풀기' };

async function ask<T>(c: MatrixClient, q: Record<string, unknown>): Promise<T> {
  const r = await fetch('/talk-api/my-admin.php', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.session.token}` }, body: JSON.stringify(q), signal: AbortSignal.timeout(30000) });
  const v = await r.json().catch(() => null) as T & { message?: unknown } | null;
  if (!r.ok || !v) throw new Error(typeof v?.message === 'string' ? tr(v.message) : '관리자 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.');
  return v;
}
/** 서버가 준 "[scam] 모임 이름 (목록에서 내림)"의 코드를 말로 바꾼다 */
const why = (s: string | null) => s ? s.replace(/^\[(\w+)\]/, (all, k) => { const r = REASONS.find(([x]) => x === k); return r ? `[${tr(r[1])}]` : all; }).replace(/\(목록에서 내림\)$/, () => `(${tr('목록에서 내림')})`) : '-';
export const myRole = (c: MatrixClient): Promise<Role> => ask<{ role: Role }>(c, { do: 'me' }).then((x) => x.role, () => null);

export function talkAdminPage(): Page {
  let box: HTMLElement | null = null;
  const build = (c: MatrixClient) => {
    const me = c.session.userId, id = (u: string | null) => u ? shortId(u, me) : '-', when = (at: number | string) => new Date(at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
    const root = h('div', { class: 'gd-page' }), list = h('section', { class: 'sheet' }), log = h('section', { class: 'sheet' }), twins = h('section', { class: 'sheet' }), reports = h('section', { class: 'sheet' });
    const idInput = () => h('input', { class: 'inp', maxlength: 255, autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false' });
    const target = async (i: HTMLInputElement) => { const u = i.value.trim() ? await findId(c, i.value) : null; if (!u) throw new Error('아이디를 다시 확인해 주세요'); return u; };
    const sure = (t: string, u: string) => confirm(tr(t).replace('{0}', () => id(u)));
    const who = idInput(), stop = idInput();
    const change = async (d: 'add' | 'remove', u: string, done: string) => { draw(await ask<View>(c, { do: d, user: u })); who.value = ''; toast(done); };
    const limit = async (d: 'suspend' | 'lift', u: string) => {
      if (!sure(d === 'suspend' ? '{0}님의 이용을 멈출까요? 글을 보내거나 새 방에 들어갈 수 없게 돼요.' : '{0}님의 이용 정지를 풀까요?', u)) return;
      await ask(c, { do: d, user: u }); stop.value = ''; toast(d === 'suspend' ? '이용을 멈췄어요.' : '이용 정지를 풀었어요.'); draw(await ask<View>(c, { do: 'list' }));
    };
    const draw = (v: View) => {
      if (!v.role) { set(root, h('section', { class: 'sheet' }, h('h2', {}, '관리자'), h('p', {}, '관리자만 볼 수 있는 화면이에요.'))); return; }
      const owner = v.role === 'owner';
      set(list, h('h2', {}, '관리자'), h('ul', { class: 'gd-devices' }, ...v.admins.map((a) => h('li', { class: 'talk-admin__row' }, h('b', {}, raw(id(a.user))), h('small', {}, ROLE[a.role]),
        a.role === 'admin' && (owner || a.user === me) ? actBtn(a.user === me ? '그만두기' : '해제', 'btn--ghost btn--sm', async () => { if (sure('{0}님을 관리자에서 해제할까요?', a.user!)) await change('remove', a.user!, '관리자에서 해제했어요.'); }) : null))),
        ...(owner ? [h('label', { class: 'field' }, '관리자로 지정할 아이디', who), actBtn('관리자로 지정', 'btn--block', async () => { const u = await target(who); if (sure('{0}님을 관리자로 지정할까요? 신고를 보고 회원의 이용을 멈출 수 있게 돼요.', u)) await change('add', u, '관리자로 지정했어요.'); }), h('p', { class: 'muted' }, '관리자는 신고를 보고 회원의 이용을 멈출 수 있어요. 관리자를 지정하고 해제하는 일은 총관리자만 할 수 있어요.')] : []));
      set(log, h('h2', {}, '관리 기록'), v.log.length ? h('ul', { class: 'gd-devices' }, ...v.log.map((x) => h('li', {}, h('b', {}, DID[x.do] ?? raw(x.do)), h('small', {}, raw(`${x.by === 'server' ? tr('서버 PC') : id(x.by)} → ${id(x.user)} · ${when(x.at * 1000)}`))))) : h('p', { class: 'muted' }, '아직 기록이 없어요.'));
    };
    const drawReports = async () => {
      let s: Status; try { s = await ask<Status>(c, { do: 'status' }); } catch (e) { set(reports, h('h2', {}, '신고와 이용 정지'), h('p', { class: 'muted' }, (e as Error).message)); return; }
      await askNicks((s.reports ?? []).flatMap((x) => [x.sender, x.reporter]).filter((x): x is string => !!x));
      const n = (v: number | null) => v === null ? '-' : v.toLocaleString(locale());
      set(reports, h('h2', {}, '신고와 이용 정지'), h('p', {}, raw(tr('회원 {0}명, 대화방 {1}개, 파일 {2}MB').replace('{0}', n(s.server.users)).replace('{1}', n(s.server.rooms)).replace('{2}', n(s.server.mediaMb)))),
        s.reports === null ? h('p', { class: 'muted' }, '신고를 불러오지 못했어요.') : s.reports.length ? h('ul', { class: 'gd-devices' }, ...s.reports.map((r) => h('li', { class: 'talk-admin__row' }, h('b', {}, raw(why(r.reason))), h('small', {}, raw(`${r.sender ? `${tr('신고된 사람')} ${id(r.sender)} · ` : ''}${tr('신고한 사람')} ${id(r.reporter)}${r.at ? ` · ${when(r.at)}` : ''}`)),
          r.sender && r.sender !== me ? actBtn('이용 정지', 'btn--ghost btn--sm', () => limit('suspend', r.sender!)) : null))) : h('p', { class: 'muted' }, '들어온 신고가 없어요.'),
        h('label', { class: 'field' }, '회원 아이디', stop), h('div', { class: 'talk-admin__two' }, actBtn('이용 정지', 'btn--ghost', async () => limit('suspend', await target(stop))), actBtn('정지 풀기', 'btn--ghost', async () => limit('lift', await target(stop)))));
    };
    const name = h('input', { class: 'inp', maxlength: 40, autocomplete: 'off' }), phone = h('input', { class: 'inp', type: 'tel', maxlength: 20, autocomplete: 'off' });
    set(twins, h('h2', {}, '이름·전화번호 중복 풀기'), h('p', { class: 'muted' }, '본인인지 확인한 뒤에만 풀어 주세요. 풀면 그 이름과 전화번호로 새로 가입할 수 있어요.'), h('label', { class: 'field' }, '이름 (실명)', name), h('label', { class: 'field' }, '전화번호', phone),
      actBtn('중복 풀기', 'btn--ghost btn--block', async () => {
        if (!name.value.trim() || !phone.value.trim()) throw new Error('이름과 전화번호를 확인해 주세요.');
        if (!confirm(tr('이 이름과 전화번호의 중복을 풀까요?'))) return;
        const { user } = await ask<{ user: string }>(c, { do: 'release', name: name.value, phone: phone.value }); name.value = phone.value = ''; await askNicks([user]);
        toast(tr('풀었어요. 쓰고 있던 계정은 {0}예요.').replace('{0}', () => id(user))); draw(await ask<View>(c, { do: 'list' }));
      }));
    set(root, h('p', { class: 'muted' }, '불러오는 중'));
    void ask<View>(c, { do: 'list' }).then(async (v) => {
      await askNicks([...v.admins.map((a) => a.user), ...v.log.flatMap((x) => [x.by, x.user])].filter((x): x is string => !!x && x !== 'server'));
      set(root, list, reports, twins, log); draw(v); await drawReports();
    }).catch((e: Error) => set(root, h('section', { class: 'sheet' }, h('h2', {}, '관리자'), h('p', {}, e.message))));
    return root;
  };
  return talkPage('관리자', (c) => [box ??= build(c)]);
}
