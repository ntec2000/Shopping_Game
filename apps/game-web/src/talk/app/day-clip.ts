/** 하루 조각(화면 없음): 방 사람들이 하루 동안 찍은 2~4초 영상을 시간대로 묶는다 */
export const CLIP = 'com.kkakkabatalk.dayclip';
export const CLIP_SEC = 3;
const KST = 9 * 3600_000;
export const clipDay = (ts: number) => new Date(ts + KST).toISOString().slice(0, 10);
export const clipHour = (ts: number) => new Date(ts + KST).getUTCHours();
/** 시간대 이름: 새벽(0~5) 아침(6~10) 낮(11~16) 저녁(17~20) 밤(21~23) */
export const PART = [[0, '새벽'], [6, '아침'], [11, '낮'], [17, '저녁'], [21, '밤']] as const;
export const partOf = (hour: number) => [...PART].reverse().find(([h]) => hour >= h)![1];
export interface ClipMsg { id: string; sender: string; ts: number; mxc: string }
/** 그날(KST) 조각만 시간 순으로, 시간대별로 나눈다 */
export function dayParts(msgs: { id: string; sender: string; ts: number; content?: Record<string, unknown>; file?: { mxc: string } }[], day: string) {
  const clips = msgs.filter((m) => m.file && m.content?.[CLIP] && clipDay(m.ts) === day).map((m) => ({ id: m.id, sender: m.sender, ts: m.ts, mxc: m.file!.mxc })).sort((a, b) => a.ts - b.ts);
  const out = new Map<string, ClipMsg[]>(); for (const c of clips) { const k = partOf(clipHour(c.ts)); out.set(k, [...(out.get(k) ?? []), c]); }
  return { clips, parts: [...out] };
}
/** 알림 시각은 밤(22시~7시)을 피한다 */
export const quietHour = (hhmm: string) => { const h = Number(hhmm.slice(0, 2)); return !(h >= 7 && h < 22); };
