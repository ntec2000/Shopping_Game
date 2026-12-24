/** 내 메시지 지우기: 사진·영상·파일이 붙었으면 서버의 원본부터 지우고(올린 본인만, 서버가 확인) 그다음 모두에게서 지운다.
 *  원본 지우기가 실패하면 메시지는 지우고, 원본은 다음에 다시 지운다(이 기기에 남겨 둔 목록). '나에게만 지우기'는 이 기기에서만 숨긴다 */
import type { MatrixClient, Msg } from './matrix.ts';
const txnId = () => `kkb${Date.now()}.${Math.random().toString(36).slice(2)}`; // session.ts와 같은 모양(화면 파일을 끌어오지 않게)

const RETRY = 'kkb-media-retry', HIDE = 'kkb-hidden-msgs';
type Job = { roomId: string; eventId: string; media: string[] };
const read = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T ?? d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 못 해도 지우기는 그대로 */ } };

/** 원본 지우기: 1분에 10번 한도라 실패(한도·연결)는 목록에 남겨 다음에 다시 */
async function dropMedia(c: MatrixClient, j: Job): Promise<boolean> {
  const r = await fetch('/talk-api/media-delete.php', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.session.token}` }, body: JSON.stringify(j) }).catch(() => null);
  return !!r && (r.ok || r.status === 404 || r.status === 403); // 404·403은 다시 해도 같다(이미 없음, 내 것 아님)
}
export async function retryMedia(c: MatrixClient) {
  const jobs = read<Job[]>(RETRY, []).slice(0, 50), done: string[] = [], id = (j: Job) => `${j.eventId} ${j.media.join()}`;
  for (const j of jobs) if (await dropMedia(c, j)) done.push(id(j));
  write(RETRY, read<Job[]>(RETRY, []).filter((j) => !done.includes(id(j)))); // 기다리는 사이 더해진 것과 51번째부터도 남긴다
}
export const mediaOf = (m: Msg) => [m.image?.mxc, m.file?.mxc].filter((x): x is string => typeof x === 'string' && x.startsWith('mxc://'));
export async function unsend(c: MatrixClient, roomId: string, m: Msg) {
  const media = mediaOf(m);
  if (media.length) { const j = { roomId, eventId: m.id, media }; if (!(await dropMedia(c, j))) write(RETRY, [...read<Job[]>(RETRY, []), j].slice(-200)); }
  await c.remove(roomId, m.id, txnId());
  void retryMedia(c); // 전에 못 지운 원본도 이어서
}

/** 글은 두고 그 안의 원본 몇 개만 지운다(사진첩). 못 지운 것은 다음에 다시 */
export async function dropLater(c: MatrixClient, roomId: string, list: readonly { eventId: string; url: string }[]) {
  const by = new Map<string, string[]>(); for (const x of list) by.set(x.eventId, [...by.get(x.eventId) ?? [], x.url]);
  if (by.size) { write(RETRY, [...read<Job[]>(RETRY, []), ...[...by].map(([eventId, media]) => ({ roomId, eventId, media }))].slice(-200)); await retryMedia(c); }
}

/** 나에게만 지우기: 이 기기에서만 숨긴다(다른 사람 화면과 서버에는 그대로) */
export const hiddenIds = () => new Set(read<string[]>(HIDE, []));
export const hideForMe = (ids: string[]) => write(HIDE, [...new Set([...read<string[]>(HIDE, []), ...ids])].slice(-5000));

/** 글(게시판·스토리·벼룩시장·댓글) 지우기: 내용 안의 우리 서버 파일(사진 묶음 등, 10개까지)도 함께 지운다 */
export function mxcIn(v: unknown, out: string[] = []): string[] {
  if (out.length >= 10) return out;
  if (typeof v === 'string') { if (v.startsWith('mxc://') && !out.includes(v)) out.push(v); }
  else if (Array.isArray(v)) v.forEach((x) => mxcIn(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => mxcIn(x, out));
  return out;
}
export async function removePost(c: MatrixClient, roomId: string, eventId: string, content: unknown) {
  const media = mxcIn(content);
  if (media.length) { const j = { roomId, eventId, media }; if (!(await dropMedia(c, j))) write(RETRY, [...read<Job[]>(RETRY, []), j].slice(-200)); }
  await c.remove(roomId, eventId, txnId());
  void retryMedia(c);
}
