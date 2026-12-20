/** 개발용: 까까바 앱으로 포인트 보내기. 앱이 받은 것처럼 바로 끝난다 */
import { sendWrong, type PointSend } from '../market/point-send.ts';
const KEY = 'kkb-point-send-mock', DAY_MAX = 50_000, err = (status: number, code: string, message: string) => ({ status, code, message });
export function pointSendMock(method: string, body: Record<string, unknown>, o: { now: number; linked: boolean; points: () => number; credit: (a: number, why: string, key: string) => unknown }) {
  let items: PointSend[]; try { items = JSON.parse(localStorage.getItem(KEY) ?? '[]') as PointSend[]; } catch { items = []; }
  const day = (ms: number) => Math.floor((ms + 9 * 3_600_000) / 86_400_000), left = () => DAY_MAX - items.filter((x) => day(Date.parse(x.at)) === day(o.now)).reduce((a, x) => a + x.points, 0);
  if (method === 'POST') {
    if (!o.linked) throw err(409, 'LINK_FIRST', '까까바 앱과 먼저 연결해 주세요.');
    const n = Number(body.points), bad = sendWrong(n, { points: o.points(), dayLeft: left() }); if (bad) throw err(422, 'BAD_AMOUNT', bad);
    const id = crypto.randomUUID(); o.credit(-n, '까까바 앱으로 보냄', `app:${id}`); items = [{ id, points: n, at: new Date(o.now).toISOString(), status: 'done' as const }, ...items].slice(0, 50); localStorage.setItem(KEY, JSON.stringify(items));
  }
  return { linked: o.linked, points: o.points(), dayLeft: left(), items };
}
