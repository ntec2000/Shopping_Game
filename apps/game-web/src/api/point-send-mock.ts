/** 개발용: 까까바 앱으로 포인트 보내기. 코드를 받으면 연결된 것으로 보고, 보낸 것은 바로 까까바가 받은 것처럼 끝난다 */
import { sendWrong, type PointApp, type PointSend } from '../market/point-send.ts';
const KEY = 'kkb-point-send-mock-2', DAY_MAX = 50_000, RATE = 1000, err = (status: number, code: string, message: string) => ({ status, code, message });
interface S { linked: boolean; confirmed: boolean; items: PointSend[] }
export function pointSendMock(method: string, path: string, body: Record<string, unknown>, o: { now: number; coded: boolean; points: () => number; credit: (a: number, why: string, key: string) => unknown }): PointApp {
  let s: S; try { s = JSON.parse(localStorage.getItem(KEY) ?? '') as S; } catch { s = { linked: false, confirmed: false, items: [] }; }
  if (!s.linked && o.coded) s.linked = true;
  const day = (ms: number) => Math.floor((ms + 9 * 3_600_000) / 86_400_000), left = () => DAY_MAX - s.items.filter((x) => x.status !== 'returned' && day(x.at) === day(o.now)).reduce((a, x) => a + x.points, 0);
  const view = (): PointApp => ({ linked: s.linked, confirmed: s.confirmed, nameHint: s.linked ? '김*수' : null, points: o.points(), exchangeable: o.points(), rate: RATE, faceValueWon: 1000, dayLeft: Math.max(0, left()), items: s.items });
  if (method === 'POST' && path === '/v1/points/app/confirm') { if (!s.linked || s.confirmed) throw err(409, 'NOT_PENDING', '확인할 연결이 없어요'); if (body.yes === true) s.confirmed = true; else s.linked = false; }
  else if (method === 'POST' && path === '/v1/link/unlink') { if (s.items.some((x) => x.status === 'pending')) throw err(409, 'PENDING', '보내는 중인 포인트가 있어요'); s.linked = s.confirmed = false; }
  else if (method === 'POST' && path.endsWith('/cancel')) { const x = s.items.find((i) => path.includes(i.id) && i.status === 'pending'); if (!x) throw err(409, 'DONE', '이미 끝난 보내기예요'); x.status = 'returned'; x.code = null; o.credit(x.points, '까까바로 보내지 못해 돌려받음', `appret:${x.id}`); }
  else if (method === 'POST') {
    if (!s.confirmed) throw err(409, 'LINK_FIRST', '먼저 까까바 앱과 연결하고 확인해 주세요');
    const n = Number(body.vouchers), bad = sendWrong(n, view()); if (bad) throw err(422, 'BAD_AMOUNT', bad);
    const id = crypto.randomUUID().replace(/-/g, ''); o.credit(-n * RATE, `까까바 할인권 ${n}장으로 보냄`, `app:${id}`);
    s.items = [{ id, points: n * RATE, vouchers: n, faceValueWon: 1000, at: o.now, expiresAt: o.now + 7 * 86_400_000, code: id.slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, '$1-'), status: 'pending' as const, cancelling: false }, ...s.items].slice(0, 50);
  }
  localStorage.setItem(KEY, JSON.stringify(s)); return view();
}
