/** 톡 서버의 AI(Ollama)에 묻는다. 회원이 바깥 회사 AI를 켠 부탁(out)만 우리 톡 서버 밖으로 나간다 */
import { h, set, tr } from '../ui/dom.ts';
import { MatrixError, type MatrixClient } from './matrix.ts';

const WHY: Record<string, string> = { CLOUD_OFF: '바깥 회사 AI가 꺼졌어요. 칸을 끄고 다시 눌러 주세요.', TOO_LARGE: '녹음 파일이 너무 커요. 20MB까지 보낼 수 있어요.',  AI_BUSY: 'AI가 다른 부탁을 하고 있어요. 잠시 뒤에 다시 눌러 주세요.', RATE_LIMITED: '잠깐 쉬었다가 다시 눌러 주세요. 하루에 쓸 수 있는 횟수가 정해져 있어요.', INVALID_REQUEST: '이 글은 AI가 다룰 수 없어요.', OUT_ONLY: '지금은 바깥 회사 AI만 쓸 수 있어요. 위의 칸을 켜고 다시 눌러 주세요.', DISABLED: 'AI 기능을 아직 준비하고 있어요.', OFF: '관리자가 AI 기능을 잠시 꺼 두었어요.' };

/** 서버가 AI를 꺼 두었다고(DISABLED·OFF) 답하면 10분 동안 다시 부르지 않는다: 꺼진 서버에 503만 쌓이지 않게 */
let offUntil = 0;
const OFF_MSG = 'AI가 지금 꺼져 있어요. 나중에 다시 해 주세요.';
export const aiOff = () => Date.now() < offUntil;
export async function askAi<T>(c: MatrixClient, body: object, out = false): Promise<T> {
  if (aiOff()) throw new MatrixError(0, 'OFF', OFF_MSG);
  const sound = body instanceof Blob;
  const res = await fetch('/talk-api/ai.php', { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${c.session.token}`, 'Content-Type': sound ? body.type : 'application/json', ...(sound && { 'X-AI-Out': '1' }) }, body: sound ? body : JSON.stringify(out ? { ...body, out } : body), signal: AbortSignal.timeout(sound ? 330_000 : 130_000) })
    .catch(() => { throw new MatrixError(0, 'AI_UNAVAILABLE', 'AI가 답하지 않아요. 잠시 뒤에 다시 해 주세요.'); });
  const j = await res.json().catch(() => null) as (T & { code?: string }) | null;
  if (j?.code === 'DISABLED' || j?.code === 'OFF') { offUntil = Date.now() + 600_000; throw new MatrixError(0, j.code, OFF_MSG); }
  if (!res.ok || !j) throw new MatrixError(0, j?.code ?? 'AI_UNAVAILABLE', WHY[j?.code ?? ''] ?? 'AI가 답하지 않아요. 잠시 뒤에 다시 해 주세요.');
  return j;
}

/** 물어보기: 답을 쓰는 대로 onText로 이어 준다. 멈추면(stop) 서버의 AI도 멈춘다. AI가 바쁘면 3초씩 다섯 번까지 기다린다 */
export interface Answer { text: string; links?: { name: string; go: string }[] }
export async function streamAi(c: MatrixClient, body: object, out: boolean, stop: AbortSignal, onText: (all: string) => void): Promise<Answer> {
  if (aiOff()) throw new MatrixError(0, 'OFF', OFF_MSG);
  const lost = () => new MatrixError(0, 'AI_UNAVAILABLE', 'AI가 답하지 않아요. 잠시 뒤에 다시 해 주세요.'), signal = AbortSignal.any([stop, AbortSignal.timeout(300_000)]);
  for (let wait = 0; ; wait++) {
    const res = await fetch('/talk-api/ai.php', { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${c.session.token}`, 'Content-Type': 'application/json', Accept: 'application/x-ndjson' }, body: JSON.stringify(out ? { ...body, out } : body), signal }).catch(() => { throw lost(); });
    if (res.ok && res.body && res.headers.get('content-type')?.includes('ndjson')) {
      const read = res.body.pipeThrough(new TextDecoderStream()).getReader(); let rest = '', all = '';
      for (;;) {
        const { done, value } = await read.read().catch(() => { throw lost(); }); if (done) throw lost(); // 끝 표시 없이 끊긴 답은 쓰지 않는다
        const lines = (rest + value).split('\n'); rest = lines.pop()!;
        for (const line of lines) {
          if (!line) continue; let j: { delta?: string; done?: boolean; text?: string; links?: Answer['links'] }; try { j = JSON.parse(line); } catch { throw lost(); }
          if (typeof j.delta === 'string') onText(all += j.delta);
          else if (j.done === true && typeof j.text === 'string') return { text: j.text, links: j.links };
          else if (j.done === false) throw lost();
        }
      }
    }
    const j = await res.json().catch(() => null) as (Answer & { code?: string }) | null;
    if (res.ok && typeof j?.text === 'string') return j; // 이어서 주지 않는 예전 서버
    if (j?.code === 'AI_BUSY' && wait < 5) { await new Promise((ok) => setTimeout(ok, 3000)); if (stop.aborted) throw lost(); continue; }
    if (j?.code === 'DISABLED' || j?.code === 'OFF') { offUntil = Date.now() + 600_000; throw new MatrixError(0, j.code, OFF_MSG); }
    throw new MatrixError(0, j?.code ?? 'AI_UNAVAILABLE', WHY[j?.code ?? ''] ?? lost().message);
  }
}

interface Outside { name: string; chat: boolean; stt: boolean }
let info: Promise<Outside | null> | null = null;
/** 바깥 회사 AI를 쓸지 고르는 칸. 처음에는 꺼져 있고 화면을 열 때마다 다시 고른다. 서버에 준비되지 않았으면 보이지 않는다 */
export function outBox(c: MatrixClient, what: 'chat' | 'stt', done: () => void = () => {}) {
  const on = h('input', { type: 'checkbox', onchange: () => done() }), el = h('label', { class: 'ai-out', hidden: true });
  info ??= askAi<Outside>(c, { kind: 'info' }).catch(() => { info = null; return null; });
  void info.then((i) => { if (!i?.[what]) return; set(el, on, h('span', {}, h('b', {}, tr('더 정확한 AI 쓰기: {0}').replace('{0}', () => i.name)), h('small', {}, what === 'stt' ? '켜면 녹음 파일이 이 회사로 나가요. 녹음된 사람 모두에게 먼저 알려 주세요.' : '켜면 여기 적은 글이 이 회사로 나가요. 이름, 연락처, 비밀 내용은 빼 주세요.'))); el.hidden = false; done(); });
  return { el, on: () => !el.hidden && on.checked };
}

export interface Turn { role: 'user' | 'assistant'; text: string }
/** 앞 대화는 서버가 받는 만큼만(12개, 6,000자) 최근 것부터 보낸다 */
export function chatBody(turns: readonly Turn[]) {
  const out: Turn[] = []; let size = 0;
  for (const t of [...turns].reverse()) { const text = t.text.slice(0, 2000); if (out.length === 12 || (size += text.length) > 6000) break; out.unshift({ role: t.role, text }); }
  return { kind: 'chat' as const, messages: out };
}
