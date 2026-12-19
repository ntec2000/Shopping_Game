import { h, toast, withBusy } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { openWithPin, pinOk, sealWithPin, type Session as Sealed, type Vault } from './kit/login.ts';
import { PIN_KEY, type Session } from './matrix.ts';

/** PIN으로 빠르게 열기: 로그인 정보를 이 기기 안에만 잠가 둔다. shortcut: 6자리라 기기 저장소를 통째로 빼내면 풀 수 있다, 지문(패스키)을 붙이면 더 안전하다 */
export function readVault(): Vault | null {
  try { const v = JSON.parse(localStorage.getItem(PIN_KEY) ?? 'null') as Vault | null; return v?.v === 1 && typeof v.userId === 'string' && typeof v.data === 'string' ? v : null; } catch { return null; }
}
const save = (v: Vault) => localStorage.setItem(PIN_KEY, JSON.stringify(v));
const pinInput = (label: string) => h('input', { class: 'inp', type: 'password', inputmode: 'numeric', maxlength: 6, autocomplete: 'off', required: true, 'aria-label': label });

export async function setPin(s: Session, pin: string, iter?: number) { save(await sealWithPin(s as unknown as Sealed, pin, iter)); }
export type Unlock = { session: Session } | { waitMs: number; left: number };
export async function unlock(pin: string, now = Date.now()): Promise<Unlock> {
  const v = readVault(); if (!v) return { waitMs: 0, left: 0 };
  const r = await openWithPin(v, pin, now);
  if (r.wipe) localStorage.removeItem(PIN_KEY); else save(r.vault);
  return r.session ? { session: r.session as unknown as Session } : { waitMs: r.waitMs, left: r.wipe ? 0 : 10 - r.vault.fails };
}

export function openPinSetup(s: Session, changed: () => void) {
  if (readVault()) { localStorage.removeItem(PIN_KEY); toast('PIN을 껐어요. 다음에는 비밀번호로 들어와요.'); changed(); return; }
  const a = pinInput('새 PIN 6자리'), b = pinInput('PIN 한 번 더'), btn = h('button', { class: 'btn btn--block', type: 'submit' }, 'PIN 켜기');
  const form = h('form', { class: 'sheet talk-ask' }, h('h2', {}, 'PIN으로 빠르게 열기'),
    h('p', { class: 'muted' }, '앱을 닫았다 열 때 비밀번호 대신 숫자 6자리로 들어와요. 여럿이 쓰는 기기에서는 켜지 마세요.'),
    h('label', { class: 'field' }, '새 PIN 6자리', a), h('label', { class: 'field' }, 'PIN 한 번 더', b), btn);
  const m = openModal(form, { label: 'PIN으로 빠르게 열기' });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!pinOk(a.value)) { toast('숫자 6자리로, 같은 숫자나 이어지는 숫자는 피해 주세요.', 'err'); return; }
    if (a.value !== b.value) { toast('두 번 넣은 PIN이 달라요.', 'err'); return; }
    void withBusy(btn, async () => { try { await setPin(s, a.value); m.close(); toast('이제 PIN으로 열 수 있어요'); changed(); } catch { toast('이 기기에는 저장할 수 없어요.', 'err'); } });
  });
}

/** 저장된 로그인이 있을 때 로그인 칸 위에 붙는 PIN 칸 */
export function pinForm(done: (s: Session) => void): HTMLElement | null {
  const v = readVault(); if (!v) return null;
  const pin = pinInput('PIN 6자리'), btn = h('button', { class: 'btn btn--block', type: 'submit' }, 'PIN으로 열기');
  const form = h('form', { class: 'sheet talk-login' }, h('div', { class: 'sheet__head' }, h('h2', {}, 'PIN으로 열기')), h('p', { class: 'muted' }, v.userId), h('label', { class: 'field' }, 'PIN 6자리', pin), btn);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void withBusy(btn, async () => {
      const r = await unlock(pin.value); pin.value = '';
      if ('session' in r) { done(r.session); return; }
      if (!r.left) { form.remove(); toast('여러 번 틀려 저장된 로그인을 지웠어요. 비밀번호로 들어와 주세요.', 'err'); return; }
      toast(r.waitMs ? `${Math.ceil(r.waitMs / 60_000)}분 뒤에 다시 해 주세요.` : `PIN이 맞지 않아요. ${r.left}번 더 틀리면 지워져요.`, 'err');
    });
  });
  return form;
}
