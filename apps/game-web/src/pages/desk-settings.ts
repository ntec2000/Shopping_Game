/** 총괄 관리자의 '회사 · 가입 설정'(톡 서버)과 '모든 설정'(쇼핑 서버). 보기는 관리자, 바꾸기는 총관리자만이고 서버가 다시 확인하고 기록을 남긴다 */
import '../desk-settings.css';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { api } from '../api/index.ts';
import { actBtn } from '../talk/session.ts';
import { fold, foldFind } from '../ui/fold.ts';
import { sure } from '../ui/sure.ts';
import { deskInfo } from '../talk/desk.ts';
import { rankSheet } from './admin-points.ts';
import { CO, SIGN, type Company, type SignKey, type Want } from '../company.ts';

const note = (t: string) => h('p', { class: 'muted' }, t);
type Send = (q: Record<string, unknown>) => Promise<unknown>;

/** 회사 정보 칸: 이름, 최대 글자, 꼭 적는지, 도움말. 규칙은 서버(Desk.php)와 같다 */
const INFO: [keyof Company, string, number, boolean, string?][] = [
  ['name', '상호', 40, true], ['ceo', '대표자', 40, true], ['phone', '대표 전화번호', 20, false, '적으면 화면 아래 회사 정보와 약관에 고객센터로 보여요. 비우면 보이지 않아요. 누구나 보는 번호예요.'], ['email', '전자우편', 100, true], ['address', '주소', 120, true],
  ['bizNo', '사업자등록번호', 12, true], ['mailOrderNo', '통신판매업 신고번호', 40, false], ['officer', '개인정보 보호책임자', 40, false], ['host', '쇼핑 서버와 데이터를 맡긴 회사', 60, false]];
const ASK: [SignKey, string, string][] = [['name', '이름', '받지 않으면 같은 사람이 두 번 가입하는지 확인하지 못해요.'], ['phone', '전화번호', '받지 않으면 중복 가입 확인과 번호로 친구 찾기를 쓸 수 없어요.'], ['birth', '생년월일', '받지 않으면 만 14세 이상인지 약관의 확인 표시로만 확인해요.'], ['addr', '주소', '꼭 받을 까닭이 없어 선택으로만 받을 수 있어요.']];
const WANT: Record<Want, string> = { need: '필수', ask: '선택', off: '받지 않음' };
const LIMIT: [string, string, number, string][] = [['aiMinute', 'AI 요청 1분 횟수(한 사람)', 60, '번'], ['aiDay', 'AI 요청 하루 횟수(한 사람)', 5000, '번'], ['cloudDay', '외부 AI 하루 횟수(전체)', 100000, '번']];

