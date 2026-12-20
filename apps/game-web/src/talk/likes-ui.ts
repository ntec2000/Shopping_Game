/** 내 관심사 고르기, 찾은 관심사 보기와 지우기, 맞춤 소식 */
import { h, toast, tr } from '../ui/dom.ts';
import { HOBBIES, HOBBY_GROUPS } from './app/likes.ts';
import { cardBadge, ctxActive, type CtxEntry } from './app/context-ads.ts';
import { ctxPrefs, likes, mine, openCtxSetting, saveLikes } from './room-tools.ts';
import { actBtn } from './session.ts';
import { t } from './i18n/index.ts';

const name = (id: string) => { const x = HOBBIES.find((y) => y[0] === id); return x ? `${x[1]} ${x[2]}` : ''; };
const opened = new Set<string>([HOBBY_GROUPS[0]![0]]); // 다시 그려도 펼친 분류를 그대로 둔다
export const likePicker = (changed: () => void) => h('div', { class: 'like-groups' }, ...HOBBY_GROUPS.map(([group, items]) => {
  const count = h('small', {}), tell = () => { const n = items.filter((x) => likes().picked.includes(x[0])).length; count.textContent = n ? tr('{0}개 골랐어요').replace('{0}', String(n)) : ''; };
  const box = h('details', { open: opened.has(group) }, h('summary', {}, h('span', {}, h('b', {}, group), count)),
    h('div', { class: 'like-pick', role: 'group', 'aria-label': group }, ...items.map(([id, icon, label]) => {
      const b = h('button', { type: 'button', 'aria-pressed': String(likes().picked.includes(id)), onclick: () => {
        const l = likes(), on = l.picked.includes(id);
        saveLikes({ ...l, asked: true, picked: on ? l.picked.filter((x) => x !== id) : [...l.picked, id] });
        b.setAttribute('aria-pressed', String(!on)); tell(); changed();
      } }, h('span', { 'aria-hidden': 'true' }, icon), label);
      return b;
    })));
  box.addEventListener('toggle', () => { if (box.open) opened.add(group); else opened.delete(group); });
  tell(); return box;
}));
const card = (e: CtxEntry) => h('a', { class: 'like-card', href: e.route }, h('span', { 'aria-hidden': 'true' }, e.emoji ?? '✨'), h('span', {}, h('b', {}, e.title), e.sub ? h('small', {}, e.sub) : null), h('em', {}, cardBadge({ label: e.kind }, t)));
/** 처음 들어온 사람에게 한 번만 묻는다 */
export function askLikes(): HTMLElement | null {
  if (likes().asked) return null;
  const box = h('section', { class: 'sheet like-ask' });
  const done = h('div', {}), draw = () => done.replaceChildren(actBtn(likes().picked.length ? '다 골랐어요' : '나중에 고를게요', 'btn--block', async () => { saveLikes({ ...likes(), asked: true }); box.remove(); }));
  box.append(h('h2', {}, '무엇을 좋아하세요?'), h('p', { class: 'muted' }, '고른 것은 이 기기에만 저장해요. 언제든 바꿀 수 있어요.'), likePicker(draw), done);
  draw(); return box;
}
export function likesBox(): HTMLElement {
  const pick = h('div', {}), box = h('div', { class: 'like-box' }), picks = () => pick.replaceChildren(likePicker(() => draw()));
  const rest = h('div', { class: 'like-box' });
  const draw = () => {
    const l = likes(), on = ctxActive(ctxPrefs()), seen = Object.entries(l.seen).sort((a, b) => b[1] - a[1]), cards = on ? mine() : [];
    rest.replaceChildren(
      h('section', { class: 'sheet' }, h('h2', {}, '맞춤 소식과 광고'), h('p', {}, on ? `켜져 있어요. ${ctxPrefs().ads ? '광고도 함께 보여요.' : '광고는 빼고 정보만 보여요.'}` : '꺼져 있어요. 동의하면 고른 것과 대화 속 관심사에 맞는 소식을 보여 드려요.'),
        ...cards.map(card), on && !cards.length ? h('p', { class: 'muted' }, l.picked.length ? '지금은 맞는 소식이 없어요.' : '좋아하는 것을 고르면 소식이 보여요.') : null, actBtn(on ? '맞춤 소식 끄기·바꾸기' : '자세히 보고 정하기', 'btn--block', async () => openCtxSetting(draw))),
      h('section', { class: 'sheet' }, h('h2', {}, '대화에서 찾은 관심사'), seen.length ? h('ul', { class: 'like-seen' }, ...seen.map(([id, n]) => h('li', {}, h('span', {}, name(id)), h('small', {}, `${n}번`), actBtn('지우기', 'btn--sm btn--ghost', async () => { const { [id]: _, ...rest } = likes().seen; saveLikes({ ...likes(), seen: rest }); draw(); })))) : h('p', { class: 'muted' }, '아직 없어요. 맞춤 소식을 켠 뒤 내가 쓴 말에서만 찾아요. 비밀 대화방, 숨긴 방, 민감한 말은 보지 않고, 대화 글은 남기지 않아요.'),
        l.picked.length || seen.length ? actBtn('내 관심사 모두 지우기', 'btn--ghost', async () => { saveLikes({ ...likes(), picked: [], seen: {} }); picks(); draw(); toast('모두 지웠어요.'); }) : null));
  };
  box.append(h('section', { class: 'sheet' }, h('h2', {}, '좋아하는 것'), h('p', { class: 'muted' }, '이 기기에만 저장하고 서버로 보내지 않아요.'), pick), rest);
  picks(); draw(); return box;
}
