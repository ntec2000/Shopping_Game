/**
 * 까까바 네이티브 앱(WebView) 브리지.
 * 앱은 window.KakkabaBridge를 주입하거나 postMessage로 응답한다. 계약은 docs/integration.md.
 * 토큰은 메모리에만 두고 저장하지 않는다.
 */
interface NativeBridge {
  getAccessToken?: () => Promise<string> | string;
  close?: () => void;
  openUrl?: (url: string) => void;
  haptic?: (kind: 'light' | 'success' | 'error') => void;
}
declare global { interface Window { KakkabaBridge?: NativeBridge } }

let cached: { token: string; at: number } | null = null;

export async function getAccessToken(): Promise<string | null> {
  if (cached && Date.now() - cached.at < 60_000) return cached.token;
  const b = window.KakkabaBridge;
  if (!b?.getAccessToken) return null; // 브라우저 단독 실행 (mock 모드)
  const token = await b.getAccessToken();
  cached = { token, at: Date.now() };
  return token;
}

export const inApp = () => Boolean(window.KakkabaBridge);
export const haptic = (kind: 'light' | 'success' | 'error') => window.KakkabaBridge?.haptic?.(kind);
export function closeOrBack() {
  if (history.length > 1 && location.hash && location.hash !== '#/') history.back();
  else window.KakkabaBridge?.close?.();
}
