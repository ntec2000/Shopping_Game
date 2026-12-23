// Lucian UX/UI Prompt #402 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#402
import { heldRef } from '../ui/access-gate.ts';
import { h, tr, updating } from '../ui/dom.ts';
import { safeTransport } from './matrix.ts';
const KEY = 'kkb-sso-state';
const hasLocal = () => { try { return typeof localStorage !== 'undefined' && !!localStorage; } catch { return false; } };
type Provider = { id: string; name: string };
type Flow = { type?: string; identity_providers?: Provider[] };

/** Synapse는 oidc- 접두사를 붙인 provider ID를 반환할 수 있다. */
export function findSocialProvider(providers: Provider[], name: '카카오' | '네이버' | 'Google' | '이메일'): Provider | undefined {
  const aliases = { '카카오': ['카카오', 'kakao'], '네이버': ['네이버', 'naver'], Google: ['google'], 이메일: ['email', '이메일'] };
  return providers.find((provider) => aliases[name].some((alias) => provider.id.toLowerCase().replace(/^oidc-/, '') === alias || provider.name.toLowerCase() === alias));
}

const newState = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); // 오래된 앱 안 브라우저에는 randomUUID가 없다
export function startSocial(id: string): void {
  if (!safeTransport(location.protocol, location.hostname)) throw new Error('안전한 연결이 필요해요');
  const state = newState();
  // 앱 안 브라우저는 카카오·네이버 로그인을 다녀오면 sessionStorage를 잃곤 해서 10분 동안 localStorage에도 둔다
  let kept = false;
  try { sessionStorage.setItem(KEY, state); kept = true; } catch { /* 아래 저장소로 */ }
  try { localStorage.setItem(KEY, JSON.stringify([state, Date.now()])); kept = true; } catch { /* 위 저장소로 */ }
  if (!kept) throw new Error('간편 로그인을 위해 브라우저 저장소를 허용해 주세요.');
  const redirect = new URL(location.pathname, location.origin); redirect.searchParams.set('kkb_sso', state);
  location.assign(`/_matrix/client/v3/login/sso/redirect/${encodeURIComponent(id)}?redirectUrl=${encodeURIComponent(redirect.href)}`);
}

