/** 탈퇴 창. 쇼핑 기록은 서버가, 톡 계정은 채팅 서버가 지운다. 끝나면 이 기기의 기록도 지운다 */
import '../talk.css'; // 확인 칸·입력 칸 모양
import { api, ApiFailure } from '../api/index.ts';
import { TALK } from '../talk/flag.ts';
import { MatrixError } from '../talk/matrix.ts';
import { h, toast, withBusy } from './dom.ts';
import { openModal } from './modal.ts';

/** 이 앱이 저장한 값만 지운다 (같은 주소의 다른 서비스 값은 그대로) */
export function wipeLocal(...stores: Storage[]) {
  for (const s of stores) for (let i = s.length - 1; i >= 0; i--) { const k = s.key(i); if (k?.startsWith('kkb-')) s.removeItem(k); }
}

export async function openWithdraw() {
  const talk = TALK ? await import('../talk/session.ts') : null;
  talk?.restore();
  const c = talk?.client ?? null;
  if (talk && !c) { toast('톡에 로그인한 뒤 이용해 주세요.', 'err'); return; }
  const ok = h('input', { type: 'checkbox', required: true });
  const pw = h('input', { class: 'inp', type: 'password', name: 'password', autocomplete: 'current-password', required: true });
  const btn = h('button', { class: 'btn btn--block', type: 'submit' }, '탈퇴하기');
  const form = h('form', { class: 'sheet talk-ask' }, h('h2', {}, '정말 탈퇴할까요?'),
    h('ul', { class: 'bullets' },
      h('li', {}, '포인트, 할인권, 쿠폰, 게임 기록, 후기가 모두 사라지고 되돌릴 수 없어요.'),
      c ? h('li', {}, '톡 계정도 없어지고 같은 아이디는 다시 쓸 수 없어요. 이미 보낸 메시지는 상대방 대화방에 남을 수 있어요. 지우고 싶은 메시지는 먼저 삭제해 주세요.')
        : h('li', {}, '까까바 앱 회원 정보는 그대로예요. 연결만 끊어져요.'),
      h('li', {}, '신고와 이용 제한 기록은 누구인지 알 수 없는 번호로 남아요.')),
    h('label', { class: 'talk-check' }, ok, '내용을 확인했어요'),
    c ? h('label', { class: 'field' }, '톡 비밀번호', pw) : null, btn);
  let talkGone = false; // 톡 계정은 지웠는데 쇼핑 기록에서 끊긴 경우: 다시 누르면 쇼핑부터 이어서 한다
  let unsure = false; // 톡 탈퇴를 보냈는데 답을 못 받은 경우: 다음에 토큰이 무효면 지워진 것이다
  const box = openModal(form, { label: '탈퇴', onClose: () => { if (talkGone || unsure) talk?.end(); } });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void withBusy(btn, async () => {
      const back = c?.onLogout;
      try {
        if (c && !talkGone) {
          await api.raw('POST', '/v1/me/withdraw', { confirm: '탈퇴', check: true }); // 쇼핑 탈퇴가 되는지 먼저 확인한다: 톡 계정이 없어지면 새로 연결할 수 없다
          c.onLogout = () => {};
          const ids = await import('../talk/nick.ts'), nick = await ids.dropNick(c).catch(() => null); // 놓지 못해도 탈퇴는 된다
          try { await c.deactivate(pw.value); unsure = false; }
          catch (e) {
            if (!(unsure && (e as { code?: string }).code === 'M_UNKNOWN_TOKEN')) { unsure ||= !(e instanceof MatrixError) || e.status >= 500; if (nick && !unsure) await ids.setNick(c, nick).catch(() => {}); throw e; }
          }
          talkGone = true; c.stop();
        }
        await api.raw('POST', '/v1/me/withdraw', { confirm: '탈퇴' });
      } catch (e) {
        if (c && back && !talkGone && !unsure) c.onLogout = back;
        toast((e as { code?: string }).code === 'M_FORBIDDEN' ? '비밀번호를 확인해 주세요.'
          : talkGone ? '톡 계정은 지웠지만 쇼핑 기록을 지우지 못했어요. 이 창을 닫지 말고 다시 눌러 주세요.'
          : unsure ? '톡 서버의 답을 받지 못했어요. 이 창을 닫지 말고 비밀번호를 넣어 다시 눌러 주세요.'
          : e instanceof ApiFailure ? e.message : '탈퇴하지 못했어요. 잠시 후 다시 시도해 주세요.', 'err');
        return;
      } finally { pw.value = ''; pw.required = !talkGone; }
      box.close(); talk?.end();
      try { wipeLocal(localStorage, sessionStorage); } catch { /* 저장소를 쓸 수 없으면 지울 것도 없다 */ }
      toast('탈퇴했어요. 그동안 이용해 주셔서 고맙습니다.');
      setTimeout(() => { location.hash = '#/'; location.reload(); }, 1200); // 메모리에 남은 값까지 비운다
    });
  });
}
