/** 안드로이드 앱(apps/talk-android)과 주고받기. 앱은 우리 주소의 화면에만 KkbApp을 넣어 준다 */
import { h } from './dom.ts';

interface Bridge { postMessage(x: string): void; onmessage: ((e: { data: string }) => void) | null }
const bridge = () => (window as unknown as { KkbApp?: Bridge }).KkbApp;
export const inApp = () => !!bridge();
let no = 0; const waits = new Map<number, (x: Record<string, unknown>) => void>();
export function askApp(q: Record<string, unknown>): Promise<Record<string, unknown>> {
  const b = bridge(); if (!b) return Promise.reject(new Error('앱에서만 쓸 수 있어요.'));
  b.onmessage = (e) => { const x = JSON.parse(e.data) as { id: number }; waits.get(x.id)?.(x); waits.delete(x.id); };
  return new Promise((ok) => { const id = ++no; waits.set(id, ok); b.postMessage(JSON.stringify({ ...q, id })); });
}
/** 파일로 저장. 앱 화면은 blob 주소를 내려받지 못해 내용을 앱에 넘긴다 */
export async function saveFile(name: string, blob: Blob) {
  if (inApp()) {
    const data = await new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => bad(r.error); r.readAsDataURL(blob); });
    if ((await askApp({ do: 'save', name, type: blob.type || 'application/octet-stream', data })).ok !== true) throw new Error('파일을 저장하지 못했어요.');
    return;
  }
  const url = URL.createObjectURL(blob), a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