/** 앱 안 브라우저에서 구글을 누르면 기기의 기본 브라우저로 이 화면을 연다(구글이 앱 안 로그인을 막는다). 초대 코드는 주소에 실어 보낸다 */
export function openOutside(invite: string, ua = navigator.userAgent): boolean {
  const u = new URL(location.pathname, location.origin); if (invite) u.searchParams.set('kkb_inv', invite); const ref = heldRef(); if (ref) u.searchParams.set('kkb_ref', ref);
  if (/Android/i.test(ua)) { location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.href)};end`; return true; }
  if (/iPhone|iPad|iPod/i.test(ua)) { location.href = u.href.replace(/^https:/, 'x-safari-https:'); return true; }
  return false;
}

export function takeSocialToken(url: URL, storage: () => Storage, clearUrl: (path: string) => void): string | null {
  if (!url.searchParams.has('loginToken') && !url.searchParams.has('kkb_sso')) return null;
  const token = url.searchParams.get('loginToken'), state = url.searchParams.get('kkb_sso');
  url.searchParams.delete('loginToken'); url.searchParams.delete('kkb_sso'); clearUrl(url.pathname + url.search + url.hash);
  let expected: string | null = null, kept: string | null = null;
  try { const store = storage(); expected = store.getItem(KEY); store.removeItem(KEY); } catch { /* 아래 저장소로 */ }
  try { const raw = localStorage.getItem(KEY); localStorage.removeItem(KEY); const [v, at] = JSON.parse(raw ?? '[]') as [string?, number?]; if (typeof v === 'string' && Date.now() - Number(at) < 600_000) kept = v; } catch { /* 저장소를 쓸 수 없는 환경 */ }
  if (state && kept === state) expected = state;
  if (expected === null && kept === null && !hasLocal()) throw new Error('브라우저 저장소를 사용할 수 없어 간편 로그인 요청을 확인하지 못했어요.');
  if (!token || !state || !expected || state !== expected) throw new Error('간편 로그인 요청을 확인하지 못했어요.');
  return token;
}

const LOOK = { '카카오': ['kakao', '●'], '네이버': ['naver', 'N'], Google: ['google', 'G'], 이메일: ['email', '@'] } as const;
/** inside: 다른 앱 안 브라우저인가, invite: 들고 있는 초대 코드 */
/** 이 기기에서 마지막에 쓴 로그인 방법(기기 안에만 둔다). 다음에 같은 단추를 찾기 쉽게 표시한다 */
const LAST = 'kkb-last-login';
export const lastLogin = () => { try { return localStorage.getItem(LAST) ?? ''; } catch { return ''; } };
export const markLogin = (how: string) => { try { localStorage.setItem(LAST, how); } catch { /* 표시만 못 한다 */ } };
export function socialLoginPreview(inside = false, invite = ''): HTMLElement {
  const status = h('p', { class: 'muted', role: 'status' }, '간편 로그인 설정을 확인하고 있어요.');
  const stack = h('div', { class: 'talk-social__stack' });
  const render = (providers: Provider[]) => {
    const names = ['카카오', '네이버', 'Google'] as const; // 이메일 로그인은 준비되면 다시 넣는다(지금은 '준비 중' 단추가 자리만 차지)
    stack.replaceChildren(...names.map((name) => {
      const provider = findSocialProvider(providers, name);
      const b = h('button', { class: `talk-social__button talk-social__button--${LOOK[name][0]}`, type: 'button', 'aria-label': `${name} 로그인` }, h('span', { class: 'talk-social__icon', 'aria-hidden': 'true' }, LOOK[name][1]), h('span', { class: 'talk-social__name' }, name), lastLogin() === name ? h('small', { class: 'talk-social__last' }, '지난번에 쓴 방법') : null);
      if (provider) b.addEventListener('click', () => {
        const label = b.lastElementChild!, was = label.textContent;
        const busy = (on: boolean) => { for (const x of stack.querySelectorAll('button')) x.disabled = on; label.textContent = on ? tr('이동하고 있어요…') : was; b.setAttribute('aria-busy', String(on)); };
        try {
          if (name === 'Google' && inside) { if (openOutside(invite)) { status.textContent = tr('기본 브라우저에서 이어서 구글로 로그인해 주세요.'); return; } status.textContent = tr('구글은 앱 안에서 로그인을 막고 있어요. 다른 계정으로 로그인해 주세요.'); return; }
          busy(true); status.textContent = tr('로그인 화면으로 이동하고 있어요.'); markLogin(name); startSocial(provider.id);
          // 이동하지 못하면 단추를 다시 살리고 까닭을 알린다
          setTimeout(() => { if (document.visibilityState === 'visible') { busy(false); status.textContent = tr('로그인 화면으로 이동하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.'); } }, 12000);
        } catch (error) { busy(false); status.textContent = tr(error instanceof Error ? error.message : '간편 로그인을 시작할 수 없어요.'); }
      });
      if (provider) b.dataset.ok = '1'; else b.addEventListener('click', updating); // 서버에 아직 없는 로그인: 막지 않고 안내
      return b;
    }));
    status.textContent = '';
  };
  render([]);
  void fetch('/_matrix/client/v3/login', { signal: AbortSignal.timeout(10000) }).then(async (r) => {
    if (!r.ok) throw new Error('login flows');
    const body = await r.json() as { flows?: Flow[] };
    render((body.flows?.find((f) => f.type === 'm.login.sso')?.identity_providers ?? []).filter((p) => typeof p.id === 'string' && typeof p.name === 'string'));
  }).catch(() => { status.textContent = tr('간편 로그인 설정을 확인할 수 없어요. 아이디로 로그인해 주세요.'); });
  return h('section', { class: 'talk-social', 'aria-labelledby': 'talk-social-title' }, h('h3', { id: 'talk-social-title' }, '간편 로그인'), stack, h('p', { class: 'talk-social__note' }, '간편 로그인 계정과 아이디 계정은 서로 달라요.'), status);
}
