/**
 * 내 정보(연락처·주소). 내 계정 설정에 저장해 나만 읽는다(톡 서버 관리자는 문의 처리 때 볼 수 있다).
 * 약관 글은 legal.ts에 있다.
 */
import { KitError } from './kit/errors.ts';

export const INFO = 'com.kkakkabatalk.my_info';
export interface MyInfo { name: string; phone: string; zip: string; addr: string; addr2: string }
const line = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '';
export function readInfo(raw: unknown): MyInfo {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { name: line(v.name, 40), phone: line(v.phone, 20), zip: line(v.zip, 10), addr: line(v.addr, 120), addr2: line(v.addr2, 80) };
}
export function checkInfo(raw: unknown): MyInfo {
  const v = readInfo(raw), n = v.phone.replace(/\D/g, '').length;
  if (v.phone && (!/^\+?[\d\s()-]+$/.test(v.phone) || n < 8 || n > 15)) throw new KitError('invalid', '전화번호를 확인해 주세요.');
  if (v.zip && !/^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/.test(v.zip)) throw new KitError('invalid', '우편번호를 확인해 주세요.'); // 해외 회원도 넣을 수 있게 영문·숫자 10자까지
  return v;
}
export const fullAddress = (v: MyInfo) => [v.addr, v.addr2].filter(Boolean).join(' ');
/** 생년월일(YYYY-MM-DD)로 본 만 14세 미만 */
export function under14(birth: string, now = new Date()): boolean {
  const [y = 0, m = 0, d = 0] = birth.split('-').map(Number);
  return new Date(y + 14, m - 1, d) > now;
}
