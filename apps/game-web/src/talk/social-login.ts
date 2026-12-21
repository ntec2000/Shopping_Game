// Lucian UX/UI Prompt #402 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#402
import { inApp } from '../ui/app-shell.ts';
import { h, tr } from '../ui/dom.ts';
import { safeTransport } from './matrix.ts';
const KEY = 'kkb-sso-state';
type Provider = { id: string; name: string };
type Flow = { type?: string; identity_providers?: Provider[] };

/** Synapse는 oidc- 접두사를 붙인 provider ID를 반환할 수 있다. */
export function findSocialProvider(providers: Provider[], name: '카카오' | '네이버' | 'Google' | '이메일'): Provider | undefined {
  const aliases = { '카카오': ['카카오', 'kakao'], '네이버': ['네이버', 'naver'], Google: ['google'], 이메일: ['email', '이메일'] };
  return providers.find((provider) => aliases[name].some((alias) => provider.id.toLowerCase().replace(/^oidc-/, '') === alias || provider.name.toLowerCase() === alias));
}

export function startSocial(id: string): void {
  if (!safeTransport(location.protocol, location.hostname)) throw new Error('안전한 연결이 필요해요');
  const state = crypto.randomUUID();
  try { sessionStorage.setItem(KEY, state); } catch { throw new Error('간편 로그인을 위해 브라우저 저장소를 허용해 주세요.'); }
  const redirect = new URL(location.pathname, location.origin); redirect.searchParams.set('kkb_sso', state);
  location.assign(`/_matrix/client/v3/login/sso/redirect/${encodeURIComponent(id)}?redirectUrl=${encodeURIComponent(redirect.href)}`);
}

export function takeSocialToken(url: URL, storage: () => Storage, clearUrl: (path: string) => void): string | null {
  if (!url.searchParams.has('loginToken') && !url.searchParams.has('kkb_sso')) return null;
  const token = url.searchParams.get('loginToken'), state = url.searchParams.get('kkb_sso');
  url.searchParams.delete('loginToken'); url.searchParams.delete('kkb_sso'); clearUrl(url.pathname + url.search + url.hash);
  let expected: string | null;
  try { const store = storage(); expected = store.getItem(KEY); store.removeItem(KEY); }
  catch { throw new Error('브라우저 저장소를 사용할 수 없어 간편 로그인 요청을 확인하지 못했어요.'); }
  if (!token || !state || !expected || state !== expected) throw new Error('간편 로그인 요청을 확인하지 못했어요.');
  return token;
}

const LOOK = { '카카오': ['kakao', '●'], '네이버': ['naver', 'N'], Google: ['google', 'G'], 이메일: ['email', '@'] } as const;
export function socialLoginPreview(): HTMLElement {
  const status = h('p', { class: 'muted', role: 'status' }, '간편 로그인 설정을 확인하고 있어요.');
  const stack = h('div', { class: 'talk-social__stack' });
  const render = (providers: Provider[]) => {
    const names = ['카카오', '네이버', 'Google', '이메일'] as const;
    const supported = names.map((name) => findSocialProvider(providers, name));
    stack.replaceChildren(...names.map((name) => {
      const provider = findSocialProvider(providers, name);
      const b = h('button', { class: `talk-social__button talk-social__button--${LOOK[name][0]}`, type: 'button', disabled: !provider }, h('span', { class: 'talk-social__icon', 'aria-hidden': 'true' }, LOOK[name][1]), h('span', {}, `${name} 로그인`, provider ? null : ' · 준비 중'));
      if (provider) b.addEventListener('click', () => { if (name === 'Google' && inApp()) { status.textContent = tr('구글은 앱 안에서 로그인을 막고 있어요. 아이디나 다른 계정으로 로그인해 주세요.'); return; } try { startSocial(provider.id); } catch (error) { status.textContent = tr(error instanceof Error ? error.message : '간편 로그인을 시작할 수 없어요.'); } });
      return b;
    }));
    status.textContent = tr(supported.some(Boolean) ? '사용할 수 있는 계정으로 로그인하세요.' : '간편 로그인 연결을 준비하고 있어요. 아이디로 로그인해 주세요.');
  };
  render([]);
  void fetch('/_matrix/client/v3/login', { signal: AbortSignal.timeout(10000) }).then(async (r) => {
    if (!r.ok) throw new Error('login flows');
    const body = await r.json() as { flows?: Flow[] };
    render((body.flows?.find((f) => f.type === 'm.login.sso')?.identity_providers ?? []).filter((p) => typeof p.id === 'string' && typeof p.name === 'string'));
  }).catch(() => { status.textContent = tr('간편 로그인 설정을 확인할 수 없어요. 아이디로 로그인해 주세요.'); });
  return h('section', { class: 'talk-social', 'aria-labelledby': 'talk-social-title' }, h('h3', { id: 'talk-social-title' }, '간편 로그인'), status, stack);
}
