/** 대화방으로 보내는 휴대폰 연락처. 고른 사람의 이름과 번호만 메시지에 담는다 */
export const PHONES = 'com.kkakkabatalk.phones', PHONES_MAX = 30;
export interface Phone { name: string; phone: string }
const clean = (v: unknown): Phone | null => {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, phone = typeof x.phone === 'string' ? x.phone.replace(/[^\d+]/g, '') : '';
  return /^\+?\d{3,15}$/.test(phone) ? { name: (typeof x.name === 'string' ? x.name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40) : '') || phone, phone } : null;
};
export function readPhones(content: unknown): Phone[] {
  const v = (content as Record<string, unknown> | null | undefined)?.[PHONES] as { items?: unknown } | undefined; return Array.isArray(v?.items) ? v.items.slice(0, PHONES_MAX).flatMap((x) => clean(x) ?? []) : [];
}
/** 연락처마다 번호 하나씩 줄로 펼친다. 같은 번호는 한 번만 */
export function phoneRows(list: readonly { name?: string; phones?: string[] }[]): Phone[] {
  const seen = new Set<string>(); return list.flatMap((c) => (c.phones ?? []).flatMap((p) => clean({ name: c.name, phone: p }) ?? [])).filter((x) => !seen.has(x.phone) && seen.add(x.phone)).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}
export const phonesContent = (items: readonly Phone[]) => ({ msgtype: 'm.text', body: items.map((x) => `📇 ${x.name} ${x.phone}`).join('\n'), [PHONES]: { items: items.map(({ name, phone }) => ({ name, phone })) } });
export const smsMany = (items: readonly Phone[], text: string, apple: boolean) => apple ? `sms:/open?addresses=${items.map((x) => x.phone).join(',')}&body=${encodeURIComponent(text)}` : `sms:${items.map((x) => x.phone).join(',')}?body=${encodeURIComponent(text)}`;
