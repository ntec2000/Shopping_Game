// Lucian UX/UI Prompt #402 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#402
import { h } from '../ui/dom.ts';
import { safeTransport } from './matrix.ts';
const KEY = 'kkb-sso-state';
type Provider = { id: string; name: string };
type Flow = { type?: string; identity_providers?: Provider[] };

export function startSocial(id: string): void {
  if (!safeTransport(location.protocol, location.hostname)) throw new Error('안전한 연결이 필요해요');
  const state = crypto.randomUUID(); sessionStorage.setItem(KEY, state);
  const redirect = new URL(location.pathname, location.origin); redirect.searchParams.set('kkb_sso', state);
  location.assign(`/_matrix/client/v3/login/sso/redirect/${encodeURIComponent(id)}?redirectUrl=${encodeURIComponent(redirect.href)}`);
}

export function takeSocialToken(url: URL, storage: Storage, clearUrl: (path: string) => void): string | null {
  if (!url.searchParams.has('loginToken') && !url.searchParams.has('kkb_sso')) return null;
  const token = url.searchParams.get('loginToken'), state = url.searchParams.get('kkb_sso');
  url.searchParams.delete('loginToken'); url.searchParams.delete('kkb_sso'); clearUrl(url.pathname + url.search + url.hash);
  const expected = storage.getItem(KEY); storage.removeItem(KEY);
  if (!token || !state || !expected || state !== expected) throw new Error('간편 로그인 요청을 확인하지 못했어요.');
  return token;
}

export function socialLoginPreview(): HTMLElement {
  const status = h('p', { class: 'muted', role: 'status' }, '간편 로그인 설정을 확인하고 있어요.');
  const stack = h('div', { class: 'talk-social__stack' });
  const render = (providers: Provider[]) => {
    const names = ['카카오', '네이버', 'Apple', 'Google'];
    const aliases: Record<string, string[]> = { '카카오': ['카카오', 'kakao'], '네이버': ['네이버', 'naver'], Apple: ['apple'], Google: ['google'] };
    stack.replaceChildren(...names.map((name) => {
      const provider = providers.find((p) => aliases[name]!.some((a) => p.id.toLowerCase() === a || p.name.toLowerCase() === a));
      const b = h('button', { class: 'talk-social__button', type: 'button', disabled: !provider }, `${name} 로그인${provider ? '' : ' · 준비 중'}`);
      if (provider) b.addEventListener('click', () => { try { startSocial(provider.id); } catch { status.textContent = '안전한 연결에서 다시 시도해 주세요.'; } });
      return b;
    }));
    status.textContent = providers.length ? '사용할 수 있는 계정으로 로그인하세요.' : '간편 로그인 연결을 준비하고 있어요. 시험 계정으로 로그인해 주세요.';
  };
  render([]);
  void fetch('/_matrix/client/v3/login', { signal: AbortSignal.timeout(10000) }).then(async (r) => {
    if (!r.ok) throw new Error('login flows');
    const body = await r.json() as { flows?: Flow[] };
    render((body.flows?.find((f) => f.type === 'm.login.sso')?.identity_providers ?? []).filter((p) => typeof p.id === 'string' && typeof p.name === 'string'));
  }).catch(() => { status.textContent = '간편 로그인 설정을 확인할 수 없어요. 시험 계정으로 로그인해 주세요.'; });
  return h('section', { class: 'talk-social', 'aria-labelledby': 'talk-social-title' }, h('h3', { id: 'talk-social-title' }, '간편 로그인'), status, stack);
}
