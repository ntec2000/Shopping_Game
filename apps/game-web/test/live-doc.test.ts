import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LiveDoc, merge3, moveCaret, readSave, type Save } from '../src/talk/live-doc.ts';

test('함께 고치기: 다른 곳을 고치면 둘 다 남고, 누가 합쳐도 같다', () => {
  const base = '월요일 재고\n화요일 청소\n', a = '월요일 재고 확인\n화요일 청소\n', b = '월요일 재고\n화요일 대청소\n수요일 휴무\n';
  assert.equal(merge3(base, a, b), '월요일 재고 확인\n화요일 대청소\n수요일 휴무\n');
  for (const [x, y, z] of [[base, a, b], ['가나다', '가X나다', '가Y나다'], ['가나다라', '가라', '가나Z다라'], ['', '안녕', '하세요'], ['😀😁', '😀😂😁', '😁'], ['abc', '', 'abcd']] as const) assert.equal(merge3(x, y, z), merge3(x, z, y));
  assert.equal(merge3('가나다라', '가라', '가나Z다라'), '가Z라'); // 지운 곳 안에 남이 쓴 글은 살린다
  assert.equal(merge3('가', '가나', '가나'), '가나');
});

test('함께 고치기: 남의 글이 앞에 끼어들면 커서도 함께 밀린다', () => {
  assert.equal(moveCaret('가나다', '안녕 가나다', 2), 5);
  assert.equal(moveCaret('가나다', '가나다 안녕', 2), 2);
  assert.equal(moveCaret('가나다', '다', 2), 0);
  assert.equal(moveCaret('가나', '😀가나', 1), 3);
});

test('함께 고치기: 모양이 틀린 저장본은 빈 글로 읽는다', () => {
  assert.deepEqual(readSave('$a', { title: 1, body: 3, from: ['$a', 1, '$b'], g: -1 }), { id: '$a', from: ['$b'], g: 0, n: '', title: '', body: '' });
});

test('함께 고치기: 저장본을 거슬러 받는 동안 글은 한 번에만 바뀐다', async () => {
  const log: Save[] = [['가', []], ['가나', ['$0']], ['Z가', ['$0']], ['Z가다', ['$2']]].map(([body, from], i) => ({ id: `$${i}`, from: from as string[], g: i, n: '', title: '문서', body: body as string }));
  const d = new LiveDoc((id) => new Promise((ok) => setImmediate(() => ok(log.find((s) => s.id === id)!)))), seen = new Set<string>();
  await d.follow('$1'); let on = true;
  const watch = () => { seen.add(d.text); if (on) setImmediate(watch); }; watch();
  await d.follow('$3'); on = false; seen.add(d.text);
  assert.deepEqual([...seen], ['가나', 'Z가나다']);
});

test('함께 고치기: 세 사람이 마구 저장해도 글이 사라지거나 두 번 들어가지 않는다', async () => {
  const START = '가나다라마바사아자차', turn = () => new Promise((ok) => setImmediate(ok));
  for (let seed = 1; seed <= 400; seed++) {
    let x = seed * 7919, no = 0;
    const rnd = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor(x / 2147483648 * n); };
    const log: Save[] = [{ id: '$0', from: [], g: 0, n: '', title: '문서', body: START }], last = () => log.at(-1)!.id;
    // 거의 동시에 온 저장은 나중에 온 것이 질 수도 있다. 화면에는 나중에 온 것이 보인다
    let state = '$0';
    const knows = (s: Save, id: string): boolean => s.id === id || s.from.some((p) => knows(log.find((y) => y.id === p)!, id));
    const open = async () => { const d = new LiveDoc(async (id) => structuredClone(log.find((s) => s.id === id)!)); await d.follow(state); return d; };
    const men = [await open(), await open(), await open()], busy = new Map<LiveDoc, string>(), words: string[] = [];
    const late: (() => void)[] = [];
    const save = (d: LiveDoc) => { busy.set(d, ''); void d.save((v) => new Promise((ok) => late.push(() => { const s = { id: `$${log.length}`, ...v }; log.push(s); if (knows(s, state) || rnd(2)) state = s.id; ok(s.id); })), `n${++no}`).then((id) => busy.set(d, id)); };
    const follow = async (d: LiveDoc) => { const id = busy.get(d); if (id === '') return; busy.delete(d); if (id) await d.follow(id); await d.follow(last()); };
    for (let i = 0; i < 60; i++) {
      const at = rnd(3), d = men[at]!, k = rnd(9);
      if (k < 3) { const t = [...d.text], w = String.fromCodePoint(0x4e00 + words.length); words.push(w); t.splice(rnd(t.length + 1), 0, w); d.text = t.join(''); }
      else if (k < 5 && d.dirty && !busy.has(d)) save(d);
      else if (k < 7 && late.length) { late.splice(rnd(late.length), 1)[0]!(); await turn(); }
      else if (k === 7 && !busy.has(d) && !d.dirty && state === last() && !d.loose) { await d.follow(state); if (!d.loose) men[at] = await open(); } // 닫았다가 다시 연 사람
      else await follow(d);
    }
    for (let i = 0; i < 40; i++) {
      while (late.length) { late.shift()!(); await turn(); for (const d of men) await follow(d); }
      for (const d of men) await follow(d);
      if (!men.some((d) => d.dirty || d.loose)) break;
      for (const d of men) if (d.dirty || (d.loose && (d.mine || i % 3 === 2))) save(d);
    }
    const end = log.find((s) => s.id === state)!.body;
    assert.deepEqual(men.map((d) => d.text), [end, end, end], `seed ${seed}`);
    assert.equal((await open()).text, end);
    for (const w of [...words, ...START]) assert.equal(end.split(w).length, 2, `seed ${seed} ${w} ${end}`);
  }
});
