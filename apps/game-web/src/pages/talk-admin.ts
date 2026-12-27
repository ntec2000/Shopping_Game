/** 총괄 관리자(talk-api/my-admin.php): 현황, 회원, 신고, 가게, 공지, 정책, 관리자. 총관리자는 서버 PC에서 정한다. 권한은 늘 서버가 확인한다 */
import { bcell, bfacts, brow, btable } from '../ui/board-row.ts';
import { insight } from './insight.ts';
import { membershipAdmin } from './membership.ts';
import { pointsSheet } from './admin-points.ts';
import { videosSheet } from './admin-videos.ts';
import '../shops.css';
import '../guard.css';
import { acts, fmtNum, h, locale, raw, set, toast, tr, type Child } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { openModal } from '../ui/modal.ts';
import { icon } from '../ui/icons.ts';
import { api } from '../api/index.ts';
import type { Shop } from '../mall/product.ts';
import { ORDER_STATUS } from './orders.ts';
import { actBtn, avatar, dataUrl, jpegBlob, roomHref, shortId, time, talkPage } from '../talk/session.ts';
import { askNicks, findId } from '../talk/nick.ts';
import { REASONS } from '../talk/room-tools.ts';
import { asker, deskRooms, deskState, STATES } from '../talk/desk-chat.ts';
import { deskInfo, readSupport, FEES, readPolicy, WORDS, wordsOf, type Notice } from '../talk/desk.ts';
import { isChat, type MatrixClient } from '../talk/matrix.ts';
import { codeBox } from '../talk/invite.ts';
import { featureOn, setTalkOnly } from '../ui/features.ts';
import { confirmAction } from './club.ts';
import { KIND, noticeList } from './notices.ts';
import { shrinkKeep } from '../ui/image.ts';
import { WEEK } from './shops.ts';
import { helpOrder, helpWhen } from './help.ts';
import { KINDS, type Help } from '../talk/care.ts';
import { CHANNELS, FEE_OF, monthOf, type Channel, type Share } from '../talk/app/shop-center.ts';
import { memberSheets } from './admin-members.ts';
import { crumbs } from '../ui/crumbs.ts';
import { sure } from '../ui/sure.ts';

const icNext = icon('M9 5l7 7-7 7');
type Role = 'owner' | 'admin' | null;
interface View { /** 아이디·이름 안내 알림 설정. 옛 서버에는 없다 */ nudge?: { auto: boolean; days: number }; role: Role; /** 2단계 인증을 켰는지. 옛 서버는 주지 않는다 */ two?: boolean; admins: { user: string | null; role: 'owner' | 'admin' }[]; log: { at: number; by: string; do: string; user: string; what?: string }[] }
type State = 'open' | 'hold' | 'done';
interface Report { key: string; state: State; at: string | null; roomId: string | null; reporter: string | null; sender?: string | null; reason: string | null }
interface Status { server: Record<'users' | 'rooms' | 'mediaMb', number | null>; reports: Report[] | null; week: number[] | null; today: number | null; aiToday: number | null; shopsWaiting: number; helpsWaiting: number; tips: Record<'show' | 'pick' | 'ai' | 'link', number>; policy: unknown }
interface Sale { room: string; owner: string; name: string; wait: number; at: number; months: Record<string, Share> }
type Ask = Help & { user: string };
interface Members { total: number; next: number | null; users: { /** 아직 정하지 않은 것. 옛 서버에는 없다 */ lacks?: ('id' | 'name')[]; nudged?: number | null; user: string; name: string; at: number | null; seen: number | null; stopped: boolean; wait?: boolean; role: Role | 'server' }[] }
interface Rooms { count: Record<'one' | 'group' | 'club' | 'shop', number>; locked: number; shops: { room: string; name: string; owner: string | null; fans: number; state: 'ok' | 'hold' | 'wait' }[] }
type Tab = 'home' | 'stats' | 'members' | 'ads' | 'coupons' | 'shops' | 'gifts' | 'ai' | 'sales' | 'policy' | 'widgets' | 'company' | 'values' | 'desk' | 'helps' | 'fraud' | 'admins';
const TABS: [Tab, string][] = [['home', '대시보드'], ['stats', '통계 · 월정액'], ['members', '회원 · 채팅방 관리'], ['ads', '광고 · 리워드 관리'], ['coupons', '할인권 교환'], ['shops', '배달 · 택배 · 판매자'], ['gifts', '선물하기 관리'], ['ai', 'AI 조언 · 여행 예약'], ['sales', '정산 · 수수료 설정'], ['policy', '공지 · 정책 설정'], ['widgets', '화면 위젯'], ['company', '회사 · 가입 설정'], ['values', '모든 설정'], ['desk', '상담 톡'], ['helps', '도움 요청'], ['fraud', '사기 신고'], ['admins', '관리자']];
const ROLE = { owner: '총관리자', admin: '관리자', server: '톡 서버 관리용' }, REPORT: Record<State, string> = { open: '처리 대기', hold: '보류', done: '처리 완료' }, SHOPS = { ok: '정상', hold: '보류', wait: '승인 대기' }, ROOMS = { one: '1:1과 나만의 방', group: '단톡방', club: '모임', shop: '가게' };
const DID: Record<string, string> = { owner: '총관리자로 정함', '2fa-on': '2단계 인증 켬', '2fa-off': '2단계 인증 끔', add: '관리자로 지정', remove: '관리자 해제', suspend: '이용 정지', lift: '정지 풀기', person: '회원 신상 봄 (가린 값)', nudge: '아이디·이름 안내 알림', 'nudge-all': '안내 알림 모두에게', 'nudge-set': '안내 알림 설정 바꿈', 'person-open': '회원 신상 펼쳐 봄', admit: '가입 허락', release: '이름·전화번호 중복 풀기', widgets: '화면 위젯 바꿈', company: '회사 정보 바꿈', signup: '가입 항목 바꿈', limits: 'AI 한도 바꿈', support: '상담 톡 설정 바꿈', notice: '공지 올림', 'notice-del': '공지 지움', 'report-open': '신고를 대기로 되돌림', 'report-hold': '신고 보류', 'report-done': '신고 처리 완료', 'shop-ok': '가게 정상', 'shop-hold': '가게 보류', policy: '정책 바꿈', 'help-done': '도움 요청에 답함', 'help-open': '도움 요청을 대기로 되돌림' };

/** 관리 메뉴 묶음. 첫 화면과 '관리 메뉴' 창에서 같은 목록을 쓴다 */
const GROUPS: [string, Tab[]][] = [['회원과 안전', ['members', 'desk', 'helps', 'fraud', 'admins']], ['포인트와 통계', ['ads', 'coupons', 'stats']], ['가게와 거래', ['shops', 'gifts', 'sales']], ['화면과 알림', ['policy', 'widgets', 'ai']], ['앱 전체 설정', ['company', 'values']]];

