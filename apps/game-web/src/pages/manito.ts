/** 마니또(#/manito): 휴대폰 한 대를 돌려 가며 뽑는다. 이름과 결과는 이 기기에만 있다. 돈이나 포인트는 걸지 않는다 */
import '../club.css';
import '../life.css';
import { h, raw, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn, client, talkPage } from '../talk/session.ts';
import { confirmAction, field } from './club.ts';
import { day } from '../life/day.ts';
import { draw as pickPairs, MAX, MIN, missionOf } from '../life/manito.ts';
import { banPick, openNote, shutNote } from '../life/manito-ui.ts';

interface Local { names: string[]; ban: [string, string][]; pairs: [string, string][] | null; seen: string[]; shown: boolean }
const EMPTY: Local = { names: [], ban: [], pairs: null, seen: [], shown: false };
function load(key: string): Local {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<Local> | null, two = (x: unknown): x is [string, string] => Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === 'string');
    const names = [...new Set((Array.isArray(v?.names) ? v.names : []).filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.slice(0, 20)))].slice(0, MAX), inside = (x: unknown): x is [string, string] => two(x) && x.every((y) => names.includes(y)), pairs = Array.isArray(v?.pairs) && v.pairs.length === names.length && v.pairs.every(inside) ? v.pairs : null;
    return { names, ban: (Array.isArray(v?.ban) ? v.ban : []).filter(inside), pairs, seen: pairs && Array.isArray(v?.seen) ? v.seen.filter((x) => names.includes(x)) : [], shown: !!pairs && v?.shown === true };
  } catch { return structuredClone(EMPTY); }
}

export function manitoPage() {
  let root: HTMLElement | null = null;
  return talkPage('마니또', () => {
    if (root) return [root];
    const key = `kkb-manito:${client?.session.userId ?? ''}`, body = h('div', { class: 'club life' }); root = body; let s = load(key);
    const save = () => { try { localStorage.setItem(key, JSON.stringify(s)); } catch { toast('이 기기에 저장하지 못했어요. 저장 공간을 확인해 주세요.', 'err'); } };
    const see = (giver: string, to: string) => {
      const box = h('div', { class: 'lf-sheet life' }), m = openModal(h('div', { class: 'sheet club' }, h('h2', {}, '쪽지'), box), { label: '쪽지' });
      set(box, shutNote(giver, '본인만 보고, 눌러서 펴세요', () => { set(box, openNote(to, missionOf(giver, day())), actBtn('다 봤어요', 'btn--primary btn--block', async () => { if (!s.seen.includes(giver)) s.seen.push(giver); save(); m.close(); draw(); })); }));
    };
    const setup = () => {
      const name = field('이름 (쉼표로 여러 명)', 300), list = h('ul', { class: 'mn-names' }), count = h('p', { class: 'muted', role: 'status' }), bans = banPick(() => s.names.map((x) => [x, x] as const), s.ban, save), more = h('details', {}, h('summary', {}, '서로 뽑히지 않게 하기'), bans.el), go = actBtn('뽑기', 'btn--primary btn--block', async () => {
        const got = pickPairs(s.names, s.ban); if (!got) throw new Error('이 조건으로는 짝을 지을 수 없어요. 서로 안 되는 짝을 줄이거나 사람을 더해 주세요.'); s = { ...s, pairs: [...got], seen: [], shown: false }; save(); draw(); });
      const show = () => { set(list, ...s.names.map((x) => h('li', {}, h('span', {}, raw(x)), h('button', { type: 'button', 'aria-label': '빼기', onclick: () => { s.names = s.names.filter((y) => y !== x); s.ban.splice(0, s.ban.length, ...s.ban.filter((y) => !y.includes(x))); save(); show(); } }, raw('×'))))); count.textContent = ''; set(count, s.names.length < MIN ? `${MIN - s.names.length}명 더 있으면 뽑을 수 있어요` : `${s.names.length}명이 함께해요`); more.hidden = s.names.length < MIN; go.hidden = s.names.length < MIN; bans.draw(); };
      const add = () => { const v = name.value.split(/[,\n]/).map((x) => x.trim().slice(0, 20)).filter(Boolean); if (!v.length) return; for (const x of v) { if (s.names.includes(x)) { toast('같은 이름이 있어요. 구분되게 적어 주세요.', 'err'); continue; } if (s.names.length >= MAX) { toast(`${MAX}명까지 할 수 있어요.`, 'err'); break; } s.names.push(x); } name.value = ''; save(); show(); name.focus(); };
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } }); show();
      return [h('div', { class: 'lf-lead' }, h('b', {}, '함께할 사람을 적어 주세요'), h('p', {}, '휴대폰을 돌려 가며 자기 쪽지만 펴 봐요. 한 사람씩 몰래 챙겨 주고 마지막에 밝혀요.')), h('div', { class: 'lf-add' }, name, actBtn('추가', 'btn--ghost', async () => add())), list, count, more, go];
    };
    const play = (pairs: [string, string][]) => s.shown ? [h('div', { class: 'lf-lead' }, h('b', {}, '서로의 마니또예요')), h('ul', { class: 'mn-all' }, ...pairs.map(([a, b]) => h('li', {}, h('span', {}, raw(a)), h('small', {}, '챙긴 사람'), h('span', {}, raw(b)))))] : [
      h('div', { class: 'lf-lead' }, h('b', {}, s.seen.length < pairs.length ? '자기 이름을 눌러 쪽지를 펴세요' : '모두 쪽지를 봤어요'), h('p', {}, `${pairs.length}명 가운데 ${s.seen.length}명이 봤어요`)),
      h('ul', { class: 'mr-list lf-due' }, ...pairs.map(([a, b]) => h('li', {}, h('b', {}, raw(a)), actBtn(s.seen.includes(a) ? '다시 보기' : '쪽지 펴기', s.seen.includes(a) ? 'btn--ghost' : 'btn--primary', async () => see(a, b))))),
      actBtn('모두 밝히기', 'btn--ghost btn--block', async () => confirmAction('누가 누구의 마니또였는지 모두 보여 줄까요?', async () => { s.shown = true; save(); draw(); }))];
    const draw = () => set(body, ...(s.pairs ? [...play(s.pairs), actBtn('새로 뽑기', 'btn--ghost btn--block', async () => confirmAction('지금 결과를 지우고 처음부터 할까요? 이름은 남겨 둬요.', async () => { s = { ...s, pairs: null, seen: [], shown: false }; save(); draw(); }))] : setup()),
      h('section', { class: 'lf-lead' }, h('h2', {}, '멀리 있는 사람과 하려면'), h('p', {}, '단톡방의 + 단추에서 마니또를 누르면 각자 휴대폰에서 자기 쪽지만 열 수 있어요.'), h('p', {}, h('a', { href: '#/talk' }, '대화방 고르기'))));
    draw(); return [body];
  });
}
