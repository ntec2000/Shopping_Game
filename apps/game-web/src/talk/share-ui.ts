/** 대화방의 '직접 보낸 파일'과 통화 기록 줄 */
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn, message, txnId } from './session.ts';
import { MAX_FILE, type MatrixClient, type Msg, type Room } from './matrix.ts';
import { readFileInfo, type FileInfo } from './p2p/transfer.ts';
import { CALL_LOG, SHARE } from './p2p/signal.ts';

const MODE = 'kkb-file-way';
export type Way = 'direct' | 'server';
/** 묻지 않고 쓸 방법. 정하지 않았으면 null */
export const fileWay = (): Way | null => { try { const v = localStorage.getItem(MODE); return v === 'server' || v === 'direct' ? v : null; } catch { return null; } };
export const setFileWay = (w: Way | null) => { try { if (w) localStorage.setItem(MODE, w); else localStorage.removeItem(MODE); } catch { /* 이번만 */ } };
const size = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(1)}GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1e3))}KB`;

/** 파일을 서버에 올리지 않고 알림 글만 보낸다. 상대가 받기를 누르면 기기끼리 바로 보낸다 */
export async function sendDirect(c: MatrixClient, roomId: string, file: File) {
  const hub = await import('./rtc-hub.ts'); if (!await hub.allowLink(c)) return;
  const info = hub.share(roomId, file);
  try { await c.event(roomId, 'm.room.message', { msgtype: 'm.text', body: info.name, [SHARE]: info }, txnId()); } catch (e) { hub.shares.delete(info.id); throw e; }
}
/** 보내는 방법을 고르는 창. 닫으면 null */
export function askWay(file: File): Promise<Way | null> {
  return new Promise((ok) => {
    let way: Way | null = null; const keep = h('input', { type: 'checkbox' }), big = file.size > MAX_FILE, pick = (w: Way) => async () => { way = w; if (keep.checked) setFileWay(w); m.close(); };
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '파일 보내기'), h('p', {}, raw(`${file.name} · ${size(file.size)}`)),
      actBtn('기기끼리 바로 보내기', 'btn--block', pick('direct')), h('p', { class: 'muted' }, '서버에 남지 않아요. 상대가 받을 때까지 이 앱을 열어 두세요. 파일 종류와 크기에 제한이 없어요.'),
      big ? h('p', { class: 'muted' }, '20MB가 넘어 서버로는 보낼 수 없어요.') : actBtn('서버로 보내기', 'btn--ghost btn--block', pick('server')), big ? null : h('p', { class: 'muted' }, '상대가 나중에 열어도 받을 수 있어요. 20MB까지 돼요.'),
      h('label', {}, keep, '다음부터 묻지 않기')), { label: '파일 보내기', onClose: () => ok(way) });
  });
}
const cards = new Map<string, HTMLElement>();
addEventListener('kkb-talk-end', () => cards.clear());
function shareCard(c: MatrixClient, r: Room, m: Msg, info: FileInfo): HTMLElement {
  const old = cards.get(m.id); if (old) return old;
  const mine = m.sender === c.session.userId, note = h('small', {}), bar = h('progress', { max: 100, value: 0, hidden: true, 'aria-label': '받는 중' }), act = h('div'), el = h('div', { class: 'talk-file talk-share' }, h('b', {}, raw(info.name)), note, bar, act); void import('./guard/ui.ts').then((g) => { const x = g.runNote(info.name); if (x) note.after(x); });
  let got: Blob | null = null;
  const say = (t: string) => { note.textContent = `${size(info.size)} · ${t}`; };
  const save = async () => (await import('./guard/ui.ts')).saveChecked(c, got!, info.name, m.sender);
  const drawMine = async () => {
    const { shares } = await import('./rtc-hub.ts'), s = shares.get(info.id); s?.on.add(() => void drawMine());
    const sent = s ? [...s.sent.values()] : [], done = sent.filter((v) => v >= 1).length, busy = sent.find((v) => v < 1);
    say(!s ? tr('앱을 닫아 더 보낼 수 없어요') : busy !== undefined ? `${tr('보내는 중')} ${Math.round(busy * 100)}%` : done ? tr(`${done}명이 받았어요`) : tr('받기를 기다려요. 앱을 열어 두세요'));
    const stop = async () => { shares.delete(info.id); await c.remove(r.id, m.id, txnId()); };
    set(act, ...(s ? [...(info.size <= MAX_FILE && !sent.length ? [actBtn('서버로 대신 보내기', 'btn--ghost btn--sm', async () => { await c.sendFile(r.id, s.file, txnId()); await stop(); })] : []), actBtn('그만 보내기', 'btn--ghost btn--sm', stop)] : []));
  };
  const draw = () => {
    say(got ? tr('받았어요') : tr('서버를 거치지 않는 파일'));
    set(act, got ? actBtn('저장하기', 'btn--sm', save) : actBtn('받기', 'btn--sm', async () => {
      const hub = await import('./rtc-hub.ts'); if (!await hub.allowLink(c)) return;
      bar.hidden = false; say(tr('연결 중'));
      try { got = await hub.fetchShare(c, r.id, m.sender, info, (n) => { bar.value = n * 100; say(`${Math.round(n * 100)}%`); }); say(tr('검사하고 있어요')); await save(); }
      catch (e) { toast(message(e), 'err'); } finally { bar.hidden = true; draw(); }
    }));
  };
  if (mine) void drawMine(); else draw(); cards.set(m.id, el); return el;
}
/** 특별한 글이면 그 모양, 아니면 null */
export function rtcCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  if (m.deleted) return null;
  const info = readFileInfo(m.content?.[SHARE]); if (info) return shareCard(c, r, m, info);
  const log = m.content?.[CALL_LOG] as { video?: unknown; sec?: unknown; on?: unknown } | undefined; if (!log || typeof log !== 'object') return null;
  const sec = typeof log.sec === 'number' && log.sec > 0 ? Math.round(log.sec) : 0, video = log.video === true, mine = m.sender === c.session.userId;
  if (log.on === true) return h('div', { class: 'talk-file talk-call' }, h('b', {}, video ? '영상 통화' : '음성 통화'), h('small', {}, '전화를 걸었어요'));
  return h('div', { class: 'talk-file talk-call' }, h('b', {}, video ? '영상 통화' : '음성 통화'), h('small', {}, sec ? `${Math.floor(sec / 60)}분 ${sec % 60}초` : mine ? '받지 않았어요' : '부재중 통화'), actBtn(mine ? '다시 걸기' : '전화 걸기', 'btn--sm', async () => (await import('./call-ui.ts')).startCall(c, r, video)));
}
