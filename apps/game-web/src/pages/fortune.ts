import '../lay.css';
import { TALK } from '../talk/flag.ts';
import { api, ApiFailure } from '../api/index.ts';
import { menuIcon } from '../ui/menu-icon.ts';
import { fmtNum, h, toast, locale } from '../ui/dom.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { personal, todayCommon, type Birth } from '../fortune/calc.ts';
import { birthForm, birthText, readProfile, saveProfile } from '../fortune/profile.ts';
import { loadStores } from './play.ts';

const readBirth = (): Birth | null => readProfile();
export const FORTUNE_MENU: [string, string, string, string][] = [ // 경로, 그림, 이름, 설명
  ['saju', '📅', '사주·명리', '네 기둥과 오행'], ['tojeong', '📖', '토정비결', '올해 열두 달'], ['match', '💞', '궁합', '두 사람 비교'],
  ['name', '🖋️', '성명학', '한자 획수 풀이'], ['iching', '🪙', '주역', '동전 던져 괘 뽑기'], ['star', '⭐', '별자리', '오늘의 별자리'], ['tarot', '💳', '타로', '섞고 골라 직접 뒤집기'], ['dream', '🔮', '꿈해몽', '꿈에 나온 것을 카드로 풀기'], ['birth', '💎', '탄생석', '달마다 다른 보석과 꽃말'],
];
export function fortuneMenu(active?: string) {
  if (TALK) return h('nav', { class: 'ly-pick is-row ly-quick', 'aria-label': '운세 메뉴' }, ...([['', '', '오늘의 운세'], ...FORTUNE_MENU]).map(([k, , name]) => h('a', { href: k ? `#/fortune/${k}` : '#/fortune', 'aria-current': (active ?? '') === k ? 'page' : undefined }, name!)));
  return h('nav', { class: 'ft-menu', 'aria-label': '운세 메뉴' },
    h('a', { href: '#/fortune', class: 'ft-menu__tile', 'aria-current': active ? undefined : 'page' }, h('span', { 'aria-hidden': 'true' }, menuIcon('🍀', 36)), h('b', {}, '오늘의 운세')),
    ...FORTUNE_MENU.map(([k, ic, name]) => h('a', { href: `#/fortune/${k}`, class: 'ft-menu__tile', 'aria-current': active === k ? 'page' : undefined },
      h('span', { 'aria-hidden': 'true' }, menuIcon(ic, 36)), h('b', {}, name))));
}
const stars = (n: number) => h('span', { class: 'ft-stars', 'aria-label': `5점 중 ${n}점` }, '★'.repeat(n), h('i', {}, '★'.repeat(5 - n)));

/** 오늘의 운세 → 내 정보 입력 → 운세에 맞춘 음식 추천. 계산은 모두 이 기기 안에서 한다. */
export function fortunePage(): Page {
  const el = h('div', { class: 'ft' });
  const now = new Date();

  function render() {
    const c = todayCommon(now), b = readBirth();
    el.replaceChildren(TALK ? fortuneMenu() : '',
      h('section', { class: 'ft-today', 'aria-labelledby': 'ft-t' },
        h('p', { class: 'ft-today__date num' }, new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'long' }).format(now)),
        h('h2', { id: 'ft-t' }, '오늘의 운세'), h('span', { class: 'ft-fun' }, '재미로 보는 운세'),
        h('p', {}, c.line)),
      TALK ? '' : fortuneMenu(),
      b ? result(b) : form(),
      h('p', { class: 'notice' }, '띠·별자리·일진은 달력으로 계산하고, 풀이와 음식 추천은 재미로 쓴 문장이에요. 생년월일은 이 기기에만 저장되고 서버로 보내지 않아요.'));
  }

  function form() {
    return birthForm({ id: 'ft-f', title: '내 운세 보기', button: '내 운세와 오늘의 음식 보기', onSave: (p) => { saveProfile(p); render(); void claimFortune(); } });
  }

  function result(b: Birth) {
    const p = personal(b, now);
    const foodList = h('ul', { class: 'ft-foods' }, ...p.foods.map((f) => h('li', {}, h('b', {}, f.name), h('small', {}, f.type))));
    void loadStores().then((cat) => {
      foodList.replaceChildren(...p.foods.map((f) => {
        const st = cat.stores.find((s) => s.type === f.type);
        return h('li', {}, st ? h('a', { href: `#/store/${st.id}` }, h('b', {}, f.name), h('small', {}, `${st.name} 보기`)) : h('span', {}, h('b', {}, f.name), h('small', {}, f.type)));
      }));
    }).catch(() => {});
    return h('div', { class: 'ft-res' },
      h('section', { class: 'sheet', 'aria-labelledby': 'ft-me' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'ft-me' }, p.relation.title),
          h('button', { class: 'link', type: 'button', onclick: () => { saveProfile(null); render(); } }, '다시 입력')),
        h('p', { class: 'muted ft-birth' }, birthText(readProfile()!)),
        h('ul', { class: 'ft-tags' },
          h('li', {}, `${p.zodiac.animal}띠 (${p.zodiac.name})`), h('li', {}, p.sign.name), h('li', {}, `일주 ${p.me.name} · ${p.me.el}`), h('li', {}, `오늘 ${p.today.name}일`)),
        h('ul', { class: 'ft-areas' }, ...p.areas.map((a) => h('li', {}, h('span', {}, a.k), stars(a.v)))),
        h('p', { class: 'ft-line' }, p.sign.line)),
      h('section', { class: 'sheet ft-cards', 'aria-label': '주역·이달의 한 줄' },
        h('div', { class: `ft-card${p.gua.careful ? ' is-careful' : ''}` }, h('small', {}, `주역 오늘의 괘 · ${p.gua.no}번`), h('b', {}, p.gua.name), h('p', {}, p.gua.theme)),
        h('div', { class: 'ft-card' }, h('small', {}, '이달의 한 줄 (토정비결 풍)'), h('p', {}, p.month)),
        h('div', { class: 'ft-card' }, h('small', {}, '행운의 색 · 숫자'), h('b', { class: 'num' }, `${p.lucky.color} · ${p.lucky.number}`))),
      h('section', { class: 'sheet ft-food', 'aria-labelledby': 'ft-fd' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'ft-fd' }, '오늘 운세에 맞는 음식')),
        h('p', { class: 'muted' }, `오늘은 ${p.needInfo.name}(${p.need})의 기운을 채우면 좋아요. ${p.needInfo.color} 빛, ${p.needInfo.taste} 음식을 골라 보세요.`),
        foodList));
  }

  render();
  if (readBirth()) void claimFortune();
  return { el, title: '오늘의 운세' };
}

/** 운세를 처음 볼 때 하루 한 번 포인트 (어느 운세 메뉴든) */
export async function claimFortune() {
  try {
    const st = await api.fun();
    if (st.fortune.done) return;
    const r = await api.funPlay('fortune');
    if (r.credited) { toast(`운세 확인 +${fmtNum(r.credited)}P`); void refreshPoints(r.points); }
  } catch (e) { if (!(e instanceof ApiFailure)) { /* 포인트는 다음에 다시 시도 */ } }
}
