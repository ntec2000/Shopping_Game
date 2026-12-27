const KEY = 'kkb-pin-fold';
/** 저장소에 문법은 맞지만 다른 모양의 JSON이 남아도 공지 접기가 멈추지 않는다. */
export function foldedPins(): string[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : []; }
  catch { return []; }
}
