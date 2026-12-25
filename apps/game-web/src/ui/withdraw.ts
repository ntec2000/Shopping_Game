/** 탈퇴 창. 쇼핑 기록은 서버가, 톡 계정은 채팅 서버가 지운다. 끝나면 이 기기의 기록도 지운다 */
import '../talk.css'; // 확인 칸·입력 칸 모양
import './withdraw.css';
import { api, ApiFailure } from '../api/index.ts';
import { TALK } from '../talk/flag.ts';
import { MatrixError } from '../talk/matrix.ts';
import { shopGate } from '../api/talk-shop.ts';
import { h, toast, withBusy } from './dom.ts';
import { openModal } from './modal.ts';
import { push } from './turn.ts';

/** 이 앱이 저장한 값만 지운다 (같은 주소의 다른 서비스 값은 그대로) */
export function wipeLocal(...stores: Storage[]) {
  for (const s of stores) for (let i = s.length - 1; i >= 0; i--) { const k = s.key(i); if (k?.startsWith('kkb-')) s.removeItem(k); }
}

/** 서버 Withdraw::WHY와 같은 키 */
export const WHY = [['hard', '쓰기 어려워요'], ['missing', '필요한 기능이 없어요'], ['noisy', '알림이나 광고가 많아요'], ['error', '오류가 잦아요'], ['privacy', '개인정보가 걱정돼요'], ['friends', '함께 쓰는 친구가 없어요'], ['again', '다른 계정으로 쓸 거예요'], ['etc', '다른 이유가 있어요'], ['skip', '답하지 않을래요']] as const;

/** 로그아웃 확인 */
export function openLogout() {
  const m = openModal(h('div', { class: 'sheet talk-ask lv-ask' }, h('h2', {}, '로그아웃할까요?'), h('p', { class: 'muted' }, '이 기기에서만 로그아웃돼요. 대화와 포인트는 그대로 있어요.'),
    h('div', { class: 'lv-two' }, h('button', { type: 'button', class: 'btn btn--line', onclick: () => m.close() }, '취소'),
      h('button', { type: 'button', class: 'btn', onclick: (e: Event) => void withBusy(e.currentTarget as HTMLButtonElement, async () => { const t = await import('../talk/session.ts'); await t.client?.logout().catch(() => {}); m.close(); t.end(); }) }, '로그아웃'))), { label: '로그아웃' });
}

/** 잘못 눌러도 지워지지 않게: 1 알리기 → 2 이유 → 3 본인 확인과 마지막 단추. 앞의 두 단계는 아무것도 지우지 않는다 */
export function openWithdraw() {
  let why = '', note = '';
  const body = h('div', { class: 'sheet talk-ask lv-ask' }), m = openModal(body, { label: '탈퇴' });
  const stay = (label: string) => h('button', { type: 'button', class: 'btn btn--block', onclick: () => m.close() }, label), on = (label: string, run: () => void) => h('button', { type: 'button', class: 'lv-next', onclick: run }, label);
  const steps = (n: number) => h('p', { class: 'lv-step' }, `${n} / 3`);
  const first = () => body.replaceChildren(steps(1), h('h2', {}, '정말 탈퇴하시겠어요?'), h('p', {}, '탈퇴하면 포인트, 할인권, 게임 기록과 톡 계정이 모두 사라지고 되돌릴 수 없어요.'), h('p', { class: 'muted' }, '잠시 쉬고 싶다면 로그아웃만 해도 돼요. 기록은 그대로 남아요.'), stay('계속 쓸게요'), on('탈퇴 계속하기', second));
  const second = () => push(body, reason, 1), reason = () => {
    const box = h('textarea', { class: 'inp', rows: 3, maxlength: 200, placeholder: '더 알려 주실 말이 있으면 적어 주세요. 이름과 연락처는 적지 마세요.', 'aria-label': '더 알려 주실 말', oninput: () => { note = box.value; } }); box.value = note;
    const next = on('다음', () => { m.close(); void lastStep(why, note); }) as HTMLButtonElement; next.disabled = !why;
    body.replaceChildren(steps(2), h('h2', {}, '떠나는 이유를 알려 주세요'), h('p', { class: 'muted' }, '누가 썼는지 남기지 않고, 앱을 고치는 데만 참고해요.'),
      h('div', { class: 'lv-why', role: 'radiogroup', 'aria-label': '떠나는 이유' }, ...WHY.map(([id, name]) => h('label', {}, h('input', { type: 'radio', name: 'why', value: id, checked: why === id, onchange: () => { why = id; next.disabled = false; } }), h('span', {}, name)))), box, stay('그만두고 계속 쓸게요'), next);
  };
  first();
}

