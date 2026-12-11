import { api, ApiFailure } from '../api/index.ts';
import { fmtNum, h, toast } from '../ui/dom.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { personal, todayCommon, type Birth } from '../fortune/calc.ts';
import { loadStores } from './play.ts';

const KEY = 'kkb-fortune-me'; // 생년월일은 이 기기에만 저장 (서버로 보내지 않음)
const readBirth = (): Birth | null => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return v && v.y && v.m && v.d ? v : null; } catch { return null; } };
const stars = (n: number) => h('span', { class: 'ft-stars', 'aria-label': `5점 중 ${n}점` }, '★'.repeat(n), h('i', {}, '★'.repeat(5 - n)));

/** 오늘의 운세 → 내 정보 입력 → 운세에 맞춘 음식 추천. 계산은 모두 이 기기 안에서 한다. */
export function fortunePage(): Page {
  const el = h('div', { class: 'ft' });
  const now = new Date();

  function render() {
    const c = todayCommon(now), b = readBirth();
    el.replaceChildren(
      h('section', { class: 'ft-today', 'aria-labelledby': 'ft-t' },
        h('p', { class: 'ft-today__date num' }, new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'long' }).format(now)),
        h('h2', { id: 'ft-t' }, '오늘의 운세'),
        h('p', {}, c.line)),
      b ? result(b) : form(),
      h('p', { class: 'notice' }, '띠·별자리·일진은 달력으로 계산하고, 풀이와 음식 추천은 재미로 쓴 문장이에요. 생년월일은 이 기기에만 저장되고 서버로 보내지 않아요.'));
  }

  function form() {
    const max = new Date().toISOString().slice(0, 10);
    const input = h('input', { type: 'date', id: 'ft-birth', min: '1920-01-01', max, required: true, class: 'input' });
    const err = h('p', { class: 'err', 'aria-live': 'polite' });
    const f = h('form', { class: 'sheet ft-form', 'aria-labelledby': 'ft-f' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'ft-f' }, '내 운세 보기')),
      h('label', { class: 'field', for: 'ft-birth' }, h('span', {}, '생년월일 (양력)'), input), err,
      h('button', { class: 'btn btn--block', type: 'submit' }, '내 운세와 오늘의 음식 보기'));
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.value);
      if (!m || input.value > max || input.value < '1920-01-01') { err.textContent = '생년월일을 골라 주세요'; return; }
      try { localStorage.setItem(KEY, JSON.stringify({ y: +m[1]!, m: +m[2]!, d: +m[3]! })); } catch { /* 저장 못 해도 이번 화면은 보여 준다 */ }
      render(); void claim();
    });
    return f;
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
          h('button', { class: 'link', type: 'button', onclick: () => { try { localStorage.removeItem(KEY); } catch { /* 무시 */ } render(); } }, '다시 입력')),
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

  async function claim() {
    try {
      const st = await api.fun();
      if (st.fortune.done) return;
      const r = await api.funPlay('fortune');
      if (r.credited) { toast(`운세 확인 +${fmtNum(r.credited)}P`); void refreshPoints(r.points); }
    } catch (e) { if (!(e instanceof ApiFailure)) { /* 포인트는 다음에 다시 시도 */ } }
  }

  render();
  if (readBirth()) void claim();
  return { el, title: '오늘의 운세' };
}