export function companySheets(send: Send, policy: unknown, owner: boolean): HTMLElement {
  const box = h('div', { class: 'as' }, note('불러오는 중'));
  const done = async (say: string) => { await deskInfo(true); toast(say); draw(); };
  const draw = () => {
    const info = INFO.map(([k, name, max, need, help]) => ({ k, name, need, help, el: h('input', { class: 'inp', maxlength: max, value: CO[k], disabled: !owner, autocomplete: 'off', type: k === 'phone' ? 'tel' : k === 'email' ? 'email' : 'text' }) }));
    const asks = ASK.map(([k, name, help]) => ({ k, name, help, el: h('select', { class: 'inp', disabled: !owner }, ...(Object.keys(WANT) as Want[]).filter((w) => k !== 'addr' || w !== 'need').map((w) => h('option', { value: w, selected: SIGN[k] === w }, WANT[w]))) }));
    const now = ((policy ?? {}) as { limits?: Record<string, unknown> }).limits ?? {}, limits = LIMIT.filter(([k]) => typeof now[k] === 'number').map(([k, name, max, unit]) => ({ k, name, max, unit, el: h('input', { class: 'inp num', type: 'number', inputmode: 'numeric', min: 1, max, step: 1, value: String(now[k]), disabled: !owner }) }));
    const field = (x: { name: string; need?: boolean; help?: string; el: HTMLElement }) => h('label', { class: 'field' }, h('span', {}, h('b', {}, x.name), x.need ? h('small', { class: 'muted' }, ' ', h('span', {}, '필수')) : null), x.el, x.help ? h('small', { class: 'muted' }, x.help) : null);
    set(box, owner ? null : note('회사 정보와 가입 항목은 총관리자만 바꿀 수 있어요.'),
      h('section', { class: 'sheet' }, h('h2', {}, '회사 정보'), note('저장하면 화면 아래 회사 정보와 약관에 바로 보여요. 이미 가입한 회원에게 약관을 다시 묻지는 않아요.'), ...info.map(field),
        owner ? actBtn('회사 정보 저장', 'btn--block', async () => {
          const gap = info.find((x) => x.need && !x.el.value.trim()); if (gap) { gap.el.focus(); throw new Error(tr('{0}을(를) 적어 주세요.').replace('{0}', tr(gap.name))); }
          await send({ do: 'company', v: Object.fromEntries(info.map((x) => [x.k, x.el.value.trim()])) }); await done('회사 정보를 저장했어요.');
        }) : null),
      h('section', { class: 'sheet' }, h('h2', {}, '가입할 때 받는 정보'), note('새로 가입하는 사람의 세 번째 단계에 나와요. 개인정보처리방침에도 그대로 적혀요. 이미 받은 정보는 그대로예요.'), ...asks.map(field),
        owner ? actBtn('가입 항목 저장', 'btn--block', async () => { await send({ do: 'signup', v: Object.fromEntries(asks.map((x) => [x.k, x.el.value])) }); await done('가입 항목을 저장했어요.'); }) : null),
      limits.length ? h('section', { class: 'sheet' }, h('h2', {}, 'AI 사용 한도'), ...limits.map(field), owner ? actBtn('AI 한도 저장', 'btn--block', async () => {
        const v: Record<string, number> = {};
        for (const x of limits) { const n = Number(x.el.value); if (!x.el.value.trim() || !Number.isInteger(n) || n < 1 || n > x.max) { x.el.focus(); throw new Error(tr('{0}: {1}~{2} 사이 숫자로 적어 주세요.').replace('{0}', tr(x.name)).replace('{1}', '1').replace('{2}', num(x.max))); } v[x.k] = n; }
        await send({ do: 'limits', v }); Object.assign(now, v); await done('AI 한도를 저장했어요.');
      }) : null) : null);
  };
  void deskInfo(true).then((d) => { if (d.at) draw(); else set(box, note('톡 서버의 설정을 받지 못했어요. 잠시 후 다시 열어 주세요.')); });
  return box;
}

interface Item { key: string; name: string; min: number; max: number; unit: string; value: number; first: number; care?: string }
interface All { groups: { name: string; items: Item[] }[]; locked: { name: string; why: string }[]; log: { by: string; at: number; diff: { name: string; from: number | null; to: number }[] }[] }
const num = (n: number) => n.toLocaleString(locale()), flip = (x: Item) => x.min === 0 && x.max === 1 && !x.unit;
const say = (x: Item, n: number) => flip(x) ? tr(n ? '켬' : '끔') : `${num(n)}${x.unit}`;

