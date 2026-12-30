/** 판매자센터 '키워드 광고': 말과 광고 글을 신청하면 관리자가 승인한다. 승인되면 그 말과 맞는 관심사를 직접 고른 회원에게 보이고, 검색에서도 보인다. 대화 글은 보지 않는다 */
import { api, ApiFailure } from '../api/index.ts';
import { fmtNum, h, raw, set, toast, tr } from '../ui/dom.ts';
import { inp } from './editor.ts';
import { btn } from './ui.ts';
import { risky } from './ad-words.ts';
import { unproven } from './ad-copy.ts';
import { HOBBIES } from '../talk/app/likes.ts';
import '../talk/pick-ad.css';
import { featureOn } from '../ui/features.ts';
import { adHref, pairBox } from '../stats/shop-extra.ts';

/** 가게가 자주 쓸 관심사만 먼저 보인다. 나머지는 키워드 칸에 직접 적는다 */
const ADV_PICK = ['food', 'cafe', 'dessert', 'fashion', 'beauty', 'home', 'pet', 'baby', 'sports', 'travel', 'gifting', 'plants'];
interface Campaign { id: string; title: string; keywords: string[]; cpc: number; dailyLimit: number; state: string }
const STATE: Record<string, string> = { pending: '승인 기다림', active: '광고 중', paused: '멈춤', rejected: '거절됨' };
/** 화면에서 먼저 거르는 말(서버가 다시 막는다) */
// 서버(Campaigns::sensitive)와 같은 규칙. 미리 알려 주는 것일 뿐, 최종 판단은 서버가 한다

