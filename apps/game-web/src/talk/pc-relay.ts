import { KitError, kitError } from './kit/errors.ts';
import { LOGIN_QR_PREFIX, QR_TTL_MS, qrOffer, qrPc, qrPhone } from './kit/login.ts';
import { MatrixError, type MatrixClient } from './matrix.ts';

/** QR로 PC 로그인: 암호문만 중계함(talk-api/qr-login.php)을 거친다 */
const box = (rid: string) => `/talk-api/qr-login.php?rid=${encodeURIComponent(rid)}`;
const notReady = () => kitError('invalid', 'QR 로그인은 아직 준비 중이에요. 다른 방법으로 로그인해 주세요.');

/** PC: 휴대폰 카메라로 바로 열리는 주소 */
export async function offer(page: string) {
  const o = await qrOffer();
  return { ...o, url: `${page}#/pc-login?c=${o.qr.slice(LOGIN_QR_PREFIX.length)}` };
}
/** 칸에 상자가 올 때까지 기다린다. 같은 와이파이의 두 기기가 중계함 제한(1분 30번)을 나눠 쓰므로 4초 간격 */
async function poll(rid: string, signal: AbortSignal, every: number, until: number) {
  while (Date.now() < until) {
    await new Promise((ok) => setTimeout(ok, every));
    signal.throwIfAborted();
    const res = await fetch(box(rid), { cache: 'no-store', signal });
    const data = await res.json().catch(() => ({})) as { code?: string; box?: { pub: string; iv: string; data: string } };
    if (res.ok && data.box) return data.box;
    if (res.status === 410) break;
    if (res.status !== 429 && data.code !== 'EMPTY') throw notReady();
  }
  throw kitError('expired', '2분이 지났어요. QR을 새로 만들어 주세요.');
}
const bad = () => kitError('invalid', '휴대폰이 보낸 내용을 확인하지 못했어요. QR을 새로 만들어 주세요.');
/** PC: 휴대폰이 QR을 찍으면 숫자를 보여 주고(show), 휴대폰에서 그 숫자를 맞게 넣어 허락할 때까지 기다린다 */
export async function waitForPhone(o: { rid: string; privateKey: CryptoKey }, show: (check: string) => void, signal: AbortSignal, every = 4000, until = Date.now() + QR_TTL_MS) {
  const hello = await poll(o.rid, signal, every, until);
  const pc = await qrPc(o.rid, o.privateKey, hello).catch(() => { throw bad(); });
  show(pc.check);
  const sealed = await poll(pc.next, signal, every, until);
  return pc.open(sealed).catch(() => { throw bad(); });
}
async function put(rid: string, body: object) {
  const res = await fetch(box(rid), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  if (res.status === 409) throw kitError('expired', '이미 쓴 QR이에요. PC에서 새로 만들어 주세요.');
  if (!res.ok) throw notReady();
}
/** 휴대폰: PC에 숫자를 띄운다. 돌려받은 함수에 PC에 보이는 숫자와 비밀번호를 넣어 맞을 때만 로그인 토큰을 만들어 보낸다 */
export async function greetPc(c: MatrixClient, code: string): Promise<(typed: string, password: string) => Promise<void>> {
  const q = await qrPhone(LOGIN_QR_PREFIX + code); let used = false;
  await put(q.rid, q.hello);
  return async (typed, password) => {
    if (used || typed.trim() !== q.check) { used = true; throw kitError('expired', '숫자가 달라서 멈췄어요. 내 앞의 PC에서 QR을 새로 만들어 주세요.'); }
    let token: string;
    try { token = await c.loginTokenFor(password); } catch (e) {
      if (e instanceof KitError) throw e;
      if (e instanceof MatrixError && e.code === 'M_FORBIDDEN') throw kitError('invalid', '비밀번호를 확인해 주세요.');
      if (e instanceof MatrixError && e.code === 'M_UNRECOGNIZED') throw notReady();
      throw e;
    }
    used = true; await put(q.next, await q.seal(token, c.session.userId));
  };
}
