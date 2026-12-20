/** 톡 서버의 AI(Ollama)에 묻는다. 글은 우리 톡 서버 밖으로 나가지 않는다. */
import { MatrixError, type MatrixClient } from './matrix.ts';

const WHY: Record<string, string> = { AI_BUSY: 'AI가 다른 부탁을 하고 있어요. 잠시 뒤에 다시 눌러 주세요.', RATE_LIMITED: '잠깐 쉬었다가 다시 눌러 주세요. 하루에 쓸 수 있는 횟수가 정해져 있어요.', INVALID_REQUEST: '이 글은 AI가 다룰 수 없어요.', DISABLED: 'AI 기능을 아직 준비하고 있어요.', OFF: '관리자가 AI 기능을 잠시 꺼 두었어요.' };

export async function askAi<T>(c: MatrixClient, body: object): Promise<T> {
  const res = await fetch('/talk-api/ai.php', { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${c.session.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(90_000) })
    .catch(() => { throw new MatrixError(0, 'AI_UNAVAILABLE', 'AI가 답하지 않아요. 잠시 뒤에 다시 해 주세요.'); });
  const j = await res.json().catch(() => null) as (T & { code?: string }) | null;
  if (!res.ok || !j) throw new MatrixError(0, j?.code ?? 'AI_UNAVAILABLE', WHY[j?.code ?? ''] ?? 'AI가 답하지 않아요. 잠시 뒤에 다시 해 주세요.');
  return j;
}

export interface Turn { role: 'user' | 'assistant'; text: string }
/** 앞 대화는 서버가 받는 만큼만(12개, 6,000자) 최근 것부터 보낸다 */
export function chatBody(turns: readonly Turn[]) {
  const out: Turn[] = []; let size = 0;
  for (const t of [...turns].reverse()) { const text = t.text.slice(0, 2000); if (out.length === 12 || (size += text.length) > 6000) break; out.unshift({ role: t.role, text }); }
  return { kind: 'chat' as const, messages: out };
}
