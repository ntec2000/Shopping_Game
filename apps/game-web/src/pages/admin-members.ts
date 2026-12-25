/** 관리자 회원 관리(쇼핑 서버): 가입 현황, 회원 목록(공통 목록 틀), 한 명 보기. 권한은 서버가 다시 확인한다 */
import { WHY } from '../ui/withdraw.ts';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { api } from '../api/index.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn, avatar } from '../talk/session.ts';
import { listFrame } from '../ui/list-frame.ts';
import { bcell } from '../ui/board-row.ts';

interface Row { id: string; talkId: string; name: string; avatar: string | null; joinedAt: number | null; lastAt: number | null; method: string; points: number; status: 'ok' | 'suspended'; admin: boolean; seller: boolean }
interface Stats { total: number; today: number; week: number; month: number; withdrawn: number; leaving?: { counts: Record<string, number>; notes: { why: string; note: string; day: string }[] }; byMethod: Record<string, number>; daily: { day: string; n: number }[]; recent: Row[] }
interface Detail { member: Row & { bio: string }; points: { amount: number; reason: string; at: number }[]; shop: { id: string; status: string; name: string | null } | null; orders: number; reports: number;
  sanctions: { kind: string; reason: string; at: number; until: number | null; lifted: boolean }[]; memo: string; can: { points: boolean; csv: boolean; suspend: boolean } }

const BASE = '/v1/mall/review/members', day = (ms: number | null) => ms ? new Date(ms).toLocaleDateString(locale()) : '-', P = (n: number) => `${n.toLocaleString()}P`;
const ask = (q: string) => (prompt(tr(q)) ?? '').trim();
const label = (r: Row) => [r.status === 'suspended' ? tr('이용 정지') : '', r.admin ? tr('관리자') : '', r.seller ? tr('판매자') : ''].filter(Boolean).join(' · ');

async function points(ids: string[]) {
  const n = Number(ask('더할 포인트를 적어 주세요. 뺄 때는 앞에 - 를 붙여요. (예: 500, -200)'));
  if (!Number.isInteger(n) || !n) return;
  const reason = ask('까닭을 적어 주세요. 관리 기록에 남아요.'); if (!reason) return;
  if (!confirm(tr('{0}명에게 {1}를 적용할까요?').replace('{0}', String(ids.length)).replace('{1}', P(n)))) return;
  const r = await api.raw<{ done: number }>('POST', `${BASE}/points`, { ids, amount: n, reason }); toast(tr('{0}명에게 적용했어요.').replace('{0}', String(r.done)));
}
async function suspend(ids: string[], on: boolean) {
  const reason = ask(on ? '정지하는 까닭을 적어 주세요. 관리 기록에 남아요.' : '정지를 푸는 까닭을 적어 주세요. 관리 기록에 남아요.'); if (!reason) return;
  const days = on ? Number(ask('며칠 동안 정지할까요? (1, 3, 7, 30 / 풀 때까지는 0)')) : 0;
  if (on && ![0, 1, 3, 7, 30].includes(days)) { toast(tr('1, 3, 7, 30, 0 가운데 골라 주세요.'), 'err'); return; }
  if (!confirm(tr(on ? '{0}명의 쇼핑·포인트 이용을 정지할까요?' : '{0}명의 정지를 풀까요?').replace('{0}', String(ids.length)))) return;
  await api.raw('POST', `${BASE}/suspend`, { ids, on, reason, days }); toast(tr(on ? '정지했어요.' : '정지를 풀었어요.'));
}

/** 한 명 보기. id는 회원 번호나 톡 아이디(@…) */
export async function openMember(id: string, done: () => void = () => {}) {
  const d = await api.raw<Detail>('GET', id.startsWith('@') ? `${BASE}/by-talk?id=${encodeURIComponent(id)}` : `${BASE}/${id}`), m = d.member;
  const memo = h('textarea', { class: 'inp', rows: 3, maxlength: 1000, 'aria-label': tr('관리자 메모') }) as HTMLTextAreaElement; memo.value = d.memo;
  const kv = (k: string, v: string) => h('div', { class: 'adm-row' }, h('small', {}, tr(k)), h('b', {}, raw(v)));
  const active = m.status === 'suspended';
  const box = h('div', { class: 'adm sheet' },
    h('div', { class: 'lf-open', style: 'cursor:default' }, avatar(m.name, undefined, m.talkId), h('b', {}, raw(m.name)), h('span', {}, raw(label(m))), h('small', {}, raw(m.talkId))),
    m.bio ? h('p', {}, raw(m.bio)) : null,
    h('div', { class: 'lf-stats' }, kv('가입', day(m.joinedAt)), kv('가입 방법', tr(m.method)), kv('마지막 접속', day(m.lastAt)), kv('포인트', P(m.points)), kv('주문', String(d.orders)), kv('받은 신고', String(d.reports))),
    d.shop ? kv('가게', `${d.shop.name ?? '-'} (${d.shop.status})`) : null,
    h('p', { class: 'muted' }, tr('전화번호·이메일·비밀번호·대화 내용은 이 서버에 없어서 보이지 않아요.')),
    h('h3', {}, tr('포인트 내역')), d.points.length ? h('ul', { class: 'gd-devices' }, ...d.points.map((p) => h('li', { class: 'adm-row' }, h('b', {}, raw(`${p.amount > 0 ? '+' : ''}${P(p.amount)}`)), h('small', {}, raw(`${p.reason} · ${day(p.at)}`))))) : h('p', { class: 'muted' }, tr('내역이 없어요.')),
    h('h3', {}, tr('제재 기록')), d.sanctions.length ? h('ul', { class: 'gd-devices' }, ...d.sanctions.map((s) => h('li', { class: 'adm-row' }, h('b', {}, raw(`${s.kind} · ${s.reason}`)), h('small', {}, raw(`${day(s.at)}${s.until ? ` ~ ${day(s.until)}` : ''}${s.lifted ? ` · ${tr('풀림')}` : ''}`))))) : h('p', { class: 'muted' }, tr('기록이 없어요.')),
    h('label', { class: 'field' }, tr('관리자 메모 (회원에게 보이지 않아요)'), memo),
    h('div', { class: 'adm-acts' },
      actBtn('메모 저장', 'btn--sm', async () => { await api.raw('POST', `${BASE}/${m.id}/memo`, { memo: memo.value }); toast(tr('저장했어요.')); }),
      d.can.points ? actBtn('포인트 더하기·빼기', 'btn--ghost btn--sm', async () => { await points([m.id]); modal.close(); done(); }) : null,
      d.can.suspend ? actBtn(active ? '정지 풀기' : '이용 정지', 'btn--ghost btn--sm', async () => { await suspend([m.id], !active); modal.close(); done(); }) : null));
  const modal = openModal(box, { label: m.name });
}