async function lastStep(why: string, note: string) {
  const talk = TALK ? await import('../talk/session.ts') : null;
  talk?.restore();
  const c = talk?.client ?? null;
  if (talk && !c) { toast('톡에 로그인한 뒤 이용해 주세요.', 'err'); return; }
  let way: Awaited<ReturnType<NonNullable<typeof c>['leaveWay']>> | null = null;
  try { way = c && await c.leaveWay(); } catch (e) { toast(talk!.message(e), 'err'); return; }
  const sso = way && 'url' in way ? way : null;
  const ok = h('input', { type: 'checkbox', required: true });
  const pw = h('input', { class: 'inp', type: 'password', name: 'password', autocomplete: 'current-password', required: !!c && !sso });
  const btn = h('button', { class: 'btn btn--block lv-bye', type: 'submit', disabled: !!sso }, '탈퇴하고 모두 지우기');
  const form = h('form', { class: 'sheet talk-ask lv-ask' }, h('p', { class: 'lv-step' }, '3 / 3'), h('h2', {}, '마지막 확인이에요'),
    h('ul', { class: 'bullets' },
      h('li', {}, '포인트, 할인권, 쿠폰, 게임 기록, 후기가 모두 사라지고 되돌릴 수 없어요.'),
      c ? h('li', {}, '톡 계정도 없어지고 같은 아이디는 다시 쓸 수 없어요. 이미 보낸 메시지는 상대방 대화방에 남을 수 있어요. 지우고 싶은 메시지는 먼저 삭제해 주세요.')
        : h('li', {}, '까까바 앱 회원 정보는 그대로예요. 연결만 끊어져요.'),
      sso ? h('li', {}, '같은 간편 로그인 계정으로는 다시 가입할 수 없어요.') : null,
      h('li', {}, '신고와 이용 제한 기록은 누구인지 알 수 없는 번호로 남아요.')),
    h('label', { class: 'talk-check' }, ok, '내용을 확인했어요'),
    sso ? h('p', { class: 'muted' }, '새 창에서 가입할 때 쓴 간편 로그인을 한 번 더 하고 돌아와 주세요. 그러면 탈퇴할 수 있어요.') : null,
    sso ? h('a', { class: 'btn btn--ghost btn--block', href: sso.url, target: '_blank', rel: 'noopener', onclick: () => { btn.disabled = false; } }, '간편 로그인으로 본인 확인') : c ? h('label', { class: 'field' }, '톡 비밀번호', pw) : null, btn, h('button', { type: 'button', class: 'lv-next', onclick: () => box.close() }, '그만두고 계속 쓸게요'));
  let shop = true; // 쇼핑 서버가 아직 연결되지 않았으면(주소가 없음) 지울 쇼핑 기록도 없다
  let talkGone = false; // 톡 계정은 지웠는데 쇼핑 기록에서 끊긴 경우: 다시 누르면 쇼핑부터 이어서 한다
  let unsure = false; // 톡 탈퇴를 보냈는데 답을 못 받은 경우: 다음에 토큰이 무효면 지워진 것이다
  const box = openModal(form, { label: '탈퇴', onClose: () => { if (talkGone || unsure) talk?.end(); } });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void withBusy(btn, async () => {
      const back = c?.onLogout;
      try {
        if (c && !talkGone) {
          await api.raw('POST', '/v1/me/withdraw', { confirm: '탈퇴', check: true }).then(() => { shop = true; }, (e) => { if (!TALK || !shopGate.closed) throw e; shop = false; }); // 쇼핑 탈퇴가 되는지 먼저 확인한다: 톡 계정이 없어지면 새로 연결할 수 없다
          c.onLogout = () => {};
          const ids = await import('../talk/nick.ts'), nick = await ids.dropNick(c).catch(() => null); // 놓지 못해도 탈퇴는 된다
          await import('../talk/passkey-login.ts').then((m) => m.forgetAll(c)).catch(() => {}); // 패스키부터 지운다(서버도 탈퇴한 계정을 보면 지운다)
          try { await c.deactivate(sso ? { session: sso.session } : { password: pw.value }); unsure = false; }
          catch (e) {
            if (!(unsure && (e as { code?: string }).code === 'M_UNKNOWN_TOKEN')) { unsure ||= !(e instanceof MatrixError) || e.status >= 500; if (nick && !unsure) await ids.setNick(c, nick).catch(() => {}); throw e; }
          }
          talkGone = true; c.stop();
        }
        if (shop) await api.raw('POST', '/v1/me/withdraw', { confirm: '탈퇴', why, note });
      } catch (e) {
        if (c && back && !talkGone && !unsure) c.onLogout = back;
        toast(sso && e instanceof MatrixError && e.status === 401 && !unsure && !talkGone ? '본인 확인이 아직 안 됐어요. [간편 로그인으로 본인 확인]을 먼저 마쳐 주세요.'
          : (e as { code?: string }).code === 'M_FORBIDDEN' ? '비밀번호를 확인해 주세요.'
          : talkGone ? '톡 계정은 지웠지만 쇼핑 기록을 지우지 못했어요. 이 창을 닫지 말고 다시 눌러 주세요.'
          : unsure && sso ? '톡 서버의 답을 받지 못했어요. 이 창을 닫지 말고 다시 눌러 주세요.'
          : unsure ? '톡 서버의 답을 받지 못했어요. 이 창을 닫지 말고 비밀번호를 넣어 다시 눌러 주세요.'
          : e instanceof ApiFailure ? e.message : '탈퇴하지 못했어요. 잠시 후 다시 시도해 주세요.', 'err');
        return;
      } finally { pw.value = ''; pw.required = !!c && !sso && !talkGone; }
      box.close(); talk?.end();
      try { wipeLocal(localStorage, sessionStorage); } catch { /* 저장소를 쓸 수 없으면 지울 것도 없다 */ }
      toast('탈퇴했어요. 그동안 이용해 주셔서 고맙습니다.');
      setTimeout(() => { location.hash = '#/'; location.reload(); }, 1200); // 메모리에 남은 값까지 비운다
    });
  });
}
