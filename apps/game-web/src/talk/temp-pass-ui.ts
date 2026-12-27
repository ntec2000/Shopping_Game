/**
 * 관리자 임시 번호 화면(서버: talk-api/temp-pass.php, my-admin.php의 tp-*). 서버가 꺼져 있으면 '지금은 쓸 수 없어요'만 보인다.
 * 번호는 톡 비밀번호가 아니다: 아이디·번호·새 비밀번호를 함께 보내면 서버가 확인한 뒤 새 비밀번호를 넣고 모든 기기를 로그아웃시킨다.
 */
import { h, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn } from './session.ts';
import type { MatrixClient } from './matrix.ts';

const post = async <T>(body: object, token?: string): Promise<T> => {
  const r = await fetch('/talk-api/temp-pass.php', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const v = await r.json().catch(() => null) as (T & { message?: unknown }) | null;
  if (!r.ok || !v) throw new Error(typeof v?.message === 'string' ? tr(v.message) : '지금은 쓸 수 없어요. 잠시 후 다시 해 주세요.');
  return v;
};
/** 새 비밀번호 규칙(서버도 다시 본다) */
export const strong = (pw: string) => [...pw].length >= 10 && /\d/.test(pw) && /\p{Ll}/u.test(pw);

/** 회원: 로그인 화면 → 로그인이 안 되나요? → 임시 번호가 있어요 */
export function openUseCode() {
  const id = h('input', { class: 'inp', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
  const code = h('input', { class: 'inp', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 8 });
  const pw = h('input', { class: 'inp', type: 'password', autocomplete: 'new-password' });
  const pw2 = h('input', { class: 'inp', type: 'password', autocomplete: 'new-password' });
  const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '임시 번호로 새 비밀번호 정하기'),
    h('p', { class: 'muted' }, '관리자가 전화로 알려 준 8자리 번호는 10분 안에 한 번만 쓸 수 있어요. 번호를 남에게 알려 주지 마세요.'),
    h('p', { class: 'muted' }, '바꾸면 모든 기기가 로그아웃돼요. 열쇠를 보관하지 않았다면 예전 비밀 대화는 볼 수 없어요.'),
    h('label', { class: 'field' }, '아이디', id), h('label', { class: 'field' }, '임시 번호 8자리', code),
    h('label', { class: 'field' }, '새 비밀번호 (10자 이상, 숫자와 영어 소문자)', pw), h('label', { class: 'field' }, '새 비밀번호 한 번 더', pw2),
    actBtn('새 비밀번호 정하기', 'btn--block', async () => {
      if (!/^\d{8}$/.test(code.value.trim())) throw new Error('임시 번호 8자리를 적어 주세요.');
      if (!strong(pw.value)) throw new Error('새 비밀번호는 10자 이상, 숫자와 영어 소문자를 함께 넣어 주세요.');
      if (pw.value !== pw2.value) throw new Error('두 비밀번호가 달라요.');
      await post({ do: 'use', id: id.value.trim(), code: code.value.trim(), password: pw.value });
      pw.value = pw2.value = code.value = ''; m.close(); toast('비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요. 안전을 위해 쇼핑은 1시간 뒤부터 쓸 수 있어요.');
    })), { label: '임시 번호로 새 비밀번호 정하기' });
}

