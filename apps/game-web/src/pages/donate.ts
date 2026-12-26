/** 기부와 응원: 포인트를 보태면 회사가 정한 만큼 대신 기부한다. 회원의 돈은 받지 않는다 (docs/API-DONATE.md) */
import '../donate.css';
import { fmtNum, h, raw, set, toast, locale, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { api } from '../api/index.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { claimBtn, loading, retryView } from './common.ts';
import { donateWrong, GIVE, percent, type Donations, type Project } from '../market/donate.ts';

const PLACES = [['https://www.1365.go.kr', '1365 자원봉사포털', '내 동네 봉사 찾기'], ['https://www.chest.or.kr', '사회복지공동모금회', '돈으로 하는 기부는 등록된 기관에서']] as const;
export function donatePage(): Page {
  const body = h('div', {}, loading()), day = new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric' }); let data: Donations | null = null;
  const links = () => h('section', { class: 'sheet' }, h('h2', {}, '다른 방법으로 돕기'), ...PLACES.map(([href, name, note]) => h('a', { class: 'dn-link', href, target: '_blank', rel: 'noopener noreferrer' }, h('b', {}, name), h('small', {}, note))));
  const put = (p: Project) => { data!.projects = data!.projects.map((x) => x.id === p.id ? p : x); };
  const card = (p: Project) => {
    const done = percent(p), bar = h('progress', { max: 100, value: done, 'aria-label': `${done}% 모였어요` }), over = p.until <= Date.now();
    return h('article', { class: 'sheet dn' }, h('h2', {}, raw(p.title)), h('small', {}, raw(p.by), tr(' · {0}까지').replace('{0}', day.format(p.until))), h('p', {}, raw(p.why)), bar,
      h('p', { class: 'dn-sum' }, h('b', { class: 'num' }, `${fmtNum(p.raised)}P`), ` ${fmtNum(p.goal)}P 가운데 ${done}%`), p.mine ? h('p', { class: 'dn-mine' }, `내가 ${fmtNum(p.mine)}P를 보탰어요.`) : null,
      over ? h('p', { class: 'muted' }, '마감했어요.') : h('div', { class: 'dn-act' }, h('button', { class: 'btn', type: 'button', onclick: () => give(p) }, '포인트 보태기'),
        claimBtn(p.cheered ? `응원했어요 ${fmtNum(p.cheers)}` : `응원하기 ${fmtNum(p.cheers)}`, p.cheered, async () => { put(await api.raw<Project>('POST', `/v1/donations/${p.id}/cheer`, {})); draw(); })),
      p.proof ? h('a', { href: p.proof, target: '_blank', rel: 'noopener noreferrer' }, '기부 확인서 보기') : null);
  };
  const draw = () => set(body, h('p', { class: 'muted' }, '보탠 포인트만큼 회사가 대신 기부해요. 포인트는 돌려받을 수 없고, 기부금 영수증은 나오지 않아요.'),
    data!.total ? h('p', { class: 'dn-mine' }, `지금까지 ${fmtNum(data!.total)}P를 보탰어요.`) : null, ...data!.projects.map(card), data!.projects.length ? null : h('p', { class: 'muted' }, '지금 모으고 있는 기부가 없어요.'), links());
  function give(p: Project) {
    let n: number = GIVE.min; const row = h('div', { class: 'dn-money', role: 'group', 'aria-label': '보탤 포인트' });
    const paint = () => set(row, ...[100, 500, 1000, 3000].map((v) => h('button', { type: 'button', 'aria-pressed': String(v === n), onclick: () => { n = v; paint(); } }, `${fmtNum(v)}P`))); paint();
    const m = openModal(h('section', { class: 'sheet dn-give' }, h('h2', {}, '포인트 보태기'), h('p', {}, raw(p.title)), row, claimBtn('보태기', false, async () => {
      const bad = donateWrong(n, (await api.summary()).points); if (bad) throw new Error(bad);
      put(await api.raw<Project>('POST', `/v1/donations/${p.id}`, { points: n })); data!.total += n; void refreshPoints(); m.close(); draw(); toast('마음을 보탰어요. 고마워요.');
    })), { label: '포인트 보태기' });
  }
  const load = async () => { try { await loadFeatures(); if (!featureOn('donate')) { set(body, h('p', { class: 'muted' }, '업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.'), links()); return; } data = await api.raw<Donations>('GET', '/v1/donations'); draw(); } catch (e) { set(body, retryView(load, e)); } };
  void load(); return { el: h('div', { class: 'dn-page' }, body), title: '기부와 응원' };
}
