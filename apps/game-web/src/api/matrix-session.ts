import type { Session } from '../talk/matrix.ts';

/** 같은 탭의 동시 API 요청은 한 번만 계정 연결. 실패는 캐시하지 않는다. */
export class MatrixShopSession {
  private identity = '';
  private validUntil = 0;
  private pending: Promise<void> | null = null;
  private readonly connect: (session: Session) => Promise<void>;
  constructor(connect: (session: Session) => Promise<void>) { this.connect = connect; }
  reset() { this.identity = ''; this.validUntil = 0; }
  async ensure(session: Session): Promise<void> {
    if (this.pending) { await this.pending; return this.ensure(session); }
    if (this.identity === session.userId && Date.now() < this.validUntil) return;
    this.pending = this.connect(session).then(() => { this.identity = session.userId; this.validUntil = Date.now() + 50 * 60_000; });
    try { await this.pending; } finally { this.pending = null; }
  }
}

export function savedTalkSession(): Session | null {
  try { const s = JSON.parse(sessionStorage.getItem('kkb-talk') ?? 'null'); return typeof s?.userId === 'string' && typeof s?.token === 'string' && s.token ? s : null; }
  catch { return null; }
}

export async function connectMatrixShop(base: string, session: Session): Promise<void> {
  const { MatrixClient } = await import('../talk/matrix.ts');
  const proof = await new MatrixClient(session).openId();
  const res = await fetch(`${base}/v1/auth/matrix`, { method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify(proof) });
  if (!res.ok) throw new Error('톡 계정과 쇼핑 계정을 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
  const result = await res.json();
  if (result.matrixUserId !== session.userId) throw new Error('쇼핑 계정이 일치하지 않아요. 다시 로그인해 주세요.');
}
