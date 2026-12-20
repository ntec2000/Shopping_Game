/** 택배 송장 보관함의 규칙. 배송 위치는 택배사 화면에서 본다 (자동 조회는 택배사 계약이 있어야 한다) */
import { kitError } from '../kit/errors.ts';

export const PARCELS = 'com.kkakkabatalk.parcels';
export const COURIERS = {
  cj: ['CJ대한통운', 'https://trace.cjlogistics.com/next/tracking.html?wblNo='], hanjin: ['한진택배', 'https://www.hanjin.com/kor/CMS/DeliveryMgr/WaybillResult.do?mCode=MN038&schLang=KR&wblnumText2='],
  lotte: ['롯데택배', 'https://www.lotteglogis.com/home/reservation/tracking/linkView?InvNo='], epost: ['우체국택배', 'https://service.epost.go.kr/trace.RetrieveDomRigiTraceList.comm?sid1='], logen: ['로젠택배', 'https://www.ilogen.com/web/personal/trace/'],
} as const;
export type Courier = keyof typeof COURIERS;
export const isCourier = (v: unknown): v is Courier => typeof v === 'string' && Object.hasOwn(COURIERS, v);
export const cleanNo = (t: string) => t.replace(/[\s-]/g, '');
export const isNo = (t: unknown): t is string => typeof t === 'string' && /^\d{8,14}$/.test(t);
export const trackUrl = (c: Courier, no: string) => COURIERS[c][1] + no;
export const REASONS = { broken: '상품이 파손됐어요', wrong: '다른 상품이 왔어요', size: '크기나 색상이 달라요', mind: '마음이 바뀌었어요' } as const;
export type Reason = keyof typeof REASONS;
export interface Parcel { id: string; courier: Courier; no: string; name: string; at: number; got: boolean; back: Reason | '' }
const MAX = 100;

export function readParcels(v: unknown): Parcel[] {
  const list = (v as { items?: unknown } | undefined)?.items;
  return (Array.isArray(list) ? list : []).slice(0, MAX).filter((x) => x && typeof x.id === 'string' && isCourier(x.courier) && isNo(x.no) && Number.isFinite(x.at))
    .map((x) => ({ id: x.id, courier: x.courier, no: x.no, name: typeof x.name === 'string' ? x.name.slice(0, 40) : '', at: x.at, got: x.got === true, back: typeof x.back === 'string' && Object.hasOwn(REASONS, x.back) ? x.back as Reason : '' }));
}
export function addParcel(list: readonly Parcel[], x: { id: string; courier: string; no: string; name: string }, now: number): Parcel[] {
  const no = cleanNo(x.no);
  if (!isCourier(x.courier)) throw kitError('invalid', '택배사를 골라 주세요.');
  if (!isNo(no)) throw kitError('invalid', '송장번호는 숫자 8자리부터 14자리까지예요.');
  if (list.some((p) => p.no === no && p.courier === x.courier)) throw kitError('invalid', '이미 넣은 송장번호예요.');
  // 가득 차면 받은 것 가운데 가장 오래된 것부터 지운다
  const keep = [...list]; while (keep.length >= MAX) { const i = keep.map((p) => p.got).lastIndexOf(true); if (i < 0) throw kitError('limit', '송장은 100개까지 넣을 수 있어요. 받은 택배를 지워 주세요.'); keep.splice(i, 1); }
  return [{ id: x.id, courier: x.courier, no, name: x.name.trim().slice(0, 40), at: now, got: false, back: '' }, ...keep];
}
