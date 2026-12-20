/** 쉬운 화면(#/simple): 큰 단추 몇 개로 대화, 전화, 도움 요청만 한다. 가족이 대신 켜 줄 수 있게 초대 글도 보낸다 */
import '../club.css';
import '../simple.css';
import { h, raw, toast } from '../ui/dom.ts';
import { easyOn, setEasy } from '../ui/easy.ts';
import { canSpeak, speak } from '../ui/voice.ts';
import { openModal } from '../ui/modal.ts';
import { roomHref, talkPage, txnId } from '../talk/session.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { action, friends, strings } from './club.ts';

export const HELPERS = 'com.kkakkabatalk.helpers'; // 내 계정 데이터: 도와줄 가족 (세 명까지)
export const helpersOf = (c: MatrixClient) => { const all = friends(c); return strings(c.account.get(HELPERS)?.users, 3).filter((u) => all.includes(u)); };
const nameOf = (c: MatrixClient, u: string) => [...c.rooms.values()].find((r) => r.members[u]?.name)?.members[u]?.name ?? u.slice(1).split(':')[0]!;
/** 도와줄 사람에게 글을 보낸다. 보낸 사람 수를 돌려준다 */
export async function askHelp(c: MatrixClient, text: string) { const list = helpersOf(c); for (const u of list) await c.send(await c.openDm(u), text, txnId()); return list.length; }
const people = (c: MatrixClient, title: string, run: (user: string) => Promise<unknown>) => {
  const list = friends(c), m = openModal(h('div', { class: 'sheet club sm' }, h('h2', {}, title), ...(list.length ? list.map((u) => action(nameOf(c, u), async () => { await run(u); m.close(); }, 'btn--ghost btn--block')) : [h('p', {}, '대화한 친구가 아직 없어요.')])), { label: title });
};
export function simplePage() {
  const page = talkPage('쉬운 화면', (c) => {
    const helpers = helpersOf(c), on = easyOn(), tile = (em: string, name: string, fn: () => Promise<unknown>) => { const b = action('', fn, 'sm-tile'); b.append(h('span', { 'aria-hidden': 'true' }, em), h('b', {}, name)); return b; };
    const call = async (u: string) => { const id = await c.openDm(u), r = c.rooms.get(id); if (!r) { location.hash = roomHref(id); return; } await (await import('../talk/call-ui.ts')).startCall(c, r, false); };
    return [h('div', { class: 'club sm' }, h('div', { class: 'sm-grid' },
      tile('💬', '대화하기', async () => { location.hash = '#/talk'; }), tile('📞', '전화하기', async () => people(c, '누구에게 전화할까요?', call)),
      tile('🙋', '도와주세요', async () => { if (!helpers.length) { pickHelpers(c); return; } const n = await askHelp(c, '도움이 필요해요. 전화해 주세요.'); toast(`${n}명에게 도와 달라고 보냈어요.`); }), tile('📅', '오늘 일정', async () => { location.hash = '#/calendar'; })),
      h('section', { class: 'sheet' }, h('h2', {}, '쉬운 모드'), h('p', {}, '글자와 단추가 커지고, 흐르는 소식과 움직임이 사라져요. 대화방에는 말로 쓰기 단추가 생겨요.'), action(on ? '쉬운 모드 끄기' : '쉬운 모드 켜기', async () => { setEasy(!on); dispatchEvent(new Event('kkb-easy')); toast(on ? '원래 크기로 바꿨어요.' : '크게 바꿨어요.'); }, 'btn--primary btn--block')),
      h('section', { class: 'sheet' }, h('h2', {}, '도와줄 가족'), h('p', {}, helpers.length ? raw(helpers.map((u) => nameOf(c, u)).join(', ')) : '정해 두면 단추 하나로 도움을 부를 수 있어요.'), action('가족 정하기', async () => pickHelpers(c), 'btn--ghost btn--block'),
        action('가족에게 쉬운 화면 보내기', async () => people(c, '누구에게 보낼까요?', async (u) => { await c.send(await c.openDm(u), `글자를 크게 보는 쉬운 화면이에요. 눌러서 켜 보세요. ${location.origin}${location.pathname}#/simple`, txnId()); toast('보냈어요.'); }), 'btn--ghost btn--block')),
      h('section', { class: 'sheet sm-care' }, h('h2', {}, '돈을 달라는 글을 받았나요?'), h('p', { id: 'smc' }, '가족이라고 해도 돈, 비밀번호, 인증 번호를 달라고 하면 먼저 전화로 목소리를 확인하세요. 은행과 경찰은 톡으로 돈을 보내라고 하지 않아요.'), canSpeak() ? action('읽어 주기', async () => speak(document.getElementById('smc')!.textContent!, 'ko'), 'btn--ghost btn--block') : null, h('a', { class: 'btn btn--block', href: 'tel:112' }, '112에 전화하기')))];
  });
  const again = () => void import('../talk/session.ts').then((x) => x.paint()); addEventListener('kkb-easy', again);
  return { ...page, dispose: () => { removeEventListener('kkb-easy', again); page.dispose?.(); } };
}
function pickHelpers(c: MatrixClient) {
  const now = helpersOf(c), rows = friends(c).map((u) => ({ u, el: h('input', { type: 'checkbox', checked: now.includes(u), 'aria-label': nameOf(c, u) }) }));
  const m = openModal(h('div', { class: 'sheet club sm' }, h('h2', {}, '도와줄 가족 (세 명까지)'), ...(rows.length ? rows.map((x) => h('label', { class: 'sm-pick' }, x.el, raw(nameOf(c, x.u)))) : [h('p', {}, '먼저 가족과 대화를 시작해 주세요.')]), action('저장', async () => {
    const users = rows.filter((x) => x.el.checked).map((x) => x.u); if (users.length > 3) throw new Error('세 명까지 고를 수 있어요.'); await c.setAccount(HELPERS, { users }); m.close(); toast('저장했어요.');
  }, 'btn--primary btn--block')), { label: '도와줄 가족' });
}
