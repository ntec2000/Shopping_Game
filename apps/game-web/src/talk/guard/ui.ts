/** 파일을 저장하거나 보내기 전에 검사 결과를 보여 준다 */
import { h, raw, toast } from '../../ui/dom.ts';
import { openModal } from '../../ui/modal.ts';
import { friendsOf } from '../friends.ts';
import type { MatrixClient } from '../matrix.ts';
import { runsByName, scanFile, type Report } from './scan.ts';

const RISKY = 'kkb-risky-ok';
/** 모르는 사람이 보낸 실행 파일도 받을지 (기본은 막음) */
export const riskyOk = () => { try { return localStorage.getItem(RISKY) === '1'; } catch { return false; } };
export const setRiskyOk = (on: boolean) => { try { if (on) localStorage.setItem(RISKY, '1'); else localStorage.removeItem(RISKY); } catch { /* 이번만 */ } };
const stranger = (c: MatrixClient, from?: string) => from !== c.session.userId && (!from || !friendsOf(c).friends[from]);
const STOP = '친구가 아닌 사람이 보낸 실행 파일이라 막았어요. 꼭 필요하면 보안 점검에서 풀 수 있어요.';
/** 내려받기 전에 이름만 보고 막을 파일 */
export function stopByName(c: MatrixClient, name: string, from?: string) { if (runsByName(name) && stranger(c, from) && !riskyOk()) throw new Error(STOP); }

export function reportView(r: Report, name: string): HTMLElement {
  return h('div', { class: `gd-report is-${r.level}` }, h('b', {}, r.level === 'block' ? '위험해요' : r.level === 'warn' ? '조심하세요' : '위험한 점을 찾지 못했어요'), h('p', { class: 'gd-host' }, raw(name), ' · ', r.kind),
    r.found.length ? h('ul', {}, ...r.found.map((x) => h('li', {}, x))) : null, r.asks.length ? h('details', { open: r.asks.length < 6 }, h('summary', {}, `이 앱이 쓰려는 강한 권한 ${r.asks.length}개`), h('ul', {}, ...r.asks.map((x) => h('li', {}, x)))) : null,
    r.sha ? h('details', {}, h('summary', {}, '파일 지문(SHA-256)'), h('code', {}, raw(r.sha)), h('p', { class: 'muted' }, '보낸 사람의 지문과 같으면 중간에 바뀌지 않은 파일이에요.')) : null,
    h('p', { class: 'muted' }, '이 기기에서만 검사했어요. 새로 나온 악성 코드는 찾지 못할 수 있어요.'));
}
const ask = (title: string, r: Report, name: string, yes: string | null, no: string) => new Promise<boolean>((ok) => {
  let go = false; const m = openModal(h('div', { class: 'sheet talk-ask gd' }, h('h2', {}, title), reportView(r, name), h('button', { class: 'btn btn--block', type: 'button', onclick: () => m.close() }, no),
    yes ? h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => { go = true; m.close(); } }, yes) : null), { label: title, onClose: () => ok(go) });
});
/** 받은 파일을 검사한 뒤 저장한다. 브라우저가 열지 않고 저장만 하게 한다 */
export async function saveChecked(c: MatrixClient, blob: Blob, name: string, from?: string): Promise<boolean> {
  stopByName(c, name, from); const r = await scanFile(blob, name);
  if (r.runs && stranger(c, from) && !riskyOk()) throw new Error(STOP);
  if (r.level !== 'ok' && !await ask(r.level === 'block' ? '저장하지 않았어요' : '저장하기 전에 확인하세요', r, name, r.level === 'block' ? null : '확인했어요, 저장', r.level === 'block' ? '닫기' : '저장하지 않기')) return false;
  const url = URL.createObjectURL(new Blob([blob], { type: 'application/octet-stream' })); h('a', { href: url, download: name }).click(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
  if (r.level === 'ok') toast('검사하고 저장했어요. 위험한 점을 찾지 못했어요.'); return true;
}
/** 보내기 전에 내 파일을 검사한다. 모르고 퍼뜨리는 일을 막는다 */
export async function okToSend(f: File): Promise<boolean> {
  const r = await scanFile(f, f.name); return r.level === 'ok' || ask('보내기 전에 확인하세요', r, f.name, r.level === 'block' ? null : '그래도 보내기', '보내지 않기');
}