const why = (k: string) => tr(WHY.find(([id]) => id === k)?.[1] ?? k);
export function memberSheets(owner: boolean): HTMLElement[] {
  const stats = h('div', {}, h('p', { class: 'muted' }, tr('불러오는 중…')));
  void api.raw<Stats>('GET', `${BASE}/stats`).then((s) => {
    const max = Math.max(1, ...s.daily.map((d) => d.n));
    set(stats, h('div', { class: 'lf-stats' }, ...([['오늘', s.today], ['7일', s.week], ['30일', s.month], ['전체', s.total], ['탈퇴', s.withdrawn]] as const).map(([k, v]) => h('div', {}, h('small', {}, tr(k)), h('b', {}, v.toLocaleString())))),
      h('div', { class: 'lf-bars', role: 'img', 'aria-label': tr('최근 30일 날마다 가입한 사람 수') }, ...s.daily.map((d) => h('i', { style: `height:${Math.round(d.n / max * 100)}%`, title: `${d.day} ${d.n}` }))),
      h('p', { class: 'muted' }, raw(Object.entries(s.byMethod).map(([k, v]) => `${tr(k)} ${v.toLocaleString()}`).join(' · '))),
      s.leaving && Object.keys(s.leaving.counts).length ? h('section', { class: 'lf-why' }, h('h3', {}, tr('탈퇴한 이유 (최근 1년)')), h('ul', { class: 'gd-devices' }, ...Object.entries(s.leaving.counts).map(([k, v]) => h('li', { class: 'adm-row' }, h('b', {}, why(k)), h('small', {}, raw(tr('{0}명').replace('{0}', v.toLocaleString())))))),
        ...s.leaving.notes.map((n) => h('p', { class: 'muted' }, raw(`${n.day} · ${why(n.why)} · ${n.note}`)))) : null,
      h('h3', {}, tr('최근 가입')), h('ul', { class: 'gd-devices' }, ...s.recent.map((r) => h('li', { class: 'adm-row' }, h('b', {}, raw(r.name)), h('small', {}, raw(`${r.talkId} · ${day(r.joinedAt)}`))))));
  }, (e: Error) => set(stats, h('p', { role: 'alert' }, e.message)));
  const frame = listFrame<Row>({
    label: '회원', key: (r) => r.id, open: (r) => { void openMember(r.id, () => void frame.reload()).catch((e: Error) => toast(e.message, 'err')); },
    filters: [['', '전체'], ['new', '새 회원'], ['inactive', '오래 안 씀'], ['reported', '신고됨'], ['suspended', '정지'], ['seller', '판매자'], ['admin', '관리자']],
    sorts: [['join', '가입 순'], ['last', '최근 접속 순'], ['points', '포인트 많은 순'], ['name', '이름 순']],
    load: (q) => api.raw<{ rows: Row[]; total: number; pageSize: number }>('GET', `${BASE}?${new URLSearchParams({ q: q.q, filter: q.filter, sort: q.sort, page: String(q.page) })}`),
    heads: [['이름'], ['아이디', true], ['포인트'], ['접속', true], ['상태']],
    cells: (r) => [bcell(h('b', {}, raw(r.name))), bcell(raw(r.talkId), true), bcell(raw(P(r.points))), bcell(raw(r.lastAt ? new Date(r.lastAt).toLocaleDateString(locale(), { month: '2-digit', day: '2-digit' }) : '-'), true), h('span', { class: 'adm-tag', 'data-s': r.status === 'suspended' ? 'stop' : 'ok' }, raw(r.status === 'suspended' ? tr('이용 정지') : r.admin ? tr('관리자') : r.seller ? tr('판매자') : tr('정상')))],
    bulk: [...(owner ? [{ label: '포인트', run: (x: Row[]) => points(x.map((r) => r.id)) }] : []), { label: '이용 정지', run: (x: Row[]) => suspend(x.map((r) => r.id), true) }, { label: '정지 풀기', run: (x: Row[]) => suspend(x.map((r) => r.id), false) }],
  });
  const csv = owner ? actBtn('표로 받기 (CSV)', 'btn--ghost btn--sm', async () => {
    if (!confirm(tr('모든 회원을 표로 받을까요? 받은 기록이 남아요. 전화번호·이메일은 들어가지 않아요.'))) return;
    const { csv: text } = await api.raw<{ csv: string }>('GET', `${BASE}/csv`);
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: `members-${new Date().toISOString().slice(0, 10)}.csv` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }) : null;
  return [h('section', { class: 'sheet' }, h('h2', {}, tr('가입 현황')), stats), h('section', { class: 'sheet' }, h('h2', {}, tr('회원 목록 (포인트·메모·이용 정지)')), frame.el, csv)];
}
