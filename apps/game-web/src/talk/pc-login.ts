import { acts, h, set, toast, withBusy } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { qrImg } from '../ui/qr.ts';
import type { Page } from '../ui/shell.ts';
import { KitError } from './kit/errors.ts';
import { LOGIN_QR_PREFIX, readQr } from './kit/login.ts';
import { MatrixClient, safeTransport, type Session } from './matrix.ts';
import { greetPc, offer, waitForPhone } from './pc-relay.ts';
import { actBtn, message, talkPage } from './session.ts';

const number = (n: string) => h('p', { class: 'talk-number', 'aria-label': `확인 숫자 ${n}` }, n);

/** PC 쪽: QR을 보여 주고 기다린다 */
export async function openQrLogin(done: (s: Session) => void) {
  if (!safeTransport(location.protocol, location.hostname)) { toast('안전한 연결에서만 쓸 수 있어요.', 'err'); return; }
  const o = await offer(`${location.origin}${location.pathname}`), stop = new AbortController();
  const body = h('div', { class: 'wl-qr' }, qrImg(o.url, 'PC 로그인 QR 코드', 220), h('p', { role: 'status' }, '휴대폰 카메라로 찍어 주세요. 2분 동안 쓸 수 있어요.'));
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, 'QR로 로그인'), body), { label: 'QR로 로그인', onClose: () => stop.abort() });
  try {
    const got = await waitForPhone(o, (n) => set(body, h('p', {}, '휴대폰에 이 숫자를 넣어 주세요.'), number(n)), stop.signal);
    set(body, h('p', {}, `${got.userId} 계정으로 로그인할까요?`),
      acts(actBtn('로그인', 'btn--block', async () => { const s = await MatrixClient.loginToken(got.token); m.close(); done(s); }),
      actBtn('아니요', 'btn--ghost btn--block', async () => m.close())));
  } catch (e) {
    if (!stop.signal.aborted) set(body, h('p', { role: 'alert' }, message(e)), actBtn('QR 새로 만들기', 'btn--block', async () => { m.close(); void openQrLogin(done); }));
  }
}

/** 휴대폰 쪽: QR로 열린 화면 */
export function pcLoginPage(code: string): Page {
  let el: HTMLElement | null = null;
  return talkPage('PC 로그인', (c) => [el ??= approve(c, code)]);
}
function approve(c: MatrixClient, code: string) {
  if (!readQr(LOGIN_QR_PREFIX + code)) return h('section', { class: 'sheet' }, h('p', {}, 'QR이 맞지 않아요. PC에서 QR을 새로 만들어 다시 찍어 주세요.'));
  const box = h('section', { class: 'sheet talk-ask' }, h('h2', {}, 'PC에서 로그인할까요?'), h('p', {}, c.session.userId),
    h('p', {}, 'PC에서 로그인하면 이 휴대폰은 로그아웃돼요.'), h('p', {}, '지금 내 앞에 있는 PC 화면의 QR일 때만 허락해 주세요. 남이 보내 준 QR이라면 내 대화를 모두 보게 돼요.'),
    actBtn('내 앞의 PC가 맞아요', 'btn--block', async () => ask(await greetPc(c, code))));
  const ask = (allow: Awaited<ReturnType<typeof greetPc>>) => {
    const num = h('input', { class: 'inp', inputmode: 'numeric', autocomplete: 'off', maxlength: 2, pattern: '[0-9]{2}', required: true });
    const pw = h('input', { class: 'inp', type: 'password', autocomplete: 'current-password', required: true });
    const btn = h('button', { class: 'btn btn--block', type: 'submit' }, 'PC 로그인 허락');
    const form = h('form', { class: 'talk-ask' }, h('label', { class: 'field' }, 'PC 화면에 보이는 숫자 2자리', num), h('label', { class: 'field' }, '비밀번호 한 번 더', pw), btn);
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      void withBusy(btn, async () => {
        try { await allow(num.value, pw.value); set(box, h('h2', {}, '허락했어요'), h('p', { role: 'status' }, 'PC에서 ‘로그인’을 누르면 끝나요.')); }
        catch (e) { if (e instanceof KitError && e.code === 'expired') set(box, h('p', { role: 'alert' }, message(e))); else toast(message(e), 'err'); } finally { pw.value = ''; }
      });
    });
    set(box, h('h2', {}, 'PC 화면의 숫자를 넣어 주세요'), h('p', { class: 'muted' }, '숫자는 몇 초 뒤에 나타나요. 다른 사람이 알려 준 숫자는 넣지 마세요.'), form); num.focus();
  };
  return box;
}