/** 로그인한 뒤 한 번: 관리자 도움 요청, 만든 번호, 바뀐 비밀번호를 본인에게 알린다. 내가 한 일이 아니면 취소 */
const OFF = 'kkb-tp-off', DAY = 86_400_000;
let lastAsk = 0, open = false;
/** 앱을 열 때와 다시 볼 때(10분에 한 번까지) 묻는다. 서버 스위치가 꺼져 있으면 하루 동안 묻지 않는다 */
export function watchNotice(c: MatrixClient) {
  void checkNotice(c);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastAsk > 600_000) void checkNotice(c); });
}
export async function checkNotice(c: MatrixClient) {
  if (open || Date.now() - Number(localStorage.getItem(OFF) ?? 0) < DAY) return;
  lastAsk = Date.now();
  const r = await post<{ notice: { kind: 'wait' | 'ready' | 'changed'; at: number } | null; off?: boolean }>({ do: 'notice' }, c.session.token).catch(() => null);
  if (r?.off) { localStorage.setItem(OFF, String(Date.now())); return; }
  const n = r?.notice; if (!n) return;
  // 막을 수 있는 요청(wait·ready)은 '확인'을 눌러도 다음에 또 보여 취소할 수 있게 한다. '바뀜'만 한 번 보이면 그친다
  const seen = `kkb-tp-${n.kind}-${n.at}`; if (n.kind === 'changed' && localStorage.getItem(seen)) return;
  const at = new Date(n.at * 1000).toLocaleString();
  const text = n.kind === 'changed' ? tr('{0}에 관리자 도움으로 비밀번호가 바뀌었어요. 내가 한 일이 아니면 바로 고객센터에 알려 주세요.').replace('{0}', at)
    : n.kind === 'wait' ? tr('{0}에 관리자에게 비밀번호를 새로 정할 수 있는 번호를 요청한 기록이 있어요. 24시간 뒤에 번호가 만들어져요.').replace('{0}', at)
      : tr('{0}에 관리자가 비밀번호를 새로 정할 수 있는 번호를 만들었어요.').replace('{0}', at);
  const box = h('div', {});
  const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '계정 알림'), h('p', {}, text), box,
    actBtn('확인', 'btn--ghost btn--block', async () => { if (n.kind === 'changed') localStorage.setItem(seen, '1'); m.close(); })), { label: '계정 알림', onClose: () => { open = false; } });
  open = true;
  if (n.kind !== 'changed') set(box, actBtn('내가 한 게 아니에요', 'btn--block', async () => {
    await post({ do: 'cancel' }, c.session.token); localStorage.setItem(seen, '1'); m.close(); toast('요청을 막았어요. 비밀번호도 바꿔 두면 더 안전해요.');
  }));
}

/** 총관리자: 회원 한 사람의 임시 번호. ask는 관리자 화면의 my-admin.php 호출 */
export function adminTempPass(ask: <T>(q: Record<string, unknown>) => Promise<T>, user: string, label: string) {
  const name = h('input', { class: 'inp', autocomplete: 'off' });
  const phone = h('input', { class: 'inp', inputmode: 'tel', autocomplete: 'off' });
  const res = h('p', { 'aria-live': 'polite' });
  const how = h('select', { class: 'inp' }, h('option', { value: 'call' }, '등록된 번호로 내가 직접 전화함'), h('option', { value: 'other' }, '다른 방법'));
  const code = h('input', { class: 'inp', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6 });
  const out = h('div', { 'aria-live': 'polite' });
  openModal(h('div', { class: 'sheet' }, h('h2', {}, tr('{0}님 임시 번호').replace('{0}', label)),
    h('p', { class: 'muted' }, '1. 회원이 이메일로 보낸 이름과 전화번호를 넣어 이 계정 것인지 확인해요. 2. 맞으면 그 번호로 직접 전화를 걸어요(걸려 온 전화로는 하지 않아요). 3. 통화하면서 번호를 만들어 불러 주고, 끊기 전에 비밀번호를 바꾸게 해요. 카톡·문자·이메일로 번호를 보내지 않아요.'),
    h('label', { class: 'field' }, '이름', name), h('label', { class: 'field' }, '전화번호', phone),
    actBtn('이 계정 것인지 확인', 'btn--ghost btn--block', async () => { const r = await ask<{ match: boolean; left?: number }>({ do: 'tp-person', user, name: name.value, phone: phone.value }); res.textContent = tr(r.match ? '맞아요. 이 번호로 직접 전화해 주세요.' : '이 계정에 적힌 이름·번호가 아니에요. 만들지 마세요.') + (typeof r.left === 'number' ? ` ${tr('오늘 더 만들 수 있는 수: {0}').replace('{0}', String(r.left))}` : ''); }), res,
    h('label', { class: 'field' }, '어떻게 확인했나요', how), h('label', { class: 'field' }, '인증 앱 여섯 자리(만들 때마다 새로)', code),
    actBtn('임시 번호 만들기', 'btn--block', async () => {
      const r = await ask<{ code?: string; waitUntil?: number }>({ do: 'tp-issue', user, how: how.value, code: code.value.trim() }); code.value = '';
      if (r.code) set(out, h('p', {}, '이 번호를 지금 전화로 불러 주세요. 다시 볼 수 없어요. 10분 안에 한 번만 쓸 수 있어요.'), h('p', { class: 'tp-code' }, r.code.replace(/(\d{4})(\d{4})/, '$1 $2')));
      else set(out, h('p', {}, tr('회원 기기가 최근에 쓰였어요. 회원에게 알리고 24시간 기다린 뒤 {0}부터 다시 만들 수 있어요.').replace('{0}', new Date((r.waitUntil ?? 0) * 1000).toLocaleString())));
    }), out), { label: '임시 번호' });
}
