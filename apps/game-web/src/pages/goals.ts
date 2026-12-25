/** 목표 진행과 보상은 서버 응답만 표시한다. */
import '../goals.css';
import { api, type GoalsDaily, type GoalsTeam, type GoalsClips } from '../api/index.ts';
import { h, set, toast, withBusy, fmtNum, fmtWon, locale } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';

export function clipButton(itemId: string, name: string) {
  const b = h('button', { type: 'button', class: 'btn btn--ghost goal-clip', 'aria-label': `${name} 7일 동안 담기` }, '7일 담기');
  b.addEventListener('click', () => void withBusy(b, async () => {
    try { await api.raw('POST', '/v1/goals/clips', { itemId }); toast('7일 동안 담았어요. 목표 모으기에서 볼 수 있어요'); }
    catch (e) { showError(e); }
  }));
  return b;
}

export function goalsPage(): Page {
  const el = h('div', { class: 'goals' });
  if (!featureOn('goals')) {
    set(el, h('p', { class: 'notice' }, '업데이트 중이에요.'));
    return { el, title: '목표 모으기' };
  }
  let tab = 'daily', gone = false, version = 0;
  const body = h('div', { 'aria-live': 'polite' });
  const tabs = h('nav', { class: 'goal-tabs', 'aria-label': '목표 종류' });
  const drawTabs = () => set(tabs, ...[['daily', '오늘의 목표'], ['team', '함께 모으기'], ['clips', '담은 상품']].map(([id, name]) => {
    const b = h('button', { type: 'button', class: 'btn btn--ghost', 'aria-pressed': tab === id ? 'true' : 'false' }, name);
    b.addEventListener('click', () => { tab = id!; drawTabs(); void load(); }); return b;
  }));
  const action = (name: string, path: string, data: () => unknown = () => ({}), disabled = false) => {
    const b = h('button', { type: 'button', class: 'btn', disabled }, name);
    b.addEventListener('click', () => void withBusy(b, async () => {
      try {
        const result = await api.raw<{ credited?: number }>('POST', path, data());
        if (result.credited) toast(`${fmtNum(result.credited)}P 받았어요`);
        await load();
      } catch (e) { showError(e); }
    }));
    return b;
  };
  async function load() {
    const current = ++version, selected = tab; set(body, loading(2));
    try {
      if (selected === 'daily') {
        const d = await api.raw<GoalsDaily>('GET', '/v1/goals/daily');
        if (gone || current !== version) return;
        set(body, h('section', { class: 'sheet' }, h('h2', {}, '오늘의 목표 4개'),
          h('p', {}, '기존 ‘오늘의 미션 3개’와 별도로 모으는 보너스예요. 한국 시각 밤 12시에 바뀌어요.'),
          h('p', { class: 'muted' }, `${d.day} · 서버에서 확인한 활동`),
          h('ul', { class: 'goal-list' }, ...d.tasks.map((t) => h('li', {}, h('a', { href: t.href }, t.name), h('span', {}, t.done ? '완료' : `${t.count}/${t.target}`)))),
          action(d.claimed ? '오늘 보상 받음' : `${fmtNum(d.bonus)}P 받기`, '/v1/goals/daily/claim', undefined, d.claimed || !d.complete)));
      } else if (selected === 'team') {
        const v = await api.raw<GoalsTeam>('GET', '/v1/goals/team');
        if (gone || current !== version) return;
        const t = v.team;
        const metric = h('select', { class: 'inp', 'aria-label': '함께 모을 활동' }, h('option', { value: 'games' }, '미니게임 60판 · 한 사람 30판까지'), h('option', { value: 'checkins' }, '출석 10회 · 한 사람 5회까지'));
        const code = h('input', { class: 'inp', maxlength: 8, minlength: 8, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': '초대 코드 8자', placeholder: '초대 코드 8자' });
        set(body, h('section', { class: 'sheet' }, h('h2', {}, '함께 모으기'),
          h('p', {}, '참여는 무료예요. 2~10명이 이번 주 월~일 목표를 함께 채워요. 들어온 뒤의 활동부터 세며, 두 명 이상 기여해야 해요.'),
          h('p', {}, t ? `한 번 이상 기여한 사람은 각자 ${fmtNum(t.bonus)}P를 받아요. 팀을 바꿔도 한 주에 한 번만 받아요.` : '한 번 이상 기여한 사람은 각자 포인트를 받아요. 팀을 바꿔도 한 주에 한 번만 받아요.'),
          t ? h('div', {}, h('p', {}, `초대 코드: ${t.code}`), h('p', {}, `${t.week} 주 · ${t.metric === 'games' ? '미니게임' : '출석'} ${t.sum}/${t.target}`),
            h('progress', { max: t.target, value: Math.min(t.sum, t.target), 'aria-label': '팀 목표 진행' }),
            h('p', {}, `한 사람 ${t.perMemberCap}회까지 · 내 기여 ${t.myContribution}회`),
            h('ul', { class: 'goal-list' }, ...t.members.map((m) => h('li', {}, h('span', {}, m.nickname), h('b', {}, `${m.contribution}회`)))),
            h('div', { class: 'goal-actions' }, action(v.claimed ? '이번 주 보상 받음' : `${fmtNum(t.bonus)}P 받기`, '/v1/goals/team/claim', undefined, !v.canClaim),
              t.active ? action('팀 나가기', '/v1/goals/team/leave') : null),
            h('p', { class: 'muted' }, '완성 전에 나가면 내 기여는 빠져요. 완성한 팀 보상은 이번 주 일요일까지 받아 주세요.')) : null,
          !t || !t.active ? h('div', { class: 'goal-form' }, v.claimed ? h('p', {}, '이번 주 보상은 이미 받았어요.') : null,
            h('label', {}, '팀 목표', metric), action('새 팀 만들기', '/v1/goals/team/create', () => ({ metric: metric.value })),
            h('label', {}, '친구의 초대 코드', code), action('팀 들어가기', '/v1/goals/team/join', () => ({ code: code.value.trim().toUpperCase() }))) : null));
      } else {
        const v = await api.raw<GoalsClips>('GET', '/v1/goals/clips');
        if (gone || current !== version) return;
        set(body, h('section', { class: 'sheet' }, h('h2', {}, '담은 상품'), h('p', {}, '최대 20개를 7일 동안 보관해요. 주문·할인 예약은 아니에요.'),
          v.rows.length ? h('ul', { class: 'goal-products' }, ...v.rows.map((r) => h('li', {}, h('a', { href: `#/store/${encodeURIComponent(r.storeId)}` }, `${r.name} · ${r.storeName}`),
            h('p', {}, `${fmtWon(r.price)} · ${new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).format(new Date(r.expiresAt))}까지`),
            action(`${r.name} 빼기`, '/v1/goals/clips/remove', () => ({ itemId: r.itemId }))))) : h('p', {}, '아직 담은 상품이 없어요.'),
          h('a', { class: 'btn btn--ghost', href: '#/stores' }, '매장 둘러보기')));
      }
    } catch { if (!gone && current === version) set(body, retryView(() => void load())); }
  }
  const refresh = h('button', { type: 'button', class: 'btn btn--ghost' }, '진행 새로 보기');
  refresh.addEventListener('click', () => void load());
  set(el, tabs, h('p', { class: 'notice' }, '보상은 하루 적립 한도 안에서 받아요. 한도가 부족하면 지급되지 않아요.'), refresh, body);
  drawTabs(); void load();
  return { el, title: '목표 모으기', dispose: () => { gone = true; } };
}
