/** 출시 전 법과 안내 점검: 빠지면 안 되는 글과 규칙 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { DOCS, DRAFTS, TITLES } from '../src/talk/legal.ts';
import { CO } from '../src/company.ts';
import { askMail, askText, ASKS } from '../src/talk/data-ask-text.ts';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('여섯 글이 모두 있고, 확인 전인 글에는 확정 전 표시가 붙는다', () => {
  assert.deepEqual(Object.keys(TITLES), ['terms', 'privacy', 'location', 'marketing', 'refund', 'cookies']); assert.deepEqual(Object.keys(DOCS), Object.keys(TITLES));
  assert.deepEqual([...DRAFTS], ['refund', 'cookies']); assert.match(src('talk/legal-view.ts'), /DRAFTS\.includes\(kind\)/);
});
test('환불 정책의 기간은 이용약관과 같다', () => {
  for (const t of ['7일', '3개월', '30일', '3영업일']) { assert.ok(DOCS.refund.includes(t), t); assert.ok(DOCS.terms.includes(t), t); }
});
test('쿠키 정책과 개인정보처리방침이 같은 쿠키를 말한다', () => { for (const d of [DOCS.cookies, DOCS.privacy]) { assert.ok(d.includes('kg_sid')); assert.match(d, /광고 추적 쿠키/); } });
test('바깥 영상은 허락하기 전에 만들지 않는다', () => {
  assert.match(src('ui/rich.ts'), /ytFrame = \(id: string\) => outsideGate\(\(\) =>/); assert.match(src('ui/yt-player.ts'), /if \(!said && !outsideOk\(\)\)/);
});
test('쿠키 안내의 두 단추는 모양이 같고, 미리 고른 것이 없다', () => {
  const s = src('ui/cookie-note.ts'); assert.equal((s.match(/class: 'btn btn--line'/g) ?? []).length, 1); assert.match(s, /outsideChoice\(\) \? String/);
});
test('개인정보 요청 글은 서버가 받는 500자를 넘지 않는다', () => {
  assert.equal(ASKS.length, 5); assert.equal(askText(2, ''), '[개인정보 요청] 내 정보 지우기'); assert.equal([...askText(0, '가'.repeat(900))].length, 500);
  assert.ok(askMail('가').startsWith(`mailto:${CO.email}?`));
});
test('탈퇴: 이유를 고르지 않아도 되고, 남기와 떠나기 단추의 모양이 같다', () => {
  const s = src('ui/withdraw.ts'); assert.ok(!s.includes('next.disabled')); assert.match(s, /why \|\| 'skip'/);
  assert.equal((/two = .*/.exec(s)![0].match(/class: 'btn btn--line'/g) ?? []).length, 2);
});
test('실시간 경매는 AI 참여자를 사람과 나눠 보인다', () => { const s = src('pages/live.ts'); assert.match(s, /AI 참여자가 낙찰했어요/); assert.match(s, /이 가운데 AI/); });
test('앱에 넣은 외부 부품은 허락 글이 함께 있다', () => {
  const list = /LICENSES[^=]*= \[(.*?)\];/s.exec(src('talk/song-pick.ts'))![1]!, files = [...list.matchAll(/, '([\w.-]+)'\]/g)].map((m) => m[1]!);
  for (const f of files) assert.ok(existsSync(new URL(`../public/oss/${f}.txt`, import.meta.url)), f);
  assert.equal(new Set(files).size, readdirSync(new URL('../public/oss/', import.meta.url)).length);
  const deps = Object.keys(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).dependencies).filter((d) => !d.startsWith('@shopping-game/'));
  for (const d of deps) { const k = d.startsWith('@dicebear/') ? 'dicebear' : d.split('/').at(-1)!; assert.ok(files.some((f) => f.startsWith(k)), d); }
});
test('서버가 막는 이름을 쓰지 않는다: .md 파일과 XAMPP가 따로 쓰는 폴더', () => {
  const pub = new URL('../public/', import.meta.url), all = readdirSync(pub, { recursive: true }).map(String);
  assert.deepEqual(all.filter((f) => /\.(bak|sql|log|ini|env|zip|sh|md)$/.test(f)), []);
  assert.deepEqual(all.filter((f) => /^(licenses|icons|error|phpmyadmin|webalizer|security|cgi-bin)$/i.test(f)), []);
});
test('사진 출처 표는 비상업·변경 금지 자료를 담지 않는다', () => {
  for (const d of ['people', 'stores', 'auctions', 'bg-photos']) { const t = readFileSync(new URL(`../public/${d}/credits.json`, import.meta.url), 'utf8'); assert.ok(!/CC BY-?(NC|ND)|BY-(NC|ND)/i.test(t), d); }
});
test('실시간 경매에 지어낸 동시 접속 수를 보이지 않는다', () => { assert.doesNotMatch(src('pages/live.ts'), /r\.viewers/); });
