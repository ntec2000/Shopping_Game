import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, Score, VoiceScore, book, findTracks, lineAt, noteAt, order, readSheet, singers, trackOf, type Song, ytId } from '../src/talk/app/karaoke.ts';
import { SONGS } from '../src/talk/app/karaoke-songs.ts';

const s = (key: string, who: string, ts: number): Song => ({ key, id: 'abcdefghijk', title: key, who, ts });
test('유튜브 주소만 받는다', () => {
  assert.equal(ytId('https://youtu.be/abcdefghijk?t=3'), 'abcdefghijk'); assert.equal(ytId(' https://www.youtube.com/watch?v=abcdefghijk&list=x '), 'abcdefghijk'); assert.equal(ytId('abcdefghijk'), 'abcdefghijk');
  for (const bad of ['', 'https://evil.example/watch?v=abcdefghijk', 'http://youtu.be/abcdefghijk', 'javascript:1', 'https://www.tiktok.com/@a/video/12345678901']) assert.equal(ytId(bad), '');
});
test('공정한 순서: 한 사람이 몰아서 예약해도 번갈아 부른다', () => {
  const all = [s('a1', 'a', 1), s('a2', 'a', 2), s('a3', 'a', 3), s('b1', 'b', 4), s('c1', 'c', 5)];
  assert.deepEqual(order(all, new Set(), '', true).map((x) => x.key), ['a1', 'b1', 'c1', 'a2', 'a3']);
  assert.deepEqual(order(all, new Set(['a1']), 'b1', true).map((x) => x.key), ['c1', 'a2', 'a3']);
  assert.deepEqual(order(all, new Set(), 'a1', false).map((x) => x.key), ['a2', 'a3', 'b1', 'c1']);
});
const txt = '#TITLE:시험\n#ARTIST:우리\n#BPM:60\n#GAP:1000\n: 0 40 0 라\n: 40 40 2 라\n- 80\nF 80 8 0 말\n* 88 40 4 끝\nE\n';
test('음표 파일을 초와 음 높이로 읽는다', () => {
  const x = readSheet(txt)!; assert.equal(x.title, '시험'); assert.equal(x.lines.length, 2); assert.equal(x.notes[0]!.at, 1); assert.equal(x.notes[0]!.end, 11); assert.equal(noteAt(x, 12)!.midi, 62); assert.equal(noteAt(x, 0.5), undefined);
  assert.equal(lineAt(x, 5)[0]!.notes[0]!.word, '라'); assert.equal(readSheet('아무 글'), null); assert.equal(readSheet('#BPM:0\n: 0 1 0 a\nE'), null);
});
test('점수: 옥타브는 상관없고, 말하는 곳과 건너뛴 시간은 빼고, 너무 짧으면 없다', () => {
  const x = readSheet(txt)!, a = new Score(), b = new Score(), c = new Score();
  for (let t = 1; t < 21; t += 0.1) { a.add(x, t, x.notes[t < 11 ? 0 : 1]!.midi + 12); b.add(x, t, 66); } assert.equal(a.value, 100); assert.equal(b.value, 0);
  c.add(x, 1, 60); c.add(x, 20, 62); assert.equal(c.value, null);
});

test('곡 목록: 금영 영상 제목에서 곡 정보만 읽고, 처음 자료와 합친다', () => {
  assert.deepEqual(trackOf("[고음질 MR] 가시 - 버즈(Thorn - Buzz) (KY.69033) / KY Karaoke"), { title: '가시', singer: '버즈', ky: 69033, how: '' });
  assert.deepEqual(trackOf("[남자키] 첫눈처럼 너에게 가겠다 (드라마'도깨비')-에일리(I will go to you like the first snow -Ailee)(KY.76229)/ KY Karaoke"), { title: "첫눈처럼 너에게 가겠다 (드라마'도깨비')", singer: '에일리', ky: 76229, how: '남자키' });
  assert.equal(trackOf('금냥 꿀팁'), null);
  const all = book('0|가시|버즈|69033\n2|빈잔|남진|', [{ kind: 0, items: [['olohrVFNykQ', '가시 - 버즈 (KY.69033) / KY KARAOKE'], ['bad', '나 - 너 (KY.1)']] }]);
  assert.deepEqual(all.map((t) => [t.title, t.id]), [['가시', 'olohrVFNykQ'], ['빈잔', '']]);
});
test('처음 자료는 모두 갈래·제목·가수가 있고 번호가 겹치지 않는다', () => {
  const all = book(SONGS, []), no = all.filter((t) => t.ky).map((t) => t.ky);
  assert.ok(all.length > 400); assert.equal(new Set(no).size, no.length); assert.ok(all.every((t) => t.title && t.singer && t.kind in KINDS && !/https?:/.test(t.title + t.singer)));
});
test('가수로 찾기: 띄어쓰기와 기호를 보지 않고, 여러 낱말도 된다', () => {
  const all = book(SONGS, []); assert.ok(findTracks(all, '버즈').length >= 4 && findTracks(all, '버즈')[0]!.singer.startsWith('버즈'));
  assert.equal(findTracks(all, '소주한잔 임창정')[0]!.title, '소주 한잔'); assert.equal(findTracks(all, '69033')[0]!.title, '가시'); assert.deepEqual(findTracks(all, ' '), []);
  const iu = singers(all).filter((g) => g.name === '아이유'); assert.equal(iu.length, 1); assert.ok(iu[0]!.tracks.length >= 3);
});
test('목소리 점수: 고르게 부르면 높고, 흔들리면 낮고, 안 부르면 없다', () => {
  const run = (f: (i: number) => number) => { const v = new VoiceScore(); for (let i = 0; i < 1000; i++) v.add(0.06, f(i)); return v.value; };
  const good = run((i) => i % 10 < 6 ? 60 + (Math.floor(i / 20) % 5) : 0)!, bad = run((i) => i % 10 < 6 ? 60 + ((i * 7.37) % 9) : 0)!;
  assert.ok(good >= 85 && good <= 100, String(good)); assert.ok(bad < good - 15, String(bad)); assert.equal(run(() => 0), null);
});
