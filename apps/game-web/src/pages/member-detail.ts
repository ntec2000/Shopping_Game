/** 관리자 회원 상세. 2단계 인증을 맞힌 관리자만 열리고, 열 때마다 서버가 기록한다. 신상은 가린 채로 오고 총관리자만 까닭을 적고 펼친다.
 *  회원이 동의하지 않은 값은 서버가 보내지 않는다. 화면 캡처는 웹에서 막을 수 없어 보는 사람 아이디를 옅게 깔아 둔다 */
import './member-detail.css';
import { api } from '../api/index.ts';
import { INTERESTS } from '../mall/ad-slots.ts';
import { earnedBox } from '../stats/earned-box.ts';
import type { Earned } from '../stats/earned.ts';
import { say } from '../stats/view.ts';
import { readMark } from '../talk/marks-data.ts';
import { actBtn, avatar } from '../talk/session.ts';
import { bfacts } from '../ui/board-row.ts';
import { fmtNum, h, locale, raw, set, toast, tr, type Child } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { askApp, inApp } from '../ui/app-shell.ts';
import { insignia, RANKS } from '../ui/rank.ts';
import { BASE, P, day, label, points, suspend, type Row } from './admin-members.ts';
import { grid, rankStep } from './member-days.ts';

/** 관리자 화면이 빌려 주는 것: 톡 관리 요청, 보는 사람, 톡 프로필 사진 */
export interface Desk { ask<T>(q: Record<string, unknown>): Promise<T>; me: string; photo(id: string): Promise<string | undefined> }
type FactKey = 'sex' | 'born' | 'region' | 'interests';
interface Detail { member: Row & { bio: string }; points: { amount: number; reason: string; at: number }[]; shop: { id: string; status: string; name: string | null } | null; orders: number; reports: number;
  sanctions: { kind: string; reason: string; at: number; until: number | null; lifted: boolean }[]; memo: string; can: { points: boolean; csv: boolean; suspend: boolean };
  // 새 서버에서만
  rank?: { rank: number; earned: number; at: number[] } | null; earned?: Earned; facts?: { key: FactKey; agreedMs: number | null; value?: string }[]; seen?: { by: string; at: number }[] }
interface Person { agreed: boolean; agreedMs: number | null; row: { name: string; phone: string; birth: string; addr: string } | null; open: boolean; canOpen: boolean; terms: { v: string | null; at: number | null }; opt: Record<'loc' | 'mkt' | 'ads' | 'night', number | null> }

const FACT: Record<FactKey, string> = { sex: '성별', born: '태어난 해', region: '지역', interests: '관심사' };
const OPT = { loc: '위치 보내기', mkt: '마케팅에 개인정보 쓰기', ads: '광고 받기', night: '밤에 광고 받기' } as const;
const note = (t: string) => h('p', { class: 'muted' }, t), when = (at: number) => new Date(at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
const card = (title: string, ...x: Child[]) => h('section', { class: 'mv-card' }, h('h3', {}, title), ...x);
const agreed = (at: number | null) => raw(at ? `${tr('동의함')} · ${day(at)}` : tr('동의하지 않음'));
const factText = (k: FactKey, v: string) => k === 'sex' ? tr(v === 'f' ? '여성' : '남성') : k === 'interests' ? v.split(',').map((x) => tr(INTERESTS.find(([id]) => id === x)?.[1] ?? x)).join(', ') : k === 'region' ? tr(v) : v;

/** 서명표의 대상. 서버 Members::ticketFor와 같은 계산 */
async function ticketFor(id: string): Promise<string> { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`member:${id}`)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 32); }
async function load(desk: Desk, id: string): Promise<Detail> {
  // 2단계 인증이 없으면 여기서 멈춘다. 서버는 인증을 먼저 보고 나서 서명 열쇠가 없다고(DISABLED) 답한다
  const ticket = await desk.ask<{ ticket: string }>({ do: 'shopdoc-ticket', doc: await ticketFor(id), act: 'view' }).then((r) => r.ticket, (e: Error & { code?: unknown }) => { if (e.code !== 'DISABLED') throw e; return ''; });
  if (ticket) try { return await api.raw<Detail>('POST', `${BASE}/view`, { id, ticket }); }
  catch (e) { if ((e as { status?: number }).status !== 404) throw e; } // 옛 서버에는 view 주소가 없다
  return api.raw<Detail>('GET', id.startsWith('@') ? `${BASE}/by-talk?id=${encodeURIComponent(id)}` : `${BASE}/${id}`);
}

