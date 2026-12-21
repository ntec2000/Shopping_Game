/** 간편 로그인이 붙인 아이디와 이름(kakao_123…)을 쓰는 회원: 직접 정해야 앱이 열린다 */
import '../talk.css';
import '../welcome.css';
import { h } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { autoName, markNamed } from '../ui/access-gate.ts';
import { facePicker } from '../talk/face-pick.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { idField, myId } from '../talk/nick.ts';
import { actBtn, client, end } from '../talk/session.ts';

/** 아이디나 이름이 자동으로 붙은 그대로인지. 서버에 아이디 바꾸기가 아직 없으면 이름만 본다 */
export async function mustRename(c: MatrixClient): Promise<boolean> {
  const me = c.session.userId, [p, x] = await Promise.all([c.profile(me), myId<{ names?: Record<string, string> }>(c, { names: [me] })]);
  return autoName(p.name) || (!!x && !x.names?.[me]);
}
export function renamePage(done: () => void): Page {
  const c = client!, name = h('input', { class: 'inp', maxlength: 30, autocomplete: 'nickname', value: autoName(c.me.name) ? '' : c.me.name, placeholder: '예: 홍길동' }), id = idField(c);
  return { title: '아이디와 이름 정하기', el: h('div', { class: 'wel-page' }, h('section', { class: 'sheet wel-step' }, h('h1', {}, '아이디와 이름을 정해 주세요'),
    h('p', {}, '간편 로그인이 자동으로 붙인 아이디와 이름은 쓸 수 없어요. 친구가 알아볼 수 있게 직접 정해 주세요.'),
    h('p', { class: 'muted' }, '정해야 까까바톡을 쓸 수 있어요. 대화, 친구, 포인트는 그대로 남아요.'), ...facePicker(c), h('label', { class: 'field' }, '톡에서 쓸 이름', name), id.el,
    actBtn('정하고 시작하기', 'btn--block', async () => {
      const v = name.value.trim(); if (!v) throw new Error('이름을 적어 주세요.');
      if (v !== c.me.name) await c.setName(v);
      await id.save(); markNamed(c.session.userId); done();
    }),
    actBtn('로그아웃', 'btn--ghost btn--block', async () => { await c.logout().catch(() => {}); end(); }))) };
}
