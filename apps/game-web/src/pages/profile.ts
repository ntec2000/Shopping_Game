/**
 * 프로필 (#/profile 내 것, #/u?nick=이름 남의 것): 등급(모은 포인트 기준), 한 줄 소개, 대표 그림, 배경, 꾸미기.
 * 꾸미기는 포인트로 사고(차감), 6개까지 붙인다. 포인트 선물도 여기서 보낸다(한도 있음).
 */
import { profileTop } from './tops-talk.ts';
import { api } from '../api/index.ts';
import type { DecorItem, GiftEntry, GiftResult, Grade, MyProfile, Profile } from '../api/social-mock.ts';
import { fmtNum, fmtPoint, h, toast, locale } from '../ui/dom.ts';
import { play } from '../ui/sfx.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';
import { TALK } from '../talk/flag.ts';
import { rankCard } from '../ui/promotion.ts';

const THEME_NAME: Record<string, string> = { plain: '기본', mint: '민트', sky: '하늘', peach: '복숭아', night: '밤하늘', forest: '숲' };
const md = new Intl.DateTimeFormat(locale(), { month: 'numeric', day: 'numeric', timeZone: 'Asia/Seoul' });

function card(p: Profile, extra?: HTMLElement): HTMLElement {
  return h('section', { class: `pf pf--${p.theme}`, 'aria-label': `${p.nickname ?? '회원'} 프로필` },
    h('div', { class: 'pf__avatar', 'aria-hidden': 'true' }, p.avatar),
    h('h2', { class: 'pf__nick' }, p.nickname ?? '닉네임 없음'),
    TALK ? null : gradeTag(p.grade), // 톡 앱은 계급 하나만 쓴다
    h('p', { class: 'pf__bio' }, p.bio ?? '아직 소개가 없어요'),
    p.shown.length ? h('ul', { class: 'pf__room', 'aria-label': '꾸미기' }, ...p.shown.map((d) => h('li', { title: d.name }, h('span', { 'aria-hidden': 'true' }, d.emoji), h('small', {}, d.name)))) : null,
    p.since ? h('p', { class: 'pf__since' }, `${p.since.replace('-', '.')}부터 함께해요`) : null,
    extra ?? null);
}

export function gradeTag(g: Grade) {
  return h('span', { class: 'pf__grade' }, h('span', { 'aria-hidden': 'true' }, g.emoji), ` ${g.name}`);
}