function rankCard(d: Detail): HTMLElement {
  const box = card('계급'), show = (i: number, more: Child) => set(box, h('h3', {}, '계급'), h('div', { class: 'mv-rank' }, insignia(i), h('div', {}, h('b', {}, RANKS[i]![0]), more)));
  if (d.rank) {
    const s = rankStep(d.rank), bar = h('i', {}); bar.style.setProperty('--w', String(s.part));
    show(d.rank.rank, h('div', {}, h('div', { class: 'mv-bar', 'aria-hidden': 'true' }, bar), h('small', { class: 'num' }, raw(s.left === null ? say('활동으로 모은 포인트 {0}P', fmtNum(d.rank.earned)) : `${say('활동으로 모은 포인트 {0}P', fmtNum(d.rank.earned))} · ${say('{0}까지 {1}P', tr(RANKS[d.rank.rank + 1]![0]), fmtNum(s.left))}`))));
  } else { // 옛 서버: 이름 옆 표시와 같은 답으로 계급만
    box.hidden = true;
    void api.raw<{ rows: Record<string, unknown> }>('POST', '/v1/badges/marks', { ids: [d.member.talkId] }).then((r) => { const k = readMark(r.rows[d.member.talkId]); if (k) { show(k.rank, null); box.hidden = false; } }, () => {});
  }
  return box;
}
function daysCard(e: Earned): HTMLElement {
  const g = grid(e);
  return card('최근 12주 활동한 날', h('div', { class: 'mv-days', role: 'img', 'aria-label': say('84일 가운데 {0}일 활동했어요', g.active) }, ...g.cells.map((c) => h('i', { 'data-n': c.level || undefined, title: `${c.date} ${fmtNum(c.points)}P` }))),
    h('p', { class: 'mv-key', 'aria-hidden': 'true' }, '적음', ...[0, 1, 2, 3, 4].map((n) => h('i', { 'data-n': n || undefined })), '많음'), h('p', { class: 'muted' }, raw(say('84일 가운데 {0}일 활동했어요', g.active))));
}
function personCard(desk: Desk, id: string): HTMLElement {
  const box = card('신상', note('불러오는 중…'));
  const get = async (more: Record<string, unknown> = {}) => {
    const p = await desk.ask<Person>({ do: 'person', user: id, ...more }), r = p.row, v = (s: string) => raw(s || '-');
    set(box, h('h3', {}, '신상'), r ? bfacts([['이름 (실명)', v(r.name)], ['전화번호', v(r.phone)], ['생년월일', v(r.birth)], ['주소', v(r.addr)]]) : note('회원이 정보를 모으고 쓰는 데 동의하지 않아 보이지 않아요.'),
      r && !p.open && p.canOpen ? actBtn('가린 정보 펼쳐 보기', 'btn--ghost btn--sm', async () => { const why = (prompt(tr('펼쳐 보는 까닭을 적어 주세요. 열람 기록에 남아요.')) ?? '').trim(); if (why) await get({ open: true, why }); }) : null,
      r && !p.canOpen ? note('가린 정보는 총관리자만 펼쳐 볼 수 있어요.') : null, note('주민등록번호는 받지 않아요. 대화 내용과 비밀번호는 관리자도 볼 수 없어요.'),
      h('h3', {}, '동의 상태'), bfacts([['약관', agreed(p.terms.at)], ['내 정보', agreed(p.agreedMs)], ...(Object.keys(OPT) as (keyof typeof OPT)[]).map((k): [string, Child] => [OPT[k], agreed(p.opt[k])])]));
  };
  void get().catch((e: Error & { code?: unknown }) => set(box, h('h3', {}, '신상'), note(e.code === 'BAD_REQUEST' ? '업데이트 중이에요. 새 서버를 설치하면 보여요.' : e.message)));
  return box;
}

