import { KitError, kitError } from './kit/errors.ts';
import { LOGIN_QR_PREFIX, QR_TTL_MS, qrApprove, qrOffer, qrReceive } from './kit/login.ts';
import { MatrixError, type MatrixClient } from './matrix.ts';

/** QR로 PC 로그인: 암호문만 중계함(talk-api/qr-login.php)을 거친다 */
const box = (rid: string) => `/talk-api/qr-login.php?rid=${encodeURIComponent(rid)}`;
const notReady = () => kitError('invalid', 'QR 로그인은 아직 준비 중이에요. 다른 방법으로 로그인해 주세요.');

/** PC: 휴대폰 카메라로 바로 열리는 주소 */
export async function offer(page: string) {
  const o = await qrOffer();
  return { ...o, url: `${page}#/pc-login?c=${o.qr.slice(LOGIN_QR_PREFIX.length)}` };
}
/** PC: 휴대폰이 보낼 때까지 기다린다. 같은 와이파이의 두 기기가 중계함 제한(1분 30번)을 나눠 쓰므로 4초 간격 */
export async function waitForPhone(o: { rid: string; privateKey: CryptoKey }, signal: AbortSignal, every = 4000, until = Date.now() + QR_TTL_MS) {
  while (Date.now() < until) {
    await new Promise((ok) => setTimeout(ok, every));
    signal.throwIfAborted();
    const res = await fetch(box(o.rid), { cache: 'no-store', signal });
    const data = await res.json().catch(() => ({})) as { code?: string; box?: { pub: string; iv: string; data: string } };
    if (res.ok && data.box) {
      try { return await qrReceive(o.rid, o.privateKey, data.box); } catch { throw kitError('invalid', '휴대폰이 보낸 내용을 확인하지 못했어요. QR을 새로 만들어 주세요.'); }
    }
    if (res.status === 410) break;
    if (res.status !== 429 && data.code !== 'EMPTY') throw notReady();
  }
  throw kitError('expired', '2분이 지났어요. QR을 새로 만들어 주세요.');
}
/** 휴대폰: 비밀번호를 한 번 더 확인하고 일회용 로그인 토큰을 PC 열쇠로 잠가 보낸다. 두 화면에서 맞춰 볼 숫자를 돌려준다 */
export async function sendToPc(c: MatrixClient, code: string, password: string): Promise<string> {
  let token: string;
  try { token = await c.loginTokenFor(password); } catch (e) {
    if (e instanceof KitError) throw e;
    if (e instanceof MatrixError && e.code === 'M_FORBIDDEN') throw kitError('invalid', '비밀번호를 확인해 주세요.');
    if (e instanceof MatrixError && e.code === 'M_UNRECOGNIZED') throw notReady();
    throw e;
  }
  const sealed = await qrApprove(LOGIN_QR_PREFIX + code, token, c.session.userId);
  const res = await fetch(box(sealed.rid), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sealed.box), signal: AbortSignal.timeout(15_000) });
  if (res.status === 409) throw kitError('expired', '이미 쓴 QR이에요. PC에서 새로 만들어 주세요.');
  if (!res.ok) throw notReady();
  return sealed.check;
}
