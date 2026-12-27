/** Accept only our own owner-page QR or a coupon code, never navigate scanned URLs. */
export function couponCodeFromQr(value: string, origin: string, pathname: string): string | null {
  const text = value.trim();
  if (/^[A-HJ-NP-Z2-9]{10}$/.test(text)) return text;
  try {
    const url = new URL(text);
    if (url.origin !== origin || url.pathname !== pathname) return null;
    const [route, query = ''] = url.hash.slice(1).split('?');
    if (route !== '/owner') return null;
    const code = new URLSearchParams(query).get('redeem') ?? '';
    return /^[A-HJ-NP-Z2-9]{10}$/.test(code) ? code : null;
  } catch { return null; }
}
