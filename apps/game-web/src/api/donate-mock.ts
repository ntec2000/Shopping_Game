/** 개발용 기부. 실제 기관이 아닌 예시 */
import { donateWrong, type Project } from '../market/donate.ts';
const KEY = 'kkb-donate-mock', DAY = 86_400_000, err = (status: number, code: string, message: string) => ({ status, code, message });
const seed = (now: number): Project[] => [
  { id: 'lunch', title: '방학에도 따뜻한 점심', by: '예시 기관', why: '학교 급식이 없는 방학 동안 아이들에게 점심 도시락을 보내요.', goal: 500_000, raised: 312_400, until: now + 20 * DAY, cheers: 128, cheered: false, mine: 0 },
  { id: 'paw', title: '겨울을 나는 동물 친구들', by: '예시 보호소', why: '보호소 동물들이 쓸 이불과 사료를 준비해요.', goal: 300_000, raised: 45_100, until: now + 35 * DAY, cheers: 61, cheered: false, mine: 0 },
];
export function donateMock(method: string, p: string, body: Record<string, unknown>, o: { now: number; points: () => number; credit: (a: number, why: string, key: string) => unknown }): unknown {
  let st: Project[]; try { st = JSON.parse(localStorage.getItem(KEY) ?? '') as Project[]; } catch { st = seed(o.now); }
  if (method === 'GET') return { projects: st, total: st.reduce((a, x) => a + x.mine, 0) };
  const [, , , id, way] = p.split('/'), x = st.find((y) => y.id === id); if (!x) throw err(404, 'NOT_FOUND', '없는 기부예요'); if (x.until <= o.now) throw err(409, 'CLOSED', '마감한 기부예요');
  if (way === 'cheer') { if (!x.cheered) { x.cheered = true; x.cheers++; } }
  else { const n = Number(body.points), bad = donateWrong(n, o.points()); if (bad) throw err(422, 'BAD_AMOUNT', bad); o.credit(-n, '기부에 보탬', `donate:${id}:${crypto.randomUUID()}`); x.raised += n; x.mine += n; }
  localStorage.setItem(KEY, JSON.stringify(st)); return x;
}