export function profilePage(): Page {
  const el = h('div', { class: 'profile' }, loading(3));
  const top = TALK ? h('div', {}) : null, all = top ? h('div', { class: 'ly-stack' }, top, el) : el; if (top) void profileTop().then((x) => { if (x) top.append(x); }, () => {});
  let me: MyProfile | null = null, gifts: GiftEntry[] = [];

  async function load() {
    try { [me, gifts] = await Promise.all([api.raw<MyProfile>('GET', '/v1/profile/me'), api.raw<GiftEntry[]>('GET', '/v1/gifts').catch(() => [])]); render(); }
    catch { el.replaceChildren(retryView(load)); }
  }
  async function save(body: object, ok?: string) {
    try { me = await api.raw<MyProfile>('POST', '/v1/profile', body); if (ok) toast(ok); render(); } catch (e) { showError(e); }
  }

  function render() {
    if (!me) return;
    const p = me, g = p.grade;
    const pct = g.next ? Math.min(100, Math.round(((g.earned ?? 0) / g.next.at) * 100)) : 100;
    const fill = h('i', {}); fill.style.width = `${pct}%`;
    const bio = h('input', { class: 'input', maxlength: '60', value: p.bio ?? '', placeholder: '한 줄 소개 (링크는 못 넣어요)', 'aria-label': '한 줄 소개' }) as HTMLInputElement;
    el.replaceChildren(
      card(p),
      TALK ? rankCard() : h('section', { class: 'sheet', 'aria-labelledby': 'pf-grade' },
        h('h2', { id: 'pf-grade' }, '내 등급'),
        h('p', {}, gradeTag(g), g.next ? ` · 다음 등급 ${g.next.emoji} ${g.next.name}까지 ${fmtNum(g.next.at - (g.earned ?? 0))}P` : ' · 가장 높은 등급이에요'),
        h('span', { class: 'results__track', 'aria-hidden': 'true' }, fill),
        h('p', { class: 'muted mybox__note' }, '지금까지 모은 포인트로 정해져요. 쓰거나 선물해도 등급은 내려가지 않고, 선물로 받은 포인트는 넣지 않아요.'),
        h('ul', { class: 'pf__grades' }, ...[[0, '새싹', '🌱'], [3000, '떡잎', '🌿'], [20000, '꽃봉오리', '🌷'], [100000, '꽃', '🌸'], [300000, '열매', '🍎'], [1000000, '큰나무', '🌳']]
          .map(([at, n, e]) => h('li', { class: n === g.name ? 'is-on' : undefined }, h('span', { 'aria-hidden': 'true' }, e as string), h('b', {}, n as string), h('small', { class: 'num' }, `${fmtNum(at as number)}P`))))),
      h('section', { class: 'sheet', 'aria-labelledby': 'pf-edit' },
        h('h2', { id: 'pf-edit' }, '프로필 꾸미기'),
        h('div', { class: 'row' }, bio, h('button', { class: 'btn', type: 'button', onclick: () => void save({ bio: bio.value }, '소개를 바꿨어요') }, '저장')),
        h('p', { class: 'pf__label' }, '대표 그림'),
        h('div', { class: 'pf__pick', role: 'radiogroup', 'aria-label': '대표 그림' }, ...p.catalog.avatars.map((a) =>
          h('button', { type: 'button', role: 'radio', 'aria-checked': String(a === p.avatar), onclick: () => void save({ avatar: a }) }, a))),
        h('p', { class: 'pf__label' }, '배경'),
        h('div', { class: 'pf__pick pf__themes', role: 'radiogroup', 'aria-label': '배경' }, ...p.catalog.themes.map((t) =>
          h('button', { type: 'button', role: 'radio', class: `pf--${t}`, 'aria-checked': String(t === p.theme), onclick: () => void save({ theme: t }) }, THEME_NAME[t] ?? t)))),
      decorSection(p),
      giftSection(p));
  }

  function decorSection(p: MyProfile) {
    const shown = new Set(p.shown.map((d) => d.id));
    const row = (d: DecorItem) => {
      const owned = p.owned.includes(d.id), on = shown.has(d.id);
      const btn = owned
        ? h('button', { class: on ? 'btn btn--sm' : 'btn btn--line btn--sm', type: 'button', 'aria-pressed': String(on),
          onclick: () => { const next = on ? [...shown].filter((x) => x !== d.id) : [...shown, d.id]; if (next.length > 6) return toast('6개까지 붙일 수 있어요', 'err'); void save({ shown: next }); } }, on ? '붙임' : '붙이기')
        : h('button', { class: 'btn btn--ghost btn--sm', type: 'button', disabled: p.points < d.points,
          onclick: async () => { try { me = await api.raw<MyProfile>('POST', `/v1/profile/decor/${d.id}`); play('coin'); toast(`${d.name}을(를) 샀어요 -${fmtNum(d.points)}P`); render(); } catch (e) { showError(e); } } }, `${fmtNum(d.points)}P`);
      return h('li', { class: 'pf__decor' }, h('span', { class: 'pf__demoji', 'aria-hidden': 'true' }, d.emoji), h('b', {}, d.name), btn);
    };
    return h('section', { class: 'sheet', 'aria-labelledby': 'pf-decor' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'pf-decor' }, '꾸미기 상점'), h('span', { class: 'num muted' }, `내 포인트 ${fmtPoint(p.points)}`)),
      h('p', { class: 'muted mybox__note' }, '포인트로 사서 프로필에 6개까지 붙여요. 산 포인트는 포인트 현황에 "아이템 구매"로 나와요.'),
      h('ul', { class: 'pf__shop' }, ...p.catalog.decor.map(row)));
  }

  function giftSection(p: MyProfile) {
    const r = p.giftRules;
    const to = h('input', { class: 'input', placeholder: '받는 사람 닉네임', 'aria-label': '받는 사람 닉네임', maxlength: '20' }) as HTMLInputElement;
    const amt = h('select', { class: 'input', 'aria-label': '보낼 포인트' }, ...[100, 300, 500, 1000].filter((v) => v <= r.max).map((v) => h('option', { value: String(v) }, `${fmtNum(v)}P`))) as HTMLSelectElement;
    const memo = h('input', { class: 'input', placeholder: '한마디 (선택, 40자)', maxlength: '40', 'aria-label': '한마디' }) as HTMLInputElement;
    const send = h('button', { class: 'btn btn--block', type: 'button', disabled: !p.verified }, p.verified ? '선물 보내기' : '회원 연결 후 보낼 수 있어요');
    send.addEventListener('click', async () => {
      if (!to.value.trim()) return toast('받는 사람 닉네임을 넣어 주세요', 'err');
      send.setAttribute('disabled', '');
      try {
        const g = await api.raw<GiftResult>('POST', '/v1/gifts', { to: to.value.trim(), amount: Number(amt.value), memo: memo.value });
        play('coin'); toast(`${g.to}님에게 ${fmtNum(g.amount)}P를 보냈어요`); await load();
      } catch (e) { showError(e); send.removeAttribute('disabled'); }
    });
    return h('section', { class: 'sheet', 'aria-labelledby': 'pf-gift' },
      h('h2', { id: 'pf-gift' }, '포인트 선물'),
      h('div', { class: 'pf__form' }, to, amt, memo, send),
      h('ul', { class: 'pf__rules muted' },
        h('li', {}, `한 번에 ${fmtNum(r.min)}~${fmtNum(r.max)}P, 하루 ${fmtNum(r.day)}P, 한 달 ${fmtNum(r.month)}P까지`),
        h('li', {}, `까까바 앱·까까바톡 회원끼리, 가입 ${r.ageDays}일 뒤부터`),
        h('li', {}, '돈을 받고 포인트를 파는 거래는 금지예요. 보낸 선물은 되돌릴 수 없어요.')),
      gifts.length ? h('ul', { class: 'mybox__log' }, ...gifts.slice(0, 20).map((g) => h('li', {},
        h('span', { class: 'muted num' }, md.format(new Date(g.at))),
        h('span', {}, `${g.dir === 'out' ? '→' : '←'} ${g.who}${g.memo ? ` · ${g.memo}` : ''}`),
        h('b', { class: 'num' }, `${g.dir === 'out' ? '-' : '+'}${fmtNum(g.amount)}P`)))) : null);
  }

  void load();
  return { el: all, title: '내 프로필' };
}

/** 남의 프로필 (#/u?nick=) */
export function userPage(nick: string): Page {
  const el = h('div', { class: 'profile' }, loading(2));
  void api.raw<Profile>('GET', `/v1/profile/user?nick=${encodeURIComponent(nick)}`)
    .then((p) => el.replaceChildren(card(p, h('a', { class: 'btn btn--line btn--block', href: '#/profile' }, '내 프로필 꾸미기'))))
    .catch(() => el.replaceChildren(h('section', { class: 'sheet' }, h('p', { class: 'muted' }, '프로필을 찾지 못했어요.'))));
  return { el, title: `${nick} 프로필` };
}