/** 묶음, 이름, 범위는 모두 서버가 준다: 서버에 새 설정이 생기면 앱을 고치지 않아도 여기에 보인다 */
export function valueSheets(ticket: () => Promise<string>, owner: boolean): HTMLElement {
  const box = h('div', { class: 'as' }, note('불러오는 중'));
  const load = async () => {
    const v = await api.raw<All>('GET', '/v1/mall/review/settings'), items = v.groups.flatMap((g) => g.items), changed = new Map<string, number>();
    const told = h('b', { role: 'status' }), bar = h('div', { class: 'as-bar', hidden: true }, told, h('div', { class: 'as-bar__b' }, h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => void load().catch((e: Error) => toast(e.message, 'err')) }, '되돌리기'), actBtn('저장', '', async () => {
      const wrong = items.find((x) => { const n = changed.get(x.key); return n !== undefined && (!Number.isInteger(n) || n < x.min || n > x.max); });
      if (wrong) { const el = rows.get(wrong.key)!; el.closest('details')!.open = true; el.querySelector('input')!.focus(); throw new Error(tr('{0}: {1}~{2} 사이 숫자로 적어 주세요.').replace('{0}', wrong.name).replace('{1}', num(wrong.min)).replace('{2}', num(wrong.max))); }
      const list = items.filter((x) => changed.has(x.key)), care = list.filter((x) => x.care && (!flip(x) || changed.get(x.key)));
      if (care.length && !await sure(care.map((x) => `[${x.name}] ${x.care}`).join(' '))) return;
      await api.raw('POST', '/v1/mall/review/settings', { ticket: await ticket(), values: Object.fromEntries(changed) }); toast('저장했어요. 바꾼 기록이 남아요.'); await load();
    })));
    const rows = new Map<string, HTMLElement>();
    const row = (x: Item) => {
      const id = `as-${x.key}`, sw = flip(x), el = h('input', sw ? { id, type: 'checkbox', role: 'switch', class: 'k-switch', checked: x.value === 1, disabled: !owner } : { id, class: 'inp num', type: 'number', inputmode: 'numeric', min: x.min, max: x.max, step: 1, value: String(x.value), disabled: !owner, 'aria-describedby': `${id}-h` });
      const help = sw ? null : `${num(x.min)}~${num(x.max)}${x.unit}`, was = x.value === x.first ? null : tr('처음 값 {0}').replace('{0}', say(x, x.first));
      const r = h('div', { class: 'as-row' }, h('label', { for: id }, h('b', {}, raw(x.name)), h('small', { id: `${id}-h` }, raw([help, was].filter(Boolean).join(' · '))), x.care ? h('small', { class: 'as-care' }, raw(x.care)) : null), el);
      el.oninput = () => { const n = sw ? Number(el.checked) : el.value.trim() ? Number(el.value) : NaN; if (n === x.value) changed.delete(x.key); else changed.set(x.key, n); r.classList.toggle('is-new', changed.has(x.key)); bar.hidden = !changed.size; told.textContent = tr('바꾼 값 {0}개').replace('{0}', num(changed.size)); };
      rows.set(x.key, r); return r;
    };
    const groups = v.groups.map((g) => { const list = g.items.map((x) => ({ el: row(x), t: `${g.name} ${x.name}`.toLowerCase() })); return { list, el: fold(h('b', {}, raw(g.name)), raw(tr('{0}개').replace('{0}', num(g.items.length))), list.map((x) => x.el), { id: `as:${g.name}` }) }; });
    const none = h('p', { class: 'muted', hidden: true, role: 'status' }, '맞는 설정이 없어요.'), find = h('input', { class: 'inp', type: 'search', placeholder: '설정 이름으로 찾기', 'aria-label': '설정 찾기', autocomplete: 'off' });
    find.oninput = () => { const q = find.value.trim().toLowerCase(); let any = false; for (const g of groups) { for (const x of g.list) x.el.hidden = !!q && !x.t.includes(q); const hit = g.list.some((x) => !x.el.hidden); any ||= hit; foldFind(g.el, !!q, hit); } none.hidden = any; };
    set(box, h('section', { class: 'sheet' }, h('h2', {}, '모든 설정'), note(owner ? '바꾼 뒤 저장을 눌러야 적용돼요. 광고 영상, 하루 전체 한도 같은 값은 공지 · 정책 설정의 포인트 설정에 있어요.' : '설정은 총관리자만 바꿀 수 있어요.'), find, none, h('div', { class: 'as-list' }, ...groups.map((g) => g.el))),
      h('section', { class: 'sheet' }, fold(h('b', {}, '바꾼 기록'), null, v.log.length ? v.log.map((x) => h('div', { class: 'as-log' }, h('b', {}, raw(x.by)), h('small', { class: 'muted num' }, raw(new Date(x.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }))), ...x.diff.map((d) => h('div', { class: 'num' }, raw(`${d.name}: ${d.from === null ? '-' : num(d.from)} → ${num(d.to)}`))))) : [note('아직 바꾼 기록이 없어요.')], { id: 'as:log' }),
        fold(h('b', {}, '바꿀 수 없는 값'), null, v.locked.map((x) => h('div', { class: 'as-log' }, h('b', {}, raw(x.name)), h('small', { class: 'muted' }, raw(x.why)))), { id: 'as:locked' })), bar);
  };
  void load().catch((e: Error) => set(box, h('section', { class: 'sheet' }, h('h2', {}, '모든 설정'), note('쇼핑 서버에 아직 이 설정이 없어요. 서버를 올린 뒤에 보여요.'), h('p', { class: 'muted' }, e.message))));
  return h('div', { class: 'as' }, rankSheet(owner, ticket), box);
}
