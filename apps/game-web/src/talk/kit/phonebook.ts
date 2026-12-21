/** 연락처로 친구 찾기의 계산. 번호는 기기에서 바꾼 값만 보낸다(서버: talk-api/Phonebook.php) */
import { hashAddress, normalizePhone, type RawContact } from './contacts2.ts';

const PEPPER = 'kkakkabatalk-1';
export const MAX = 3000;
export interface Entry { hash: string; name: string; phone: string }
/** 같은 번호는 한 번만. 휴대폰이 아닌 우리나라 번호는 뺀다 */
export async function entries(list: readonly RawContact[]): Promise<Entry[]> {
  const seen = new Map<string, string>();
  for (const c of list) for (const raw of c.phones ?? []) { const p = normalizePhone(raw); if (p && (!p.startsWith('82') || p.startsWith('821')) && !seen.has(p)) seen.set(p, (c.name ?? '').trim().slice(0, 40)); }
  return Promise.all([...seen].slice(0, MAX).map(async ([phone, name]) => ({ hash: await hashAddress(phone, 'msisdn', PEPPER), name, phone })));
}

const qp = (s: string) => { try { return decodeURIComponent(s.replace(/%/g, '%25').replace(/=([0-9A-F]{2})/gi, '%$1')); } catch { return ''; } };
/** 연락처 파일(vCard 2.1~4.0). 아이폰과 안드로이드가 내보낸 이름과 번호만 읽는다 */
export function readCards(text: string): RawContact[] {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').replace(/=\n(?==[0-9A-F]{2})/gi, '').split('\n'), out: RawContact[] = [];
  let c: { name: string; phones: string[] } | null = null;
  for (const l of lines) {
    if (/^BEGIN:VCARD/i.test(l)) { c = { name: '', phones: [] }; continue; }
    if (/^END:VCARD/i.test(l)) { if (c?.phones.length) out.push(c); c = null; continue; }
    const m = /^(?:[\w-]+\.)?(FN|N|TEL)((?:;[^:]*)?):(.*)$/i.exec(l); if (!c || !m) continue;
    const key = m[1]!.toUpperCase(), v = (/QUOTED-PRINTABLE/i.test(m[2]!) ? qp(m[3]!) : m[3]!).trim();
    if (key === 'TEL') c.phones.push(v.replace(/^tel:/i, '')); else if (key === 'FN' && v) c.name = v.replace(/\\(.)/g, '$1'); else if (key === 'N') c.name ||= v.split(';').slice(0, 2).join('').replace(/\\(.)/g, '$1');
  }
  return out;
}
/** 문자 보내기 주소. 문자는 휴대폰의 문자 앱에서 본인이 보낸다 */
export const smsLink = (phone: string, text: string) => `sms:+${phone}?&body=${encodeURIComponent(text)}`;
