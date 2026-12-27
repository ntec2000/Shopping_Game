import test from 'node:test';
import assert from 'node:assert/strict';

test('앱 알림: 권한을 물어보고, 누르면 onclick이 불리고, 닫을 수 있다', async () => {
  const sent: Record<string, unknown>[] = [];
  const bridge = { onmessage: null as ((e: { data: string }) => void) | null, postMessage(x: string) { const q = JSON.parse(x) as Record<string, unknown>; sent.push(q); if (q.do !== 'note') bridge.onmessage!({ data: JSON.stringify({ id: q.id, ok: true }) }); } };
  const g = globalThis as Record<string, unknown>, had = g.window; g.window = { KkbApp: bridge };
  try {
    const { appNotes, AppNote } = await import('../src/talk/app-notes.ts');
    await appNotes(); assert.equal((g.window as Record<string, unknown>).Notification, AppNote); assert.equal(AppNote.permission, 'granted'); assert.equal(sent[0]!.ask, false);
    let hit = 0; const n = new AppNote('까까바톡', { body: '새 메시지', tag: '!r:x' }); n.onclick = () => { hit++; };
    const q = sent.at(-1)!; assert.deepEqual([q.do, q.body, q.tag], ['note', '새 메시지', '!r:x']);
    bridge.onmessage!({ data: JSON.stringify({ id: q.id, tap: true }) }); await new Promise((r) => setTimeout(r, 0)); assert.equal(hit, 1);
    const to = (data: object) => { new AppNote('까까바톡', { data }); return sent.at(-1)!.to; }; // 앱이 꺼진 뒤 눌렀을 때 열 곳
    assert.deepEqual([q.to, to({ roomId: '!a:x', board: false }), to({ roomId: '!b:x', board: true })], ['', '#/talk/r/!a%3Ax', '#/board/!b%3Ax']);
    n.close(); assert.deepEqual([sent.at(-1)!.do, sent.at(-1)!.tag], ['note-off', '!r:x']);
  } finally { g.window = had; }
});