class NeedCode extends Error {}
async function ask<T>(c: MatrixClient, q: Record<string, unknown>): Promise<T> {
  const r = await fetch('/talk-api/my-admin.php', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.session.token}` }, body: JSON.stringify(q), signal: AbortSignal.timeout(30000) });
  const v = await r.json().catch(() => null) as T & { message?: unknown; code?: unknown } | null;
  if (v?.code === 'NEED_CODE') throw new NeedCode();
  if (!r.ok || !v) throw Object.assign(new Error(typeof v?.message === 'string' ? tr(v.message) : '관리자 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.'), { code: v?.code });
  return v;
}
/** 서버가 준 "[scam] 모임 이름 (목록에서 내림)"의 코드를 말로 바꾼다 */
const why = (s: string | null) => s ? s.replace(/^\[(\w+)\]/, (all, k) => { const r = REASONS.find(([x]) => x === k); return r ? `[${tr(r[1])}]` : all; }).replace(/\(목록에서 내림\)$/, () => `(${tr('목록에서 내림')})`) : '-';
export const myRole = (c: MatrixClient): Promise<Role> => ask<{ role: Role }>(c, { do: 'me' }).then((x) => x.role, () => null);

export function talkAdminPage(): Page {
  let box: HTMLElement | null = null;
  const build = (c: MatrixClient) => {
    const me = c.session.userId, id = (u: string | null) => u ? shortId(u, me) : '-', when = (at: number | string) => new Date(at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }), num = (v: number | null) => v === null ? '-' : v.toLocaleString(locale());
    const root = h('div', { class: 'gd-page club adm' }), head = h('div', { class: 'am-head' }), body = h('div', { class: 'gd-page adm', style: 'padding:0' });
    let view: View, st: Status, tab: Tab = 'home', turn = 0, show: State = 'open';
    const sheet = (title: string, ...x: Child[]) => h('section', { class: 'sheet' }, h('h2', {}, title), ...x), note = (t: string) => h('p', { class: 'muted' }, t);
    const pills = <K extends string>(label: string, list: readonly (readonly [K, string, number?])[], now: K, pick: (k: K) => void) => h('div', { class: 'pc-pills', role: 'group', 'aria-label': label }, ...list.map(([k, t, n]) => h('button', { type: 'button', 'aria-pressed': String(k === now), onclick: () => pick(k) }, h('span', {}, t), n ? raw(` ${n}`) : null)));
    const tag = (t: string, s: string) => h('span', { class: 'adm-tag', 'data-s': s }, t);
    const open = () => (st.reports ?? []).filter((r) => r.state === 'open').length, owner = () => view.role === 'owner';
    /** 포인트와 설정을 바꿀 때 쓰는 2단계 인증 표(한 번만) */
    const setTicket = async () => { try { return (await ask<{ ticket: string }>(c, { do: 'shopdoc-ticket', doc: 'settings', act: 'save' })).ticket; } catch (e) { throw e instanceof NeedCode ? new Error('관리자 화면을 다시 열어 2단계 인증 숫자를 넣어 주세요.') : e; } };
    const idInput = () => h('input', { class: 'inp', maxlength: 255, autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false' });
    const target = async (i: HTMLInputElement) => { const u = i.value.trim() ? await findId(c, i.value) : null; if (!u) throw new Error('아이디를 다시 확인해 주세요'); return u; };
    const really = (t: string, u: string) => sure(tr(t).replace('{0}', () => id(u)));
    const limit = async (d: 'suspend' | 'lift', u: string) => {
      if (!await really(d === 'suspend' ? '{0}님의 이용을 멈출까요? 글을 보내거나 새 방에 들어갈 수 없게 돼요.' : '{0}님의 이용 정지를 풀까요?', u)) return false;
      await ask(c, { do: d, user: u }); toast(d === 'suspend' ? '이용을 멈췄어요.' : '이용 정지를 풀었어요.'); return true;
    };
    const load = async () => { [view, st] = await Promise.all([ask<View>(c, { do: 'list' }), ask<Status>(c, { do: 'status' })]); await askNicks([...view.admins.map((a) => a.user), ...view.log.flatMap((x) => [x.by, x.user]), ...(st.reports ?? []).flatMap((x) => [x.sender, x.reporter])].filter((x): x is string => !!x && x.startsWith('@'))); };
    const again = async () => { await load(); await draw(); };
    const to = (k: Tab) => () => { tab = k; void draw(); };

    /** 회원 상세는 2단계 인증을 맞힌 관리자만. 열어 본 기록은 서버가 남긴다 */
    const openMember = async (u: string, done?: () => void) => (await import('./member-detail.ts')).openMember({ me, photo: async (x) => (await c.profile(x)).avatar,
      ask: async (q) => { try { return await ask(c, q); } catch (e) { throw e instanceof NeedCode ? new Error('관리자 화면을 다시 열어 2단계 인증 숫자를 넣어 주세요.') : e; } } }, u, done);
    const tile = (k: string, v: number | null, unit = '') => h('div', { class: 'sc-kpi' }, h('span', {}, k), h('b', {}, raw(`${num(v)}${unit}`)));
    const tips = () => sheet('답장 조언 (최근 7일)', h('div', { class: 'sc-kpis' }, tile('보여 준 횟수', st.tips.show), tile('문구를 고른 횟수', st.tips.pick), tile('AI에게 부탁한 횟수', st.tips.ai), tile('바로 가기를 누른 횟수', st.tips.link)), note('누가 썼는지는 남기지 않고 횟수만 세요.'));
    /** 상담 계정으로 들어와 있을 때만 상담 방이 보인다. 다른 관리자는 내용을 볼 수 없다 */
    const support = () => readSupport((st.policy as { support?: unknown } | null)?.support), asks = () => deskRooms(c, support());
    const waits = (k: Tab) => k === 'desk' ? asks().filter((r) => deskState(r) === 'wait').length : k === 'members' ? open() : k === 'helps' ? st.helpsWaiting : k === 'shops' ? st.shopsWaiting : 0;
    const menu = (picked?: () => void) => GROUPS.map(([t, ks]) => h('section', { class: 'sheet am' }, h('h2', {}, t), h('ul', { class: 'am-list' }, ...ks.map((k) => h('li', {}, h('button', { type: 'button', ...(k === tab ? { 'aria-current': 'page' } : {}), onclick: () => { picked?.(); to(k)(); } }, h('span', {}, TABS.find(([x]) => x === k)![1]), waits(k) ? h('b', { class: 'am-n' }, raw(num(waits(k)))) : null, icNext()))))));
    const home = () => {
      const p = readPolicy(st.policy), week = st.week, top = Math.max(1, ...(week ?? [])), today = new Date(Date.now() + 9 * 3_600_000).getUTCDay(), kpi = (k: string, v: number | null, unit = '') => h('div', { class: 'sc-kpi' }, h('span', {}, k), h('b', {}, raw(`${num(v)}${unit}`)));
      const todo = ([['처리할 신고', open(), 'members'], ['답할 상담 톡', waits('desk'), 'desk'], ['답할 도움 요청', st.helpsWaiting, 'helps'], ['승인을 기다리는 가게', st.shopsWaiting, 'shops']] as const).filter(([, n]) => n);
      return [sheet('처리할 일', ...(todo.length ? [h('ul', { class: 'am-list' }, ...todo.map(([t, n, k]) => h('li', {}, h('button', { type: 'button', onclick: to(k) }, h('span', {}, t), h('b', { class: 'am-n' }, raw(num(n))), icNext()))))] : [note('지금 처리할 일이 없어요.')])),
        h('div', { class: 'sc-kpis' }, kpi('전체 회원', st.server.users), kpi('오늘 쓴 사람', st.today), kpi('대화방', st.server.rooms), kpi('오늘 AI 사용', p.ai ? st.aiToday : 0), kpi('올린 파일', st.server.mediaMb, 'MB'), kpi('들어온 신고', st.reports?.length ?? null)),
        sheet('최근 7일 새 회원', week ? h('ol', { class: 'sc-bars' }, ...week.map((n, i) => h('li', { 'data-now': i === 6 ? '1' : undefined }, h('small', {}, raw(num(n))), h('i', { 'aria-hidden': 'true', style: `height:${Math.max(2, n / top * 96)}px` }), h('span', {}, i === 6 ? '오늘' : WEEK[(today + 1 + i) % 7]!)))) : note('숫자를 불러오지 못했어요.')),
        ...menu(),
        note('주문, 배달, 선물, 예약은 손님과 가게의 대화 안에만 있어서 관리자도 볼 수 없어요. 문제가 생긴 주문은 도움 요청으로 들어와요.')];
    };
    /** 아이디나 이름을 정하지 않은 회원에게 보내는 안내 알림. 그 회원이 앱을 열면 정하는 화면이 먼저 나온다 */
    const nudgeSheet = () => {
      const n = view.nudge; if (!n) return sheet('아이디·이름 안내 알림', note('업데이트 중이에요. 새 서버를 설치하면 아이디나 이름을 정하지 않은 회원에게 알림을 보낼 수 있어요.'));
      const auto = h('input', { type: 'checkbox', checked: n.auto, disabled: !owner() }), days = h('select', { class: 'inp', disabled: !owner() }, ...[7, 14, 30, 60].map((d) => h('option', { value: d }, tr('{0}일에 한 번').replace('{0}', String(d))))), said = h('p', { class: 'muted', role: 'status' }); days.value = String(n.days);
      return sheet('아이디·이름 안내 알림', note('간편 로그인이 붙인 아이디를 그대로 쓰거나 이름이 없는 회원에게만 가요. 낮(아침 9시~밤 9시)에만, 같은 회원에게는 정한 날수에 한 번만 보내요.'),
        h('label', { class: 'adm-check' }, auto, '날마다 저절로 보내기'), h('label', { class: 'field' }, '같은 회원에게 다시 보내는 때', days),
        owner() ? acts(actBtn('저장', 'btn--ghost btn--block', async () => { view.nudge = await ask(c, { do: 'nudge-set', auto: auto.checked, days: Number(days.value) }); toast('저장했어요.'); }),
          actBtn('지금 모두에게 보내기', 'btn--block', async () => {
            if (!await sure(tr('아이디나 이름을 정하지 않은 회원 모두에게 안내 알림을 보낼까요?'))) return; let sent = 0, none = 0, fail = 0;
            for (let at = 0; ;) { const r = await ask<{ done: boolean; at: number; total: number; sent: number; none: number; fail?: number }>(c, { do: 'nudge-all', from: at }); sent += r.sent; none += r.none; fail += r.fail ?? 0; at = r.at; set(said, raw(tr('{0}명 가운데 {1}명까지 봤어요.').replace('{0}', num(r.total)).replace('{1}', num(at)))); if (r.done) break; }
            set(said, raw(tr('{0}명에게 보냈어요. 알림을 켜지 않은 {1}명은 앱을 열 때 정하는 화면이 나와요.').replace('{0}', num(sent)).replace('{1}', num(none)) + (fail ? ` ${tr('{0}명에게는 보내지 못했어요. 잠시 뒤에 다시 보내 주세요.').replace('{0}', num(fail))}` : '')));
          })) : note('총관리자만 바꿀 수 있어요.'), said);
    };
    const members = () => {
      const find = h('input', { class: 'inp', type: 'search', maxlength: 60, placeholder: '이름이나 아이디', 'aria-label': '회원 찾기', autocomplete: 'off' }), list = h('div', {}), kinds = h('div', {}), name = h('input', { class: 'inp', maxlength: 40, autocomplete: 'off' }), phone = h('input', { class: 'inp', type: 'tel', maxlength: 20, autocomplete: 'off' }); let only: '' | 'wait' | 'stopped' | 'id' | 'name' = '', n = 0;
      /** 오늘이면 시각, 아니면 날짜만 */
      const short = (at?: number | null) => { if (!at) return '-'; const d = new Date(at); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : d.toLocaleDateString(locale(), { month: '2-digit', day: '2-digit', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: '2-digit' }) }); };
      const state = (u: Members['users'][number]) => u.role ? tag(ROLE[u.role], 'ok') : tag(u.stopped ? '이용 정지' : u.wait ? '가입 대기' : '정상', u.stopped ? 'stop' : u.wait ? 'wait' : 'ok');
      const row = (u: Members['users'][number], no: number) => ({ cells: [bcell(raw(num(no))), bcell(h('b', {}, raw(u.name || id(u.user)))), bcell(raw(id(u.user)), true), bcell(raw(short(u.at)), true), bcell(raw(short(u.seen))), state(u)], more: [bfacts([['이름', raw(u.name || '-')], ['아이디', raw(id(u.user))], ['가입', raw(u.at ? when(u.at) : '-')], ['최근 사용', raw(u.seen ? when(u.seen) : '-')], ...(u.lacks?.length ? [['정하지 않은 것', u.lacks.map((x) => tr(x === 'id' ? '아이디' : '이름')).join(', ')], ['안내 알림', raw(u.nudged ? when(u.nudged) : tr('보낸 적 없음'))]] as [string, Child][] : [])]),
        acts(u.wait ? null : actBtn('자세히', 'btn--ghost btn--sm', () => openMember(u.user, () => void get())),
        u.lacks?.length ? actBtn('아이디 바꾸기 알림', 'btn--sm', async () => { await ask(c, { do: 'nudge', user: u.user }); toast('안내 알림을 보냈어요.'); await get(); }) : null,
        u.wait ? actBtn('가입 허락', 'btn--sm', async () => { if (!await really('{0}님의 가입을 허락할까요? 초대 코드 없이 바로 쓸 수 있게 돼요.', u.user)) return; await ask(c, { do: 'admit', user: u.user }); toast('가입을 허락했어요. 그 사람이 앱을 다시 열면 쓸 수 있어요.'); await get(); }) : null,
        u.role || u.user === me ? null : actBtn(u.stopped ? '정지 풀기' : '이용 정지', 'btn--ghost btn--sm', async () => { if (await limit(u.stopped ? 'lift' : 'suspend', u.user)) await get(); }),
        owner() && !u.role && !u.wait && !u.stopped && u.user !== me ? actBtn('임시 번호', 'btn--ghost btn--sm', async () => { (await import('../talk/temp-pass-ui.ts')).adminTempPass((q) => ask(c, q), u.user, u.name || id(u.user)); }) : null, // 서버 스위치가 꺼져 있으면 만들 때 '꺼져 있어요'가 나온다
        // 총관리자만: 이름으로 찾은 회원을 바로 관리자로 (같은 이름이 있을 수 있어 확인 창에 이름과 아이디를 함께 적는다. 서버도 총관리자인지 다시 본다)
        owner() && !u.role && !u.wait && !u.stopped && u.user !== me ? actBtn('관리자로 지정', 'btn--ghost btn--sm', async () => { if (!await sure(tr('{0}님을 관리자로 지정할까요? 회원의 이용을 멈추고, 가게를 보류하고, 공지를 쓸 수 있게 돼요.').replace('{0}', () => `${u.name ? `${u.name} (${id(u.user)})` : id(u.user)}${u.at ? `, ${tr('가입')} ${when(u.at)}` : ''}`))) return; await ask(c, { do: 'add', user: u.user }); toast('관리자로 지정했어요.'); await get(); }) : null)] });
      const get = async (from = 0) => {
        const t = ++n; set(kinds, pills('회원 상태', [['', '전체'], ['wait', '가입 대기'], ['stopped', '이용 정지'], ...(view.nudge ? [['id', '아이디 안 정함'], ['name', '이름 없음']] as const : [])], only, (k) => { only = k; void get(); }));
        try { const r = await ask<Members>(c, { do: 'members', q: find.value, only, from }); await askNicks(r.users.map((u) => u.user)); if (t !== n) return;
          set(list, h('p', { class: 'muted', role: 'status' }, `${num(r.total)}명`), r.users.length ? btable('is-talk', [['번호'], ['이름'], ['아이디', true], ['가입', true], ['최근 사용'], ['상태']], r.users.map((u, i) => row(u, r.total - from - i))) : null, r.users.length ? null : note('찾는 회원이 없어요.'), h('div', { class: 'adm-acts' }, from ? actBtn('이전', 'btn--ghost btn--sm', () => get(from - 20)) : null, r.next !== null ? actBtn('다음', 'btn--ghost btn--sm', () => get(r.next!)) : null));
        } catch (e) { if (t === n) set(list, h('p', { role: 'alert' }, (e as Error).message)); }
      };
      let wait = 0; find.oninput = () => { clearTimeout(wait); wait = window.setTimeout(() => void get(), 500); }; void get();
      return [sheet('회원', find, kinds, list), nudgeSheet(), ...memberSheets(owner(), openMember, async (x) => (await c.profile(x)).name), featureOn('referral2') ? refBox() : null, featureOn('referralcash') ? cashBox() : null, sheet('이름·전화번호 중복 풀기', note('본인인지 확인한 뒤에만 풀어 주세요. 풀면 그 이름과 전화번호로 새로 가입할 수 있어요.'), h('label', { class: 'field' }, '이름 (실명)', name), h('label', { class: 'field' }, '전화번호', phone),
        actBtn('중복 풀기', 'btn--ghost btn--block', async () => {
          if (!name.value.trim() || !phone.value.trim()) throw new Error('이름과 전화번호를 확인해 주세요.');
          if (!await sure(tr('이 이름과 전화번호의 중복을 풀까요?'))) return;
          const { user } = await ask<{ user: string }>(c, { do: 'release', name: name.value, phone: phone.value }); name.value = phone.value = ''; await askNicks([user]);
          toast(tr('풀었어요. 쓰고 있던 계정은 {0}예요.').replace('{0}', () => id(user)));
        }))];
    };
    const reports = () => {
      const all = st.reports, list = (all ?? []).filter((r) => r.state === show), move = (r: Report, state: State) => actBtn(state === 'open' ? '대기로 되돌리기' : state === 'hold' ? '보류하기' : '처리 완료로', 'btn--ghost btn--sm', async () => { await ask(c, { do: 'report', key: r.key, state }); await again(); });
      return [sheet('신고', pills('신고 상태', (Object.entries(REPORT) as [State, string][]).map(([k, t]) => [k, t, (all ?? []).filter((r) => r.state === k).length] as const), show, (k) => { show = k; void draw(); }),
        all === null ? note('신고를 불러오지 못했어요.') : list.length ? h('ul', { class: 'gd-devices' }, ...list.map((r) => brow(h('b', {}, raw(why(r.reason))), h('small', {}, raw(`${r.sender ? `${tr('신고된 사람')} ${id(r.sender)} · ` : ''}${tr('신고한 사람')} ${id(r.reporter)}${r.at ? ` · ${when(r.at)}` : ''}`)),
          h('div', { class: 'adm-acts' }, ...(['done', 'hold', 'open'] as const).filter((s) => s !== r.state).map((s) => s === 'open' || r.state === 'open' ? move(r, s) : null), r.sender && r.sender !== me ? actBtn('이용 정지', 'btn--ghost btn--sm', async () => { if (await limit('suspend', r.sender!) && r.state === 'open') { await ask(c, { do: 'report', key: r.key, state: 'done' }); await again(); } }) : null)))) : note('들어온 신고가 없어요.'),
        note('이용 정지를 누르면 그 신고는 처리 완료가 돼요. 정지는 회원 화면에서 풀 수 있어요.'))];
    };
    const desk = () => {
      const p = (st.policy ?? {}) as { support?: unknown }, s = support(), list = asks(); if (!('support' in p)) return [sheet('상담 톡', note('톡 서버를 업데이트한 뒤에 켤 수 있어요. 지금은 도움 요청으로 받아요.'))];
      const user = idInput(), hours = h('input', { class: 'inp', maxlength: 40, placeholder: '평일 10:00~18:00', value: s?.hours ?? '' }), days = h('select', { class: 'inp' }, ...[...new Set([30, 90, 180, 365, s?.days ?? 180])].sort((a, b) => a - b).map((d) => h('option', { value: String(d), selected: d === (s?.days ?? 180) }, tr('{0}일').replace('{0}', String(d))))) as HTMLSelectElement; user.value = id(s?.user ?? me);
      const save = async (q: object, done: string) => { await ask(c, { do: 'support', ...q }); await deskInfo(true); toast(done); await again(); };
      return [sheet('상담 톡', s ? s.user === me ? note('회원이 도움 요청 화면에서 상담 톡을 열면 여기와 톡 목록에 보여요.') : h('p', { class: 'muted' }, h('span', {}, '상담에 답하는 계정'), raw(`: ${id(s.user)}. `), h('span', {}, '그 계정으로 로그인하면 상담이 보여요.')) : note('꺼져 있어요. 켜면 회원이 도움 요청 화면에서 운영자와 1:1 톡을 열 수 있어요.'),
          s?.user === me ? list.length ? h('ul', { class: 'talk-list' }, ...list.map((r) => { const k = deskState(r), last = r.msgs.at(-1), who = r.members[asker(r)], name = who?.name ?? id(asker(r)); return h('li', { class: 'talk-list-entry' }, h('a', { class: 'talk-row', href: roomHref(r.id) }, avatar(name, who?.avatar, asker(r)), h('span', { class: 'talk-row__t' }, h('b', {}, h('span', {}, raw(name)), h('span', { class: 'talk-kind', 'data-k': k === 'wait' ? 'shop' : 'one' }, STATES[k])), h('small', {}, raw(last?.body.slice(0, 80) ?? ''))), last ? h('span', { class: 'talk-row__m num' }, time(last.ts)) : null)); })) : note('들어온 상담이 없어요.') : null),
        owner() ? sheet('상담 톡 설정', h('label', { class: 'field' }, '답할 계정의 아이디 (관리자만)', user), h('label', { class: 'field' }, '답하는 시간 (선택)', hours), h('label', { class: 'field' }, '상담 글을 지우는 때', days), note('답할 계정의 이름과 아이디는 회원에게 보여요. 개인 계정보다 상담용 계정을 따로 만들어 쓰는 것이 좋아요.'),
          actBtn(s ? '저장' : '상담 톡 켜기', 'btn--block', async () => save({ user: await target(user), hours: hours.value.trim(), days: Number(days.value) }, '상담 톡 설정을 저장했어요.')),
          s ? actBtn('상담 톡 끄기', 'btn--ghost btn--block', async () => { if (await sure(tr('상담 톡을 끌까요? 회원은 도움 요청으로만 물어볼 수 있어요.'))) await save({ user: '' }, '상담 톡을 껐어요.'); }) : null) : null];
    };
    const helps = () => {
      const out = h('div', {}, note('불러오는 중')), t = turn;
      const row = (x: Ask) => {
        const say = h('textarea', { class: 'inp', maxlength: 500, 'aria-label': '답할 내용' }); say.value = x.say;
        const send = (state: 'open' | 'done', label: string, cls: string) => actBtn(label, cls, async () => { if (state === 'done' && !say.value.trim()) throw new Error('답할 내용을 적어 주세요.'); await ask(c, { do: 'help', id: x.id, state, say: say.value.trim() }); toast(state === 'done' ? '답을 보냈어요.' : '대기로 되돌렸어요.'); await again(); });
        return brow(h('b', {}, KINDS[x.kind] ?? KINDS.other), h('small', {}, raw(`${tr('보낸 사람')} ${id(x.user)} · `), helpWhen(x.at)), h('p', {}, raw(x.text)), x.order ? helpOrder(x.order) : null, tag(x.state === 'open' ? '처리 대기' : '처리 완료', x.state === 'open' ? 'open' : 'ok'), say,
          h('div', { class: 'adm-acts' }, send('done', x.state === 'open' ? '답 보내기' : '답 고치기', 'btn--sm'), x.state === 'done' ? send('open', '대기로 되돌리기', 'btn--ghost btn--sm') : null));
      };
      void ask<{ helps: Ask[] }>(c, { do: 'helps' }).then(async (r) => { await askNicks(r.helps.map((x) => x.user)); if (t === turn) set(out, r.helps.length ? h('ul', { class: 'gd-devices' }, ...r.helps.map(row)) : note('들어온 도움 요청이 없어요.')); }, (e: Error) => { if (t === turn) set(out, h('p', { role: 'alert' }, e.message)); });
      return [sheet('도움 요청', note('주문 정보는 보낸 사람이 붙인 것이에요. 가게의 말도 들어 보고 답해 주세요. 돈은 가게가 직접 돌려줘요.'), out)];
    };
    const fraud = () => { // 사기·거짓 판매 신고: 돈 피해·열린 것 먼저. 정지는 회원 탭에서 사람이 정한다
      const out = h('div', {}, note('불러오는 중')), t = turn;
      type Case = { no: string; at: number; by: string; target: { kind: string; user: string; title: string }; reason: string; money: boolean; amount: number; text: string; lines: { who: string; body: string }[]; photos: string[]; status: string; notes: { text: string }[]; appeal: { text: string } | null; sameTarget: number };
      const WHY: Record<string, string> = { nogoods: '돈을 보냈는데 물건이 안 옴', wrong: '설명과 다른 물건', fake: '가짜·짝퉁', offsite: '앱 밖 결제·링크 유도', privacy: '개인정보 요구', other: '그 밖의 사기 의심' };
      const ST: [string, string][] = [['received', '접수됨'], ['checking', '확인 중'], ['action', '조치함'], ['closed', '처리 끝'], ['false', '사실과 다름(거짓 신고)']];
      /** 증거 사진: 펼칠 때 관리자 본인의 로그인으로 받아 이 화면에만 보인다(목록은 권한 있는 관리자에게만 온다) */
      const evidence = (mxcs: string[]) => { const d = h('details', {}, h('summary', {}, `${tr('증거 사진')} ${mxcs.length}`)); let got = false;
        d.addEventListener('toggle', () => { if (!d.open || got) return; got = true; for (const m of mxcs) { const img = h('img', { class: 'adm-proof', alt: tr('증거 사진'), loading: 'lazy' }) as HTMLImageElement; d.append(img); void c.image(m).then(dataUrl).then((u) => { img.src = u; }, () => { img.replaceWith(h('small', { class: 'muted' }, '사진을 불러오지 못했어요')); }); } });
        return d; };
      const row = (x: Case) => {
        const st = h('select', { class: 'inp', 'aria-label': '상태' }, ...ST.map(([v, l]) => h('option', { value: v, selected: v === x.status }, l))) as HTMLSelectElement;
        const say = h('textarea', { class: 'inp', maxlength: 500, 'aria-label': '신고한 사람에게 보일 답' });
        return brow(h('b', { class: 'num' }, raw(x.no)), x.money ? tag(`돈 피해 ${x.amount ? x.amount.toLocaleString() + '원' : ''}`, 'open') : null, x.sameTarget > 1 ? tag(`같은 사람 신고 ${x.sameTarget}건`, 'open') : null,
          h('small', {}, raw(`${tr('신고한 사람')} ${id(x.by)} → ${tr('신고된 사람')} ${id(x.target.user)} · `), helpWhen(x.at)), h('p', {}, raw(`[${WHY[x.reason] ?? x.reason}] ${x.target.title}`)), x.text ? h('p', {}, raw(x.text)) : null,
          x.lines.length ? h('details', {}, h('summary', {}, `${tr('증거 대화')} ${x.lines.length}`), ...x.lines.map((l) => h('p', { class: 'muted' }, raw(`${id(l.who)}: ${l.body}`)))) : null,
          x.photos.length ? evidence(x.photos) : null, x.appeal ? h('p', { class: 'muted' }, raw(`${tr('해명')}: ${x.appeal.text}`)) : null,
          x.notes.length ? h('small', {}, raw(`${tr('마지막 답')}: ${x.notes[x.notes.length - 1]!.text}`)) : null, st, say,
          h('div', { class: 'adm-acts' }, actBtn('저장', '', async () => { await ask(c, { do: 'fraud-set', no: x.no, status: st.value, note: say.value.trim() }); toast('저장했어요.'); await again(); })));
      };
      void ask<{ cases: Case[] }>(c, { do: 'fraud' }).then(async (r) => { await askNicks(r.cases.flatMap((x) => [x.by, x.target.user])); if (t === turn) set(out, r.cases.length ? h('ul', { class: 'gd-devices' }, ...r.cases.map(row)) : note('들어온 사기 신고가 없어요.')); }, (e: Error) => { if (t === turn) set(out, h('p', { role: 'alert' }, e.message)); });
      return [sheet('사기 신고', note('돈 피해가 있는 신고가 맨 위에 와요. 서로 다른 3명이 같은 판매 글을 신고하면 그 글은 장터 목록에서 잠시 가려져요. 이용 정지는 회원 탭에서 직접 정해요. 계좌번호 같은 긴 숫자는 저장할 때 가려져요.'), out)];
    };
    const sales = () => {
      const out = h('div', { class: 'gd-page adm', style: 'padding:0' }, note('불러오는 중')), t = turn, rate = readPolicy(st.policy).fee, month = monthOf(Date.now());
      type Line = { k: Channel; n: number; net: number; fee: number };
      const won = (n: number) => `${n.toLocaleString(locale())}원`, add = (l: Line[], k: 'n' | 'net' | 'fee') => l.reduce((a, r) => a + r[k], 0);
      const lines = (s?: Share): Line[] => (Object.entries(s ?? {}) as [Channel, { n: number; won: number; back: number }][]).map(([k, r]) => ({ k, n: r.n, net: r.won - r.back, fee: Math.round(Math.max(0, r.won - r.back) * rate[FEE_OF[k]] / 100) }));
      void ask<{ shops: Sale[] }>(c, { do: 'sales' }).then(async ({ shops: l }) => {
        await askNicks(l.map((s) => s.owner)); if (t !== turn) return;
        const all = l.flatMap((s) => lines(s.months[month])), n = add(all, 'n'), by = (Object.keys(CHANNELS) as Channel[]).map((k) => ({ k, n: add(all.filter((r) => r.k === k), 'n') })).filter((r) => r.n).sort((a, b) => b.n - a.n);
        set(out, sheet('이번 달 가게 실적', note('실적 보내기를 켠 가게가 스스로 보낸 숫자예요. 이용을 마친 주문만 세고, 손님과 상품은 보이지 않아요.'), h('div', { class: 'sc-kpis' }, ...([['보낸 가게', raw(num(l.length))], ['주문', raw(num(n))], ['매출', won(add(all, 'net'))], ['셈한 수수료', won(add(all, 'fee'))]] as const).map(([k, v]) => h('div', { class: 'sc-kpi' }, h('span', {}, k), h('b', {}, v))))),
          by.length ? sheet('어떤 주문이 많은가요?', h('ul', { class: 'adm-share' }, ...by.map((r) => h('li', {}, h('span', {}, CHANNELS[r.k]), h('i', { 'aria-hidden': 'true', style: `width:${Math.max(2, r.n / n * 100)}%` }), h('b', {}, raw(`${Math.round(r.n / n * 100)}% · ${num(r.n)}`)))))) : null,
          sheet('가게마다', l.length ? h('ul', { class: 'gd-devices' }, ...l.map((s) => { const r = lines(s.months[month]); return brow(h('b', {}, raw(s.name || '-')), h('small', {}, raw(`${tr('사장님')} ${id(s.owner)} · ${when(s.at * 1000)}`)), s.wait ? tag(`처리할 주문 ${s.wait}건`, 'wait') : null,
            r.length ? h('dl', { class: 'sh-dl' }, ...r.map((x) => h('div', {}, h('dt', {}, CHANNELS[x.k]), h('dd', {}, h('span', {}, `주문 ${x.n}건`), raw(' · '), h('span', {}, won(x.net)))))) : note('이번 달 실적이 아직 없어요.'), h('small', {}, h('span', {}, '셈한 수수료'), raw(' '), h('span', {}, won(add(r, 'fee'))))); })) : note('아직 실적을 보낸 가게가 없어요. 사장님이 판매자센터의 가게 설정에서 켜면 보여요.')));
      }, (e: Error) => { if (t === turn) set(out, h('p', { role: 'alert' }, e.message)); });
      return [out];
    };
    /**
     * 사업자등록증(쇼핑 서버 스위치 shopdocs). 볼 때마다 톡 서버가 2단계 인증을 확인하고 60초 서명표를 주고, 쇼핑 서버가 그 표를 한 번만 받는다.
     * 사진은 이 칸에만 잠깐 띄우고 닫으면 지운다. 꺼져 있거나 쇼핑 서버가 없으면 칸을 숨긴다
     */
    const docBox = () => {
      const box = h('div', { hidden: true }), shown = h('div', {}), day = (ms: number) => new Date(ms).toLocaleDateString();
      // 보기·확인·지우기마다 톡 서버가 2단계 인증을 확인하고 그 일 하나에만 쓰는 60초 표를 준다
      const tk = (doc: string, act: 'view' | 'check' | 'remove') => ask<{ ticket: string }>(c, { do: 'shopdoc-ticket', doc, act }).then((x) => x.ticket);
      const load = async () => {
        const r = await api.raw<{ items: { id: string; shop: string; createdMs: number; checked: boolean; expiresMs: number }[]; retention: { checkedDays: number; uncheckedDays: number } }>('GET', '/v1/mall/review/shop-docs');
        const see = (id: string, shop: string) => actBtn('보기', 'btn--ghost btn--sm', async () => {
          try { const ticket = await tk(id, 'view'); const v = await api.raw<{ mime: string; data: string }>('POST', `/v1/mall/review/shop-docs/${id}/view`, { ticket });
            set(shown, h('figure', { class: 'adm-doc' }, h('img', { src: `data:${v.mime};base64,${v.data}`, alt: tr(`${shop} 사업자등록증`) }), actBtn('닫기', 'btn--ghost btn--sm', async () => { set(shown); })));
          } catch (e) { toast(e instanceof NeedCode ? tr('위에서 2단계 인증 숫자를 먼저 넣어 주세요.') : e instanceof Error ? e.message : String(e), 'err'); } });
        const act = (id: string, path: 'check' | 'remove', label: string, msg: string) => actBtn(label, 'btn--ghost btn--sm', async () => {
          try { await api.raw('POST', `/v1/mall/review/shop-docs/${id}/${path}`, { ticket: await tk(id, path) }); toast(tr(msg)); set(shown); await load(); }
          catch (e) { toast(e instanceof NeedCode ? tr('위에서 2단계 인증 숫자를 먼저 넣어 주세요.') : e instanceof Error ? e.message : String(e), 'err'); } });
        set(box, sheet('사업자등록증', note(tr('확인한 날부터 {0}일, 확인하지 않으면 올린 날부터 {1}일 뒤 저절로 지워져요. 볼 때마다 2단계 인증을 확인하고 기록에 남아요.').replace('{0}', String(r.retention.checkedDays)).replace('{1}', String(r.retention.uncheckedDays))),
          r.items.length ? h('ul', { class: 'gd-devices' }, ...r.items.map((x) => brow(h('b', {}, raw(x.shop)), h('small', {}, `${x.checked ? tr('확인함') : tr('확인 기다림')} · ${tr('올린 날')} ${day(x.createdMs)} · ${tr('지울 날')} ${day(x.expiresMs)}`),
            h('span', { class: 'adm-acts' }, see(x.id, x.shop), x.checked ? null : act(x.id, 'check', '확인함', '확인했어요.'), act(x.id, 'remove', '지우기', '지웠어요.'))))) : note('올라온 등록증이 없어요.'), shown));
        box.hidden = false;
      };
      void load().catch(() => {}); return box;
    };
    /** 쇼핑몰 입점 심사. 쇼핑 서버가 아직 없으면 칸을 숨긴다. rev: 본 내용 그대로일 때만 승인된다 */
    const mallBox = () => {
      const box = h('div', { hidden: true }), order = { PENDING: 0, REJECTED: 1, APPROVED: 2 }, STATE = { PENDING: ['확인 대기', 'wait'], APPROVED: ['승인', 'ok'], REJECTED: ['보류', 'stop'] } as const;
      const load = async () => {
        const { shops: l } = await api.raw<{ shops: (Shop & { rev: number })[] }>('GET', '/v1/mall/review');
        const put = (s: Shop & { rev: number }, ok: boolean, label: string) => actBtn(label, 'btn--ghost btn--sm', async () => { const note = ok ? '' : prompt(tr('사장님에게 보여 줄 이유를 적어 주세요. 상품은 쇼핑몰에서 보이지 않게 돼요.')); if (note === null) return; try { await api.raw('POST', `/v1/mall/review/${s.id}`, { ok, note: note.slice(0, 200), rev: s.rev }); toast('가게 상태를 바꿨어요.'); } finally { await load(); } });
        set(box, sheet('쇼핑몰 입점', l.length ? h('ul', { class: 'gd-devices' }, ...l.sort((a, b) => order[a.status] - order[b.status]).map((s) => brow(h('b', {}, raw(s.name)), h('small', {}, raw([s.owner, s.bizNo, s.address, s.phone, s.mailOrderNo].filter(Boolean).join(' · '))), tag(STATE[s.status][0], STATE[s.status][1]), h('div', { class: 'adm-acts' }, s.status !== 'APPROVED' ? put(s, true, '승인하기') : null, s.status !== 'REJECTED' ? put(s, false, '보류하기') : null)))) : note('아직 입점을 신청한 가게가 없어요.')));
        box.hidden = false;
      };
      void load().catch(() => {}); return box;
    };
    /** 배너와 기획전. 0039 서버부터, 없으면 숨는다 */
    const showBox = () => { const box = h('div', { hidden: true }); void import('./mall-show.ts').then((x) => x.showcaseBox()).then((el) => { box.replaceChildren(el); box.hidden = false; }).catch(() => {}); return box; };
    /** 세 곳(쇼핑몰, 매장, 톡 가게)의 주문을 한 줄로. 손님, 주소, 메모는 서버가 보내지 않는다 */
    const orderBox = (only?: 'gift' | 'trip') => {
      type Row = { source: string; id: string; shop: string | null; channel: string; state: string; total: number; created: number };
      const FROM: Record<string, string> = { mall: '쇼핑몰', store: '매장', talk: '톡 가게' }, WAY: Record<string, string> = CHANNELS;
      const STATES: Record<string, string> = { ...ORDER_STATUS, rejected: '거절', cooking: '만드는 중', done: '이용을 마쳤어요', refunded: '환불 끝' }, money = (n: number) => `${n.toLocaleString(locale())}원`;
      const box = h('div', { hidden: true }), list = h('ul', { class: 'gd-devices' }), more = h('div', {}), pick = (label: string, all: [string, string][]) => { const s = h('select', { class: 'inp', 'aria-label': label }, ...all.map(([v, n]) => h('option', { value: v }, n))); s.onchange = () => void load(0).catch((e: Error) => toast(e.message, 'err')); return s; };
      const source = pick('어디서 온 주문', [['', '모든 곳'], ...Object.entries(FROM)]), state = pick('주문 상태', [['', '모든 상태'], ...['placed', 'accepted', 'shipped', 'returning', 'exchanging', 'canceled'].map((k): [string, string] => [k, ORDER_STATUS[k]!])]); let asked = 0;
      const load = async (offset: number) => {
        const my = ++asked, q = new URLSearchParams({ limit: '50', offset: String(offset) }); if (source.value) q.set('source', source.value); if (state.value) q.set('state', state.value);
        const r = await api.raw<{ rows: Row[]; next: number | null }>('GET', `/v1/mall/review/orders?${q}`); if (my !== asked) return;
        const seen = r.rows.some((o) => o.state === 'returning') ? await (await import('./mall-review.ts')).returnsSeen() : null; if (my !== asked) return;
        const rows = r.rows.filter((o) => !only || o.channel === only).map((o) => brow(h('b', {}, raw(o.shop || '-')), h('small', {}, h('span', {}, FROM[o.source] ?? o.source), raw(' · '), h('span', {}, WAY[o.channel] ?? o.channel), raw(` · ${when(o.created)}`)), h('b', {}, money(o.total)), tag(STATES[o.state] ?? o.state, ['returning', 'exchanging', 'placed'].includes(o.state) ? 'wait' : o.state === 'canceled' ? 'stop' : 'ok'), !seen || o.state !== 'returning' ? null : seen.has(`${o.source}|${o.id}`) ? tag('처리 중', 'open') : o.source === 'store' ? null : h('div', { class: 'adm-acts' }, actBtn('반품 살펴보기', 'btn--ghost btn--sm', async () => { if (await (await import('./mall-review.ts')).takeReturn(o.source, o.id)) await load(0); }))));
        if (offset) list.append(...rows); else set(list, ...(rows.length ? rows : [note('맞는 주문이 없어요.')]));
        set(more, r.next === null ? null : actBtn('더 보기', 'btn--ghost btn--sm', () => load(r.next!))); box.hidden = false;
      };
      set(box, sheet(only === 'gift' ? '선물 주문 · 수락 내역' : only === 'trip' ? '여행 예약 관제' : '전체 주문', h('div', { class: 'ml-two' }, source, state), list, more)); void load(0).catch(() => { /* 옛 서버나 권한이 없으면 숨긴다 */ }); return box;
    };
    /** 셈, 할인권 집계, 막은 적립. 0042 서버부터, 없으면 칸마다 숨는다 */
    const reviewBox = (k: 'moneyBoxes' | 'couponBoxes' | 'blockBoxes') => { const box = h('div', { class: 'gd-page adm', style: 'padding:0' }); void import('./mall-review.ts').then((x) => box.replaceChildren(...x[k]())).catch(() => {}); return box; };
    /** 서버가 답하면 채우는 칸 */
    const roomsBox = (fill: (r: Rooms) => HTMLElement) => { const box = h('div', {}); void ask<Rooms>(c, { do: 'rooms' }).then((r) => { box.replaceChildren(fill(r)); }, () => {}); return box; };
    /** 추천 관계(스위치 referral2): 톡 아이디로 찾아 그 회원의 추천인과 추천한 사람을 보고, 잘못 붙은 관계를 사유와 함께 푼다 */
    /** 소비 % 보상 원장(스위치 referralcash): 추천인별 합계만. 지급 단추는 없다 */
    const cashBox = () => {
      const out = h('div', {}, note('불러오는 중'));
      void api.raw<{ pcts: Record<string, number>; hold: number; due: number; people: { who: string; hold: number; due: number; rows: number }[] }>('GET', '/v1/mall/review/referrals/cash').then((r) => out.replaceChildren(
        note(tr('비율 {0}% · {1}% · 확정 {2}원 · 확인 중 {3}원. 돈을 보내는 기능은 없어요.').replace('{0}', String(r.pcts[1] ?? 0)).replace('{1}', String(r.pcts[2] ?? 0)).replace('{2}', r.due.toLocaleString()).replace('{3}', r.hold.toLocaleString())),
        r.people.length ? h('ul', { class: 'gd-devices' }, ...r.people.map((p) => brow(h('b', {}, raw(p.who)), h('small', {}, tr('확정 {0}원 · 확인 중 {1}원 · {2}줄').replace('{0}', p.due.toLocaleString()).replace('{1}', p.hold.toLocaleString()).replace('{2}', String(p.rows)))))) : note('아직 기록이 없어요.')),
        (e: Error) => out.replaceChildren(note(e.message)));
      return sheet('친구 쇼핑 보상 원장', out);
    };
    const refBox = () => {
      const who = h('input', { placeholder: '@아이디:kkakkabatalk.com', 'aria-label': tr('추천 관계를 볼 톡 아이디') }) as HTMLInputElement, out = h('div', {});
      const day = (ms: number) => new Date(ms).toLocaleDateString();
      const show = async () => {
        type Row = { slot: number; user: string; since: number; credited: boolean; released: boolean };
        const r = await api.raw<{ referrers: Row[]; referred: Row[] }>('GET', `/v1/mall/review/referrals?user=${encodeURIComponent(who.value.trim())}`);
        const line = (x: Row, mine: boolean) => brow(h('b', {}, raw(x.user)), h('small', {}, `${tr(x.slot === 1 ? '1번 자리' : '2번 자리')} · ${day(x.since)}${x.released ? ' · ' + tr('풀림') : ''}`),
          mine && !x.released ? actBtn('풀기', 'btn--ghost btn--sm', async () => { const why = prompt(tr('풀 사유를 적어 주세요(100자까지). 풀어도 포인트는 되돌리지 않고 자리는 다시 채우지 않아요.')); if (!why) return; await api.raw('POST', '/v1/mall/review/referrals/release', { user: who.value.trim(), slot: x.slot, reason: why }); toast(tr('풀었어요.')); await show(); }) : null);
        set(out, h('h3', {}, '이 회원의 추천인'), r.referrers.length ? h('ul', { class: 'gd-devices' }, ...r.referrers.map((x) => line(x, true))) : note('없어요.'),
          h('h3', {}, '이 회원이 추천한 사람'), r.referred.length ? h('ul', { class: 'gd-devices' }, ...r.referred.map((x) => line(x, false))) : note('없어요.'));
      };
      return sheet('추천 관계', note('추천인은 한 사람에 두 명까지예요. 푼 관계는 기록에 남아요.'), h('label', { class: 'field' }, '톡 아이디', who),
        actBtn('찾기', 'btn--block', async () => { try { await show(); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'err'); } }), out);
    };
    /** 메시지 아래 광고줄(스위치 lineads): 까까바가 내는 광고 둘의 문구·그림·링크. 꺼져 있으면 칸을 숨긴다 */
    const lineBox = () => {
      const box = h('div', { hidden: true });
      void api.raw<{ ads: { id: string; on: boolean; title: string; body: string; img: string; href: string; done?: { today: number; week: number } }[] }>('GET', '/v1/mall/review/lineads').then((r) => {
        const NAME: Record<string, string> = { 'line-talk': '까까바톡 소개', 'line-app': '까까바 앱 소개' };
        const forms = r.ads.map((a) => {
          const on = h('input', { type: 'checkbox', role: 'switch', class: 'k-switch', checked: a.on, 'aria-label': tr('{0} 켜기').replace('{0}', tr(NAME[a.id] ?? a.id)) }) as HTMLInputElement;
          const inp = (v: string, max: number, ph = '') => h('input', { value: v, maxlength: String(max), placeholder: ph }) as HTMLInputElement;
          const title = inp(a.title, 20), body = inp(a.body, 40), img = inp(a.img, 200, '/stores/cafe.webp'), href = inp(a.href, 300, 'https 주소 또는 #/ 주소');
          return { el: h('fieldset', { class: 'adm-line' }, h('legend', {}, NAME[a.id] ?? a.id), a.done ? h('p', { class: 'muted num' }, tr('끝까지 본 사람: 오늘 {0}명 · 최근 7일 합계 {1}명').replace('{0}', fmtNum(a.done.today)).replace('{1}', fmtNum(a.done.week))) : null, h('label', { class: 'set-sw' }, h('span', {}, h('b', {}, '보이기')), on),
            h('label', { class: 'field' }, '이름(20자)', title), h('label', { class: 'field' }, '문구(40자)', body), h('label', { class: 'field' }, '그림 주소(앱 안 그림)', img), h('label', { class: 'field' }, '링크(https 주소는 새 창)', href)),
            get: () => ({ id: a.id, on: on.checked, title: title.value, body: body.value, img: img.value, href: href.value }) };
        });
        set(box, sheet('메시지 아래 광고줄', note('회원이 보낸 글 아래에 작은 한 줄로 보여요. 누르면 10초 광고를 보고 포인트를 받아요(하루 한 번, 광고 포인트 한도 안에서). 7일 합계는 날마다 센 사람을 더한 수예요.'),
          ...forms.map((f) => f.el), actBtn('저장', 'btn--block', async () => {
          try { const { ticket } = await ask<{ ticket: string }>(c, { do: 'shopdoc-ticket', doc: 'lineads', act: 'save' }); await api.raw('POST', '/v1/mall/review/lineads', { ticket, ads: forms.map((f) => f.get()) }); toast(tr('저장했어요.')); }
          catch (e) { toast(e instanceof NeedCode ? tr('위에서 2단계 인증 숫자를 먼저 넣어 주세요.') : e instanceof Error ? e.message : String(e), 'err'); } })));
        box.hidden = false;
      }, () => {});
      return box;
    };
    const ads = () => [sheet('광고 캠페인', note('매장 광고와 키워드 광고는 판매자센터에서 신청하고, 아래에서 승인해요. 승인된 광고는 키워드에 맞는 관심사를 직접 고른 회원에게 작게 보여요(대화 글은 읽지 않아요).'), h('a', { class: 'btn btn--ghost btn--block', href: '#/ad-info' }, '매장 광고 안내 보기')), lineBox(), showBox(), reviewBox('blockBoxes')];
    const coupons = () => [reviewBox('couponBoxes'), note('할인권을 가상자산으로 바꾸는 교환은 두지 않아요. 포인트는 까까바 앱으로만 보내요.')];
    const gifts = () => [roomsBox((r) => sheet('선물 상품', note('가게마다 선물할 수 있는 상품을 켜고 꺼요. 이미 받은 선물은 그대로예요.'), r.shops.length ? h('ul', { class: 'gd-devices' }, ...r.shops.map((s) => brow(h('b', {}, raw(s.name || '-')), h('div', { class: 'adm-acts' }, featureOn('shoporders') ? actBtn('노출 정하기', 'btn--ghost btn--sm', async () => (await import('./mall-review.ts')).giftSheet(c, s.room)) : null)))) : note('아직 가게가 없어요.'))), orderBox('gift')];
    const aiTrip = () => [tips(), orderBox('trip'), sheet('AI 조언 정책', note('AI 기능을 켜고 끄는 일과 답장 조언 낱말은 공지 · 정책 설정에서 정해요.'), h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: to('policy') }, '공지 · 정책 설정 열기'))];
    const shops = () => {
      const out = h('div', { class: 'gd-page adm', style: 'padding:0' }, note('불러오는 중')), t = turn;
      void ask<Rooms>(c, { do: 'rooms' }).then(async (r) => {
        await askNicks(r.shops.flatMap((s) => s.owner ?? [])); if (t !== turn) return; const order = { wait: 0, hold: 1, ok: 2 }, put = (s: Rooms['shops'][number], state: 'ok' | 'hold', label: string) => actBtn(label, 'btn--ghost btn--sm', async () => { const why = state === 'hold' ? prompt(tr('이 가게를 보류할까요? 가게 찾기에서 보이지 않게 되고, 단골과의 대화와 받은 주문은 그대로예요. 사장님에게 보여 줄 이유를 적어 주세요.')) : ''; if (why === null) return; await ask(c, { do: 'shop', room: s.room, state, why: why.slice(0, 200) }); toast('가게 상태를 바꿨어요.'); await again(); });
        set(out, sheet('가게', r.shops.length ? h('ul', { class: 'gd-devices' }, ...r.shops.sort((a, b) => order[a.state] - order[b.state]).map((s) => brow(h('b', {}, raw(s.name || '-')), h('small', {}, raw(`${tr('사장님')} ${id(s.owner)} · `), h('span', {}, `단골 ${s.fans}명`)), tag(SHOPS[s.state], s.state === 'hold' ? 'stop' : s.state), h('div', { class: 'adm-acts' }, s.state !== 'ok' ? put(s, 'ok', s.state === 'wait' ? '승인하기' : '보류 풀기') : null, s.state !== 'hold' ? put(s, 'hold', '보류하기') : null, featureOn('shoporders') ? actBtn('선물 상품', 'btn--ghost btn--sm', async () => (await import('./mall-review.ts')).giftSheet(c, s.room)) : null)))) : note('아직 가게가 없어요.')),
          mallBox(), docBox(), orderBox());
      }, (e: Error) => { if (t === turn) set(out, h('p', { role: 'alert' }, e.message)); });
      return [out];
    };
    const notices = () => {
      const title = h('input', { class: 'inp', maxlength: 60 }), text = h('textarea', { class: 'inp', maxlength: 600 }), who = h('select', { class: 'inp' }, h('option', { value: 'all' }, '모두에게'), h('option', { value: 'shop' }, '판매자에게만')), list = h('div', {}, note('불러오는 중'));
      const kind = h('select', { class: 'inp' }, ...(['news', 'notice', 'ad'] as const).map((k) => h('option', { value: k }, KIND[k]))), link = h('input', { class: 'inp', maxlength: 400, placeholder: '#/me 또는 https://', autocomplete: 'off' }), pic = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' }), bell = h('input', { type: 'checkbox', role: 'switch', checked: true }), told = h('p', { role: 'status', class: 'muted' });
      who.onchange = kind.onchange = () => { if (kind.value === 'ad') who.value = 'all'; bell.disabled = who.value !== 'all'; };
      // 서버가 10명씩 보내고, 어디까지 보냈는지는 서버가 적는다. 화면을 닫으면 '알림 이어 보내기'로 남은 사람에게 보낸다
      const ring = async (id: number) => {
        let sent = 0; for (let bad = 0; ;) {
          try { const r = await ask<{ done: boolean; sent: number; at?: number; total?: number }>(c, { do: 'notice-push', id }); sent += r.sent; bad = 0; if (r.done) break; told.textContent = tr('알림 보내는 중: 회원 {1}명 가운데 {0}명까지 확인').replace('{0}', String(r.at)).replace('{1}', String(r.total)); }
          catch (e) { if (++bad > 3 || e instanceof NeedCode) throw e; await new Promise((go) => setTimeout(go, 5000)); }
        }
        told.textContent = sent ? tr('알림을 켠 회원 {0}명에게 보냈어요.').replace('{0}', String(sent)) : tr('더 보낼 회원이 없어요.');
      };
      const draw1 = async () => { const l = (await deskInfo(true)).notices; set(list, l.length ? h('div', {}, ...l.map((n: Notice) => h('div', { class: 'adm-row' }, noticeList([n]), h('div', { class: 'adm-tags' }, tag(n.to === 'all' ? '모두에게' : '판매자에게만', 'ok'), tag(KIND[n.kind], 'ok')), h('div', { class: 'adm-acts' }, n.to === 'all' && Date.now() - n.at < 7 * 86_400_000 ? actBtn('알림 이어 보내기', 'btn--ghost btn--sm', () => ring(n.id)) : null, actBtn('지우기', 'btn--ghost btn--sm', async () => confirmAction('이 공지를 지울까요?', async () => { await ask(c, { do: 'notice-del', id: n.id }); toast('공지를 지웠어요.'); await draw1(); dispatchEvent(new Event('kkb-ticker')); })))))) : note('아직 공지가 없어요.')); };
      void draw1();
      return [sheet('소식 쓰기', h('label', { class: 'field' }, '종류', kind), h('label', { class: 'field' }, '제목', title), h('label', { class: 'field' }, '누구에게', who), h('label', { class: 'field' }, '내용', text), h('label', { class: 'field' }, '그림 (선택)', pic), h('label', { class: 'field' }, '단추를 누르면 열 곳 (선택)', link), h('label', { class: 'sc-flip' }, h('span', {}, h('b', {}, '알림도 보내기'), h('small', {}, '앱을 닫은 회원에게도 알려요. 광고는 광고 받기에 동의한 회원에게만, 밤 9시부터 아침 8시까지는 보내지 않아요.')), bell), told, actBtn('소식 올리기', 'btn--block', async () => {
        if (!title.value.trim() || !text.value.trim()) throw new Error('제목과 내용을 적어 주세요.');
        const to = link.value.trim(); if (to && !/^(#\/|https:\/\/)[\x21-\x7e]*$/.test(to)) throw new Error('열 곳은 #/ 또는 https://로 시작하는 주소로 적어 주세요.');
        const f = pic.files?.[0], img = f ? await c.upload(jpegBlob(await shrinkKeep(f)), 'news.jpg') : '';
        const { id } = await ask<{ id?: number }>(c, { do: 'notice', title: title.value, body: text.value, to: who.value, kind: kind.value, ...(img && { img }), ...(to && { link: to }) }); title.value = text.value = link.value = pic.value = ''; pic.dispatchEvent(new Event('change', { bubbles: true })); toast('소식을 올렸어요.'); await draw1(); dispatchEvent(new Event('kkb-ticker'));
        if (id && bell.checked && who.value === 'all') await ring(id);
      }), note('모두에게 올린 소식은 톡 목록 맨 위의 까까바톡 소식에 남고, 광고가 아니면 14일 동안 위쪽에 흐르는 소식에도 나와요.')), sheet('올린 소식', list)];
    };
    const policy = () => {
      const p = readPolicy(st.policy), lock = !owner(), flip = (on: boolean, name: string, say: string) => { const el = h('input', { type: 'checkbox', role: 'switch', checked: on, disabled: lock }); return { el, row: h('label', { class: 'sc-flip' }, h('span', {}, h('b', {}, name), h('small', {}, say)), el) }; };
      const ai = flip(p.ai, 'AI 기능', '끄면 AI 비서, 요약, 번역, 답장 조언이 모든 사람에게서 바로 멈춰요.'), review = flip(p.review, '가게 심사', '켜면 새로 연 가게는 승인한 뒤에 가게 찾기에 나와요. 이미 열린 가게는 그대로예요.');
      const solo = flip(p.talkOnly, '톡만 열기', '켜면 모든 사람에게 톡, 친구, 마이만 보여요. 홈, 리워드, 예약은 숨겨요.'), closed = flip(p.inviteOnly, '초대받은 사람만 가입', '켜면 새로 가입하는 사람은 운영자의 초대 코드가 있어야 해요. 이미 가입한 사람은 그대로 써요.'), friendJoin = flip(p.friendJoin, '회원의 연락처 초대로도 가입', '위를 켰을 때, 회원이 연락처 초대로 보낸 링크로도 가입할 수 있어요. 링크 하나에 한 사람, 7일까지예요.');
      const words = (Object.entries(WORDS) as [keyof typeof WORDS, string][]).map(([k, n]) => { const el = h('input', { class: 'inp', maxlength: 120, value: p.words[k].join(', '), disabled: lock }); return { k, n, el }; });
      const fees = (Object.entries(FEES) as [keyof typeof FEES, string][]).map(([k, n]) => { const el = h('input', { class: 'inp', type: 'number', min: 0, max: 30, step: 0.1, inputmode: 'decimal', value: String(p.fee[k]), disabled: lock }); return { k, n, el }; });
      return [lock ? note('정책은 총관리자만 바꿀 수 있어요.') : null, pointsSheet(owner(), setTicket), videosSheet(owner()), sheet('비공개 시험', solo.row, closed.row, friendJoin.row), sheet('AI와 가게', ai.row, review.row), sheet('답장 조언 낱말', note('대화에 이 낱말이 나오면 알맞은 답장과 바로 가기를 보여 줘요. 기본 낱말에 더하는 것이고, 쉼표로 나눠 8개까지 적어요.'), ...words.map((w) => h('label', { class: 'field' }, w.n, w.el))),
        sheet('수수료율 (%)', note('0부터 30까지 적어요. 판매자센터의 매출 화면에서 셈해 보여 주기만 하고, 실제로 돈을 받거나 빼지 않아요.'), ...fees.map((f) => h('label', { class: 'adm-fee' }, h('span', {}, f.n), f.el))),
        sheet('늘 지키는 원칙', h('ul', {}, ...['전화번호는 프로필, 대화, 주문 어디에도 다른 사람에게 보이지 않아요.', '가게와의 대화와 주문 화면에는 광고를 넣지 않아요.', 'AI 조언은 동의한 사람에게만 나오고, 동의를 거두면 바로 멈춰요.', '포인트를 현금이나 가상자산으로 바꾸는 기능은 두지 않아요.'].map((x) => h('li', {}, x)))),
        lock ? null : actBtn('정책 저장', 'btn--block', async () => {
          const w = Object.fromEntries(words.map((x) => [x.k, wordsOf(x.el.value)])), fee = Object.fromEntries(fees.map((x) => [x.k, x.el.value.trim() === '' ? 0 : Number(x.el.value)]));
          if (Object.values(w).includes(null)) throw new Error('낱말은 8개까지, 하나에 12자까지 적을 수 있어요.');
          if (Object.values(fee).some((x) => !(x >= 0 && x <= 30) || Math.abs(x * 10 - Math.round(x * 10)) > 1e-6)) throw new Error('수수료율은 0부터 30까지, 소수 첫째 자리까지 적어 주세요.');
          await ask(c, { do: 'policy', ai: ai.el.checked, review: review.el.checked, talkOnly: solo.el.checked, inviteOnly: closed.el.checked, friendJoin: friendJoin.el.checked, words: w, fee }); setTalkOnly((await deskInfo(true)).talkOnly); toast('정책을 저장했어요.'); await again();
        })];
    };
    const admins = () => {
      const who = idInput(), change = async (d: 'add' | 'remove', u: string, done: string) => { const v = await ask<View>(c, { do: d, user: u }); toast(done); if (!v.role) { view = v; await draw(); } else await again(); };
      return [sheet('관리자', h('ul', { class: 'gd-devices' }, ...view.admins.map((a) => h('li', { class: 'talk-admin__row' }, h('b', {}, raw(id(a.user))), h('small', {}, ROLE[a.role]),
        a.role === 'admin' && (owner() || a.user === me) ? actBtn(a.user === me ? '그만두기' : '해제', 'btn--ghost btn--sm', async () => { if (await really('{0}님을 관리자에서 해제할까요?', a.user!)) await change('remove', a.user!, '관리자에서 해제했어요.'); }) : null))),
        ...(owner() ? [h('label', { class: 'field' }, '관리자로 지정할 아이디', who), actBtn('관리자로 지정', 'btn--block', async () => { const u = await target(who); if (await really('{0}님을 관리자로 지정할까요? 회원의 이용을 멈추고, 가게를 보류하고, 공지를 쓸 수 있게 돼요.', u)) await change('add', u, '관리자로 지정했어요.'); }), note('아이디를 모르면 ‘회원’ 화면에서 이름으로 찾아 ‘관리자로 지정’을 눌러요.'), note('관리자는 회원, 신고, 가게, 공지를 맡아요. 정책을 바꾸고 관리자를 지정하는 일은 총관리자만 할 수 있어요.')] : [])),
        view.two === undefined ? null : twoStep(),
        owner() ? guard() : null,
        sheet('관리 기록', view.log.length ? h('ul', { class: 'gd-devices' }, ...view.log.map((x) => brow(h('b', {}, DID[x.do] ?? raw(x.do)), h('small', {}, raw(`${x.by === 'server' ? tr('서버 PC') : id(x.by)}${x.user ? ` → ${id(x.user)}` : ''}${x.what ? ` · ${x.what}` : ''} · ${when(x.at * 1000)}`))))) : note('아직 기록이 없어요.'))];
    };
    const digits = () => h('input', { class: 'inp', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, 'aria-label': '인증 앱의 여섯 자리 숫자', placeholder: '000000' }), sendCode = (d: '2fa' | '2fa-off', i: HTMLInputElement) => { const code = i.value.replace(/\D/g, ''); if (code.length !== 6) throw new Error('숫자 여섯 자리를 적어 주세요.'); return ask(c, { do: d, code }); };
    /** 서버 지킴이: 파일 바뀜과 통신량. 총관리자만, 읽기만 */
    const guard = () => {
      const box = h('div', {}, note('불러오는 중이에요.'));
      type G = { off: boolean; stale?: boolean; broken?: boolean; message?: string; status?: { at?: number; alerts?: { level: string; text: string; at: number }[]; traffic?: { today?: { in: number; out: number; percent: number }; error?: string }; files?: { checkedAt?: number; count?: number; changedCount?: number; changed?: { set: string; path: string; what: string }[]; error?: string } } };
      const mb = (n: number) => `${(n / 1_048_576).toFixed(1)}MB`, WHAT: Record<string, string> = { changed: '바뀜', added: '새로 생김', removed: '없어짐' }, LEVEL: Record<string, string> = { high: '높음', mid: '중간', low: '낮음' };
      void ask<G>(c, { do: 'guard' }).then((g) => {
        if (g.off || !g.status) { set(box, note(g.message ?? '아직 켜지 않았어요')); return; }
        const s = g.status, al = s.alerts ?? [], t = s.traffic?.today, f = s.files;
        set(box, g.stale ? h('p', { class: 'talk-care', role: 'alert' }, '지킴이가 멈췄어요. 마지막 확인이 30분 넘게 지났어요.') : null,
          al.length ? h('ul', { class: 'gd-devices' }, ...al.map((x) => brow(h('b', {}, raw(x.text)), h('small', {}, `${LEVEL[x.level] ?? x.level} · ${new Date(x.at).toLocaleString()}`)))) : note('알림 없음. 정상이에요.'),
          t ? note(`오늘 통신량: 받음 ${mb(t.in)} · 보냄 ${mb(t.out)} · 한도의 ${t.percent}%`) : note(s.traffic?.error ?? '통신량 기록이 없어요.'),
          f ? note(f.error ?? `파일 ${f.count ?? 0}개 확인, 바뀐 것 ${f.changedCount ?? 0}개${f.checkedAt ? ` · ${new Date(f.checkedAt).toLocaleString()}` : ''}`) : null,
          f?.changed?.length ? h('ul', { class: 'gd-devices' }, ...f.changed.slice(0, 200).map((x) => brow(h('b', {}, raw(x.path)), h('small', {}, raw(`${x.set} · ${WHAT[x.what] ?? x.what}`))))) : null);
      }, (e) => set(box, note(e instanceof Error ? e.message : '불러오지 못했어요')));
      return sheet('서버 지킴이', box);
    };
    const twoStep = () => {
      const box = h('div', {}), i = digits();
      set(box, note(view.two ? '켜져 있어요. 로그인할 때마다, 그리고 12시간마다 인증 앱의 숫자를 물어요.' : '비밀번호를 빼앗겨도 관리자 화면은 열리지 않게 해요. 휴대폰에 인증 앱이 있어야 해요.'), view.two ? h('div', {}, i, actBtn('끄기', 'btn--ghost btn--block', async () => { await sendCode('2fa-off', i); toast('2단계 인증을 껐어요.'); await again(); })) : actBtn('2단계 인증 켜기', 'btn--block', async () => {
        const [{ key }, { qrImg }] = await Promise.all([ask<{ key: string }>(c, { do: '2fa-start' }), import('../ui/qr.ts')]), url = `otpauth://totp/KkakkabaTalk:${encodeURIComponent(id(me).replace(/^@/, ''))}?secret=${key}&issuer=KkakkabaTalk`;
        set(box, h('ol', {}, h('li', {}, '인증 앱에서 이 QR을 찍어 주세요. 이 휴대폰에 앱이 있으면 아래 단추를 눌러요.'), h('li', {}, '앱에 나온 여섯 자리 숫자를 적어 주세요.')), qrImg(url, '인증 앱에 넣을 QR', 200), h('a', { class: 'btn btn--ghost btn--block', href: url }, '이 휴대폰의 인증 앱에 넣기'), h('details', {}, h('summary', {}, '직접 적어 넣기'), h('code', { class: 'adm-key' }, raw(key.replace(/(.{4})(?=.)/g, '$1 ')))), i, actBtn('확인하고 켜기', 'btn--block', async () => { await sendCode('2fa', i); toast('2단계 인증을 켰어요.'); await again(); }), note('휴대폰을 잃어버리면 서버 PC에서만 끌 수 있어요.'));
      }));
      return sheet('2단계 인증', box);
    };
    const codes = () => [sheet('초대 코드', note('링크를 받은 사람은 가입한 뒤 나와 친구가 되고, 고른 단톡방에 바로 들어가요. 받은 사람이 다른 곳에 퍼뜨리지 않게 사람 수와 날짜를 알맞게 정해 주세요.'), codeBox(c, [...c.rooms.values()].filter((r) => !r.invite && isChat(r) && !r.encrypted && !!r.title.trim() && Object.values(r.members).some((m) => m.membership === 'join')), true))];
    const stats = () => { let k = 'app'; const box = h('div', { class: 'st' }), draw = () => set(box, pills('통계 고르기', [['app', '앱 전체', 0], ['member', '월정액 회원', 0]] as const, k, (x) => { k = x; draw(); }), k === 'app' ? insight('admin') : membershipAdmin(owner(), (id) => void openMember(id).catch((e: Error) => toast(e.message, 'err')))); draw(); return [box]; };
    /** 설정 화면은 열 때만 받는다 */
    const late = (f: (x: typeof import('./desk-settings.ts')) => HTMLElement) => { const box = h('div', {}, note('불러오는 중')); void import('./desk-settings.ts').then((x) => set(box, f(x)), (e: Error) => toast(e.message, 'err')); return box; };
    const SHOW: Record<Tab, () => Child[]> = { home, stats, desk, helps, fraud, shops, admins, ads, coupons, gifts, ai: aiTrip,
      members: () => [...members(), sheet('공개 게시판', note('회원 누구나 보고 쓰는 커뮤니티인 까까바톡 광장을 만들어요. 자유 게시판, 질문과 답, 정보·후기, 문의가 함께 생기고, 회원은 커뮤니티 탭의 [공개 게시판]으로 들어와요. 한 번만 누르면 돼요.'), actBtn('공개 게시판 만들기', 'btn--block', async () => { const sq = await import('./square.ts'), id = await sq.makeSquare(c); if (!id) return; await ask(c, { do: 'square', room: id }); toast('공개 게시판을 만들었어요.'); await sq.openSquare(c); })), roomsBox((r) => sheet('대화방', h('div', { class: 'sc-kpis' }, ...(Object.entries(ROOMS) as [keyof typeof ROOMS, string][]).map(([k, n]) => h('div', { class: 'sc-kpi' }, h('span', {}, n), h('b', {}, raw(num(r.count[k])))))), h('p', {}, `이 가운데 비밀 대화방은 ${r.locked}개예요.`), note('관리자는 방의 수만 볼 수 있고, 이름이나 대화 내용은 볼 수 없어요.'))), ...reports(), ...codes()],
      sales: () => [...sales(), reviewBox('moneyBoxes'), h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: to('policy') }, '수수료율 정하기')],
      company: () => [late((x) => x.companySheets((q) => ask(c, q), st.policy, owner()))], values: () => [late((x) => x.valueSheets(setTicket, owner()))],
      policy: () => [...notices(), ...policy()], widgets: () => { const box = h('div', {}); void import('../ui/widgets.ts').then((m) => set(box, m.widgetAdmin(async (plan) => { await ask(c, { do: 'widgets', plan }); await deskInfo(true); })), (e: Error) => toast(e.message, 'err')); return [sheet('화면 위젯', note('홈, 친구, 마이 화면에 놓을 위젯과 차례를 정해요. 회원이 직접 바꾼 화면은 그대로 두어요.'), box)]; } };
    const draw = async () => {
      turn++;
      if (!view.role) { set(root, sheet('관리자', h('p', {}, '관리자만 볼 수 있는 화면이에요.'))); return; }
      const all = () => { const m = openModal(h('div', { class: 'am-all' }, ...menu(() => { m.close(); })), { label: '관리 메뉴' }); };
      set(head, ...(tab === 'home' ? [] : [crumbs([['대시보드', to('home')], [GROUPS.find(([, ks]) => ks.includes(tab))![0], all], [TABS.find(([k]) => k === tab)![1]]])])); head.hidden = tab === 'home'; set(body, ...SHOW[tab]());
    };
    set(root, note('불러오는 중'));
    const start = (): Promise<void> => load().then(() => { set(root, head, body); return draw(); }).catch((e: Error) => {
      if (!(e instanceof NeedCode)) { set(root, sheet('관리자', h('p', {}, e.message))); return; }
      const i = digits(); set(root, sheet('2단계 인증', note('인증 앱에 지금 보이는 여섯 자리 숫자를 적어 주세요.'), i, actBtn('확인', 'btn--block', async () => { await sendCode('2fa', i); await start(); }))); i.focus();
    });
    void start();
    return root;
  };
  return talkPage('총괄 관리자', (c) => [box ??= build(c)]);
}