/** 한 명 보기. id는 회원 번호나 톡 아이디(@…) */
export async function openMember(desk: Desk, id: string, done: () => void = () => {}): Promise<void> {
  const d = await load(desk, id), m = d.member, active = m.status === 'suspended', state = label(m), face = h('span', {}, avatar(m.name, undefined, m.talkId));
  void desk.photo(m.talkId).then((x) => { if (x) set(face, avatar(m.name, x, m.talkId)); }, () => {});
  const memo = h('textarea', { class: 'inp', rows: 3, maxlength: 1000 }) as HTMLTextAreaElement; memo.value = d.memo;
  const tile = (k: string, v: string) => h('div', {}, h('small', {}, k), h('b', { class: 'num' }, raw(v))), more = (title: string, rows: HTMLElement[], none: string) => h('details', {}, h('summary', {}, title), rows.length ? h('ul', { class: 'gd-devices' }, ...rows) : note(none));
  const box = h('div', { class: 'mv adm', oncopy: (e: Event) => { if (!(e.target instanceof HTMLTextAreaElement)) e.preventDefault(); } },
    h('div', { class: 'mv-wm', 'aria-hidden': 'true' }, raw(`${desk.me.split(':')[0]} ${when(Date.now())} `.repeat(120))),
    h('p', { class: 'muted' }, '이 화면을 연 기록이 남아요. 회원 문의를 처리하는 데만 써 주세요.'),
    h('div', { class: 'mv-head' }, face, h('div', {}, h('b', {}, raw(m.name)), h('small', {}, raw(m.talkId)), state ? h('span', { class: 'adm-tag', 'data-s': active ? 'stop' : 'ok' }, raw(state)) : null, m.bio ? h('small', {}, raw(m.bio)) : null)),
    rankCard(d),
    h('div', { class: 'lf-stats' }, tile('가입', day(m.joinedAt)), tile('가입 방법', tr(m.method)), tile('마지막 접속', day(m.lastAt)), tile('포인트', P(m.points)), tile('주문', fmtNum(d.orders)), tile('받은 신고', fmtNum(d.reports)), d.shop ? tile('가게', `${d.shop.name ?? '-'} (${d.shop.status})`) : null),
    d.earned ? earnedBox(undefined, d.earned) : null, d.earned ? daysCard(d.earned) : null,
    personCard(desk, m.talkId),
    d.facts ? card('관심사와 통계 정보', bfacts(d.facts.map((f): [string, Child] => [FACT[f.key], f.value ? raw(factText(f.key, f.value)) : agreed(f.agreedMs)])), d.facts.some((f) => f.agreedMs && !f.value) ? note('회원은 이 값을 통계와 맞춤 광고에만 쓰기로 동의했어요. 그래서 값은 보이지 않고 동의했는지만 보여요.') : null) : null,
    more('포인트 내역', d.points.map((p) => h('li', { class: 'adm-row' }, h('b', { class: 'num' }, raw(`${p.amount > 0 ? '+' : ''}${P(p.amount)}`)), h('small', {}, raw(`${p.reason} · ${day(p.at)}`)))), '내역이 없어요.'),
    more('제재 기록', d.sanctions.map((s) => h('li', { class: 'adm-row' }, h('b', {}, raw(`${s.kind} · ${s.reason}`)), h('small', {}, raw(`${day(s.at)}${s.until ? ` ~ ${day(s.until)}` : ''}${s.lifted ? ` · ${tr('풀림')}` : ''}`)))), '기록이 없어요.'),
    d.seen ? more('이 회원을 열어 본 기록', d.seen.map((s) => h('li', { class: 'adm-row' }, h('b', {}, raw(s.by)), h('small', {}, raw(when(s.at))))), '기록이 없어요.') : null,
    h('label', { class: 'field' }, '관리자 메모 (회원에게 보이지 않아요)', memo),
    h('div', { class: 'adm-acts' },
      actBtn('메모 저장', 'btn--sm', async () => { await api.raw('POST', `${BASE}/${m.id}/memo`, { memo: memo.value }); toast(tr('저장했어요.')); }),
      d.can.points ? actBtn('포인트 더하기·빼기', 'btn--ghost btn--sm', async () => { await points([m.id]); modal.close(); done(); }) : null,
      d.can.suspend ? actBtn(active ? '정지 풀기' : '이용 정지', 'btn--ghost btn--sm', async () => { await suspend([m.id], !active); modal.close(); done(); }) : null));
  if (inApp()) void askApp({ do: 'secure', on: true }); // 앱에서는 이 화면을 캡처할 수 없다. 웹은 막을 방법이 없어 흐린 표시만 넣는다
  const modal = openModal(box, { label: m.name, onClose: () => { if (inApp()) void askApp({ do: 'secure', on: false }); } });
}