/** 광고 보고서: 최근 30일 광고별·날짜별 클릭과 쓴 포인트. 옛 서버면 칸이 사라진다 */
function report(): HTMLElement {
  const box = h('section', { class: 'sheet' }, h('h3', {}, '광고 보고서 (최근 30일)'), h('p', { class: 'muted' }, '불러오고 있어요.'));
  void api.raw<{ rows: { title: string; day: string; clicks: number; cost: number }[] }>('GET', '/v1/mall/ads/report?days=30').then(({ rows }) => {
    const sum = rows.reduce((a, r) => ({ clicks: a.clicks + r.clicks, cost: a.cost + r.cost }), { clicks: 0, cost: 0 });
    set(box, h('h3', {}, '광고 보고서 (최근 30일)'), h('p', {}, tr('누른 수 {0} · 쓴 포인트 {1}P').replace('{0}', fmtNum(sum.clicks)).replace('{1}', fmtNum(sum.cost))),
      rows.length ? h('table', { class: 'ka-rep' }, h('thead', {}, h('tr', {}, h('th', {}, '날짜'), h('th', {}, '광고'), h('th', {}, '누른 수'), h('th', {}, '포인트'))),
        h('tbody', {}, ...rows.map((r) => h('tr', {}, h('td', { class: 'num' }, r.day.slice(5)), h('td', {}, raw(r.title)), h('td', { class: 'num' }, fmtNum(r.clicks)), h('td', { class: 'num' }, fmtNum(r.cost)))))) : h('p', { class: 'muted' }, '아직 누른 사람이 없어요.'));
  }, () => box.remove());
  return box;
}
/** 견본: 관심사를 눌러 키워드를 넣고, 회원에게 어떻게 보이는지 바로 본다 */
function pickWords(title: HTMLElement, words: HTMLElement) {
  const box = (x: HTMLElement) => (x.matches('input') ? x : x.querySelector('input')) as HTMLInputElement, ti = box(title), wi = box(words);
  const now = () => [...new Set(wi.value.split(/[,，\n]/).map((x) => x.trim()).filter(Boolean))];
  const pick = h('div', { class: 'ka-pick', role: 'group', 'aria-label': '손님의 관심사로 고르기' }), see = h('div', { class: 'ka-see', 'aria-live': 'polite' });
  const draw = () => {
    const list = now(), who = HOBBIES.filter((x) => x[3].some((w) => list.some((k) => k.includes(w))));
    set(pick, ...ADV_PICK.map((id) => HOBBIES.find((x) => x[0] === id)!).map(([, icon, label, ws]) => { const on = ws.slice(0, 2).every((w) => list.includes(w)); return h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => {
      const next = on ? list.filter((w) => !ws.includes(w)) : [...new Set([...list, ...ws.slice(0, 2)])];
      if (next.length > 10) { toast('키워드는 10개까지예요. 하나를 빼고 골라 주세요.', 'err'); return; }
      const at = [...pick.children].indexOf(document.activeElement!); wi.value = next.join(', '); draw(); (pick.children[at] as HTMLElement | undefined)?.focus();
    } }, `${icon} `, tr(label)); }));
    set(see, h('b', {}, '회원에게 이렇게 보여요'), h('div', { class: 'pick' }, h('div', { class: 'pick-go' }, h('span', { class: 'pick-pic', 'aria-hidden': 'true' }, who[0]?.[1] ?? '✨'), h('span', { class: 'pick-t' }, h('span', { class: 'pick-tag' }, '광고'), h('b', {}, ti.value.trim() ? raw(ti.value.trim()) : '광고 글을 적으면 여기에 보여요'),
      h('small', {}, who.length ? tr('이 관심사를 고른 회원: {0}').replace('{0}', who.map((x) => tr(x[2])).join(', ')) : '맞는 관심사가 아직 없어요')))));
  };
  ti.addEventListener('input', draw); wi.addEventListener('input', draw); draw();
  return { pick, see, draw };
}
export function keywordAds(): HTMLElement {
  const box = h('div', {}, h('p', { class: 'muted' }, '불러오고 있어요.'));
  const title = inp('광고 글', '', { maxlength: 40, placeholder: '예: 골목 수제 돈가스, 점심 할인' }), words = inp('키워드 (쉼표로 나눠 10개까지)', '', { maxlength: 300, placeholder: '예: 돈가스, 점심, 혼밥' });
  const cpc = inp('검색에서 한 번 누를 때 (P)', '10', { type: 'number', min: 1, max: 100000 }), limit = inp('하루 최대 (P)', '1000', { type: 'number', min: 1, max: 100000000 });
  const helper = api.mode === 'http' ? null : pickWords(title, words); // 견본: 연습용에서만 보인다. 진짜 신청 칸은 그대로
  const load = async () => {
    let list: Campaign[];
    try { list = (await api.raw<{ campaigns: Campaign[] }>('GET', '/v1/mall/ads/campaigns')).campaigns; }
    catch (e) { set(box, h('p', { class: 'muted' }, e instanceof ApiFailure && e.status === 404 ? '업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.' : '잠시 후 다시 시도해 주세요.')); return; }
    const send = btn('신청하기', 'btn--block', async () => {
      const t = title.value.trim(), k = [...new Set(words.value.split(/[,，\n]/).map((x) => x.trim()).filter((x) => x.length >= 2 && x.length <= 20))];
      if (!t) throw new Error('광고 글을 적어 주세요.'); if (!k.length || k.length > 10) throw new Error('키워드는 2~20자로 1~10개 적어 주세요.');
      if (risky(`${t}${k.join('')}`)) throw new Error('광고할 수 없는 말이 들어 있어요. 도박, 대출, 성인, 약물 같은 말은 쓸 수 없어요.');
      const u = unproven(t); if (u) throw new Error(u.rate ? '키워드 광고 글에는 할인율을 적을 수 없어요. 가격을 적어 주세요.' : `${tr(u.say)} (${u.word})`);
      const c = Number(cpc.value), d = Number(limit.value); if (!Number.isInteger(c) || c < 1 || !Number.isInteger(d) || d < c) throw new Error('포인트 값을 다시 확인해 주세요.');
      await api.raw('POST', '/v1/mall/ads/campaigns', { title: t, url: '#/mall', keywords: k, cpc: c, dailyLimit: d }); title.value = words.value = ''; helper?.draw(); toast(helper ? '견본이에요. 실제로 신청되거나 돈이 나가지 않아요.' : '신청했어요. 관리자가 확인하면 광고가 시작돼요.'); await load();
    });
    set(box, h('section', { class: 'sheet' }, h('h3', {}, '키워드 광고 신청'), h('p', { class: 'muted' }, '이 키워드에 맞는 관심사를 직접 고르고 광고를 받겠다고 한 회원에게 가게 광고가 작게 보이고, 누르면 내 가게로 가요. 검색에서도 보여요. 대화 내용은 읽지 않아요. 관리자가 확인한 뒤 시작돼요.'), helper ? h('p', { class: 'notice' }, '견본이에요. 실제로 신청되거나 돈이 나가지 않아요.') : null, title, helper?.pick, words, helper?.see, cpc, limit, send),
      h('section', { class: 'sheet' }, h('h3', {}, '내 광고'), list.length ? h('ul', { class: 'ml-lines' }, ...list.map((c) => h('li', {}, h('div', {}, h('b', {}, raw(c.title)), h('small', {}, tr(STATE[c.state] ?? c.state), raw(` · ${c.keywords.join(', ')}`))),
        c.state === 'active' ? btn('멈추기', 'btn--ghost btn--sm', async () => { await api.raw('POST', `/v1/mall/ads/campaigns/${encodeURIComponent(c.id)}/pause`); toast('멈췄어요.'); await load(); }) : null, featureOn('stats') && ['active', 'paused'].includes(c.state) ? h('a', { class: 'btn btn--ghost btn--sm', href: adHref(`c-${c.id.slice(0, 30)}`) }, '통계') : null))) : h('p', { class: 'muted' }, '아직 신청한 광고가 없어요.')), list.length ? report() : null, featureOn('stats') && list.length > 1 ? pairBox() : null);
  };
  void load(); return box;
}
