/** 월정액 회원 (#/membership): 상태, 끝나는 날, 해지, 받은 혜택. 가입과 연장은 결제로만 되고, 결제는 회사와 계약한 뒤 서버가 켠다 */
import '../club.css';
import { api } from '../api/index.ts';
import { fmtNum, fmtWon, h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import type { Page } from '../ui/shell.ts';
import { canPay, offRate, type PayInfo } from '../pay/pay.ts';
import { btn } from '../mall/ui.ts';
import { bars, note, say } from '../stats/view.ts';
import { sure } from '../ui/sure.ts';

interface Perks { status: 'none' | 'active' | 'ending' | 'ended'; until: number | null; quitAt: number | null; periods: { from: number; to: number; paid: number }[]; count: number; saved: number; perks: { kind: 'win' | 'coupon'; title: string; saved: number; at: number }[] }
const STATUS: Record<Perks['status'], string> = { none: '아직 회원이 아니에요', active: '이용 중', ending: '해지했어요', ended: '기간이 끝났어요' };
const day = (ms: number) => new Date(ms).toLocaleDateString(locale(), { dateStyle: 'medium' }), sheet = (title: string, ...body: Parameters<typeof set> extends [unknown, ...infer R] ? R : never) => { const s = h('section', { class: 'sheet st-panel' }, h('h3', {}, title)); s.append(...body.filter((x) => x !== null && x !== undefined && x !== false).map((x) => typeof x === 'object' ? x : tr(String(x)))); return s; };

export function membershipPage(): Page {
  const el = h('div', { class: 'club st-page' }, h('div', { class: 'skeleton' }));
  const load = async () => {
    const [p, i] = await Promise.all([api.raw<Perks>('GET', '/v1/membership/perks'), featureOn('pay') ? api.raw<PayInfo>('GET', '/v1/pay/info').catch(() => null) : null]), on = p.status === 'active' || p.status === 'ending', pay = i && canPay(i);
    const total = p.periods.find((x) => x.from <= Date.now() && x.to > Date.now()), left = on && p.until ? Math.ceil((p.until - Date.now()) / 86_400_000) : 0;
    const buy = async () => { await (await import('./pay.ts')).payFor('membership', '', undefined, () => void load().catch(() => {})); };
    set(el, h('section', { class: 'sheet st-panel st-member', 'data-on': on ? '1' : undefined }, h('span', {}, '월정액 회원'), h('b', { class: 'st-mid' }, STATUS[p.status]),
      on && p.until ? h('p', {}, raw(say(p.status === 'ending' ? '{0}까지 혜택을 쓸 수 있어요. ({1}일 남음)' : '{0}까지예요. ({1}일 남음)', day(p.until), left))) : i ? h('p', {}, raw(say('한 달 {0}', fmtWon(i.membership.price)))) : null,
      on && total ? h('progress', { max: total.to - total.from, value: Date.now() - total.from, 'aria-label': '이번 달 지난 날' }) : null,
      pay ? btn(on ? '한 달 더 이어서 쓰기' : '월정액 시작하기', 'btn--block', buy) : on ? null : h('p', {}, '결제를 준비하고 있어요. 열리면 여기에서 시작할 수 있어요.')),
    sheet('회원 혜택', h('ul', { class: 'st-perks' }, h('li', {}, h('b', {}, '낙찰받은 뒤 더 싸게'), h('span', {}, i ? raw(say('낙찰한 상품을 정가에서 {0}% 깎아 드려요. 회원이 아니면 {1}%예요.', offRate(i.membership.payPermille.member), offRate(i.membership.payPermille.normal))) : '낙찰한 상품을 한 번 더 깎아 드려요.')),
      h('li', {}, h('b', {}, '회원 전용 할인권'), h('span', {}, '가게가 회원에게만 주는 할인권이 저절로 들어와요.')), h('li', {}, h('b', {}, '입찰은 누구나 무료'), h('span', {}, '월정액이 아니어도 똑같이 입찰할 수 있어요.')))),
    sheet('받은 혜택', p.count ? h('div', { class: 'st-two' }, h('div', {}, h('span', {}, '아낀 돈'), h('b', { class: 'num' }, fmtWon(p.saved))), h('div', {}, h('span', {}, '받은 횟수'), h('b', { class: 'num' }, raw(say('{0}번', fmtNum(p.count)))))) : null,
      p.perks.length ? h('ul', { class: 'st-ads' }, ...p.perks.map((x) => h('li', { class: 'st-row' }, h('span', {}, h('b', {}, raw(x.title)), h('br'), h('small', {}, x.kind === 'win' ? '낙찰 할인' : '할인권', raw(` · ${day(x.at)}`))), h('b', { class: 'num' }, raw(`-${fmtWon(x.saved)}`))))) : note('혜택을 쓰면 얼마를 아꼈는지 여기에 쌓여요.')),
    p.periods.length ? sheet('이용 기간', h('ul', { class: 'st-ads' }, ...p.periods.map((x) => h('li', { class: 'st-row' }, h('span', { class: 'num' }, raw(`${day(x.from)} ~ ${day(x.to)}`)), h('b', { class: 'num' }, fmtWon(x.paid))))), featureOn('pay') ? h('a', { class: 'btn btn--ghost btn--block', href: '#/pay' }, '결제 내역') : null) : null,
    on ? sheet(p.status === 'ending' ? '해지를 되돌릴까요?' : '해지', note(p.status === 'ending' ? '되돌리면 끝나기 전에 다시 알려 드려요. 돈이 저절로 빠져나가지는 않아요.' : '저절로 다시 결제되지 않아요. 해지하면 끝나는 날까지 혜택을 쓰고, 이어 쓰라는 알림을 받지 않아요.'),
      btn(p.status === 'ending' ? '해지 되돌리기' : '해지하기', 'btn--ghost btn--block', async () => { const quit = p.status === 'active'; if (quit && !await sure(tr('월정액을 해지할까요? 끝나는 날까지는 그대로 쓸 수 있어요.'))) return; await api.raw('POST', `/v1/membership/${quit ? 'quit' : 'resume'}`, {}); toast(quit ? '해지했어요.' : '해지를 되돌렸어요.'); await load(); })) : null);
  };
  void load().catch(() => set(el, h('section', { class: 'sheet st-empty' }, h('b', {}, '업데이트 중이에요'), h('p', {}, '조금 뒤에 다시 이용해 주세요.'))));
  return { el, title: '월정액 회원' };
}

/* ── 관리자 ── */
interface Admin { on: boolean; payOn: boolean; winPermille: number; normalPermille: number; active: number; ending: number; soon: number; ended30: number; kept30: number; perks30: number; saved30: number; daily: { day: string; n: number }[]; members: { id: string; name: string; status: Perks['status']; until: number; months: number }[] }
export function membershipAdmin(owner: boolean, openMember: (id: string) => void): HTMLElement {
  const el = h('div', { class: 'st' }, h('div', { class: 'skeleton' }));
  const load = async () => {
    const [d, { plot }] = await Promise.all([api.raw<Admin>('GET', '/v1/mall/review/membership'), import('../stats/view.ts')]), tile = (k: string, v: string) => h('div', {}, h('span', {}, k), h('b', { class: 'num' }, raw(v)));
    const rate = h('input', { class: 'inp num', type: 'number', min: 90, max: 99, step: .1, value: offRate(d.winPermille), disabled: !owner, 'aria-label': '회원 낙찰 할인율 (%)' });
    let q: Perks['status'] | '' = ''; const list = h('ul', { class: 'st-ads' }), pick = h('select', { class: 'inp', 'aria-label': '상태' }, ...([['', '모든 상태'], ['active', '이용 중'], ['ending', '해지했어요'], ['ended', '기간이 끝났어요']] as const).map(([v, t]) => h('option', { value: v }, t)));
    const draw = () => { const rows = d.members.filter((m) => !q || m.status === q); set(list, ...rows.slice(0, 200).map((m) => h('li', {}, h('a', { href: '#/talk-admin', onclick: (e: Event) => { e.preventDefault(); openMember(m.id); } }, h('b', {}, raw(m.name)), h('small', {}, STATUS[m.status], raw(` · ${day(m.until)} · ${say('{0}달째', m.months)}`))))), rows.length ? null : h('li', {}, note('해당하는 회원이 없어요.'))); };
    pick.onchange = () => { q = pick.value as typeof q; draw(); }; draw();
    set(el, d.on && d.payOn ? null : h('p', { class: 'notice' }, '결제가 꺼져 있어서 지금은 아무도 월정액을 시작할 수 없어요. 결제 회사와 계약한 뒤에 켜요.'),
      sheet('월정액 회원', h('b', { class: 'st-big num' }, raw(fmtNum(d.active))), note('지금 이용 중인 회원 수예요. 아래 그래프는 최근 90일이에요.'), plot('line', d.daily.map((x) => x.n), d.daily.map((x) => new Intl.DateTimeFormat(locale(), { month: 'numeric', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${x.day}T00:00:00Z`))), tr('월정액 회원')),
        h('div', { class: 'st-tiles is-flat' }, tile('7일 안에 끝남', fmtNum(d.soon)), tile('해지한 회원', fmtNum(d.ending)), tile('30일 동안 준 혜택', say('{0}번', fmtNum(d.perks30))), tile('30일 동안 깎아 준 돈', fmtWon(d.saved30)))),
      sheet('이어서 쓴 회원', d.ended30 ? bars([{ name: say('최근 30일에 끝난 {0}명 가운데', fmtNum(d.ended30)), n: d.kept30, text: say('{0}명', fmtNum(d.kept30)) }], false, d.ended30) : note('최근 30일에 기간이 끝난 회원이 없어요.')),
      sheet('회원 낙찰 할인율 (%)', note(tr('회원이 아닌 사람은 {0}% 깎아요. 회원은 그보다 적게 깎을 수 없고 99%까지예요.').replace('{0}', String(offRate(d.normalPermille)))), rate, owner ? btn('저장', 'btn--block', async () => { const v = Math.round(1000 - Number(rate.value) * 10); if (!rate.value || v < 10 || v > 100) throw new Error(tr('90부터 99까지 적어 주세요.')); await api.raw('POST', '/v1/mall/review/membership', { winPermille: v }); toast('저장했어요. 바꾼 기록이 남아요.'); }) : note('총관리자만 바꿀 수 있어요.')),
      sheet('회원 목록', pick, list));
  };
  void load().catch(() => set(el, h('section', { class: 'sheet' }, note('월정액 현황을 불러오지 못했어요. 쇼핑 서버를 확인해 주세요.')))); return el;
}
