import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { drawSymbols, findSymbols, KINDS, MAX, MOODS, SYMBOLS, tipOf, titleOf } from '../src/fortune/dream.ts';

const ids = (s: string) => findSymbols(s).map((x) => x.id);
test('꿈 카드: 그림 파일이 있고, 번호와 이름이 겹치지 않고, 묶음마다 카드가 있다', () => {
  for (const s of SYMBOLS) assert.ok(existsSync(new URL(`../public/dream/${s.id}.svg`, import.meta.url)), s.id);
  assert.equal(new Set(SYMBOLS.map((s) => s.id)).size, SYMBOLS.length); assert.equal(new Set(SYMBOLS.map((s) => s.name)).size, SYMBOLS.length);
  for (const [k] of KINDS) assert.ok(SYMBOLS.filter((s) => s.kind === k).length >= 6, k);
  assert.match(readFileSync(new URL('../public/dream/LICENSE.txt', import.meta.url), 'utf8'), /MIT License[\s\S]*Microsoft/);
});
test('적은 꿈에서 나온 순서대로 세 장까지 찾는다', () => {
  assert.deepEqual(ids('돼지를 쫓아가다가 바다에 빠졌어요'), ['pig', 'chase', 'water']);
  assert.deepEqual(ids('이가 빠지는 꿈'), ['tooth']); assert.deepEqual(ids('벚꽃이 핀 숲'), ['flower', 'tree']);
  assert.equal(ids('뱀 용이 호랑이 돼지 고양이').length, MAX); assert.deepEqual(ids(''), []);
});
test('다른 낱말 속 글자를 꿈으로 잘못 읽지 않는다', () => {
  for (const s of ['건물이 컸어요', '불안했어요', '창밖을 봤어요', '차를 마셨어요', '내용이 길었어요', '준비가 됐어요', '재산이 늘었어요', '눈이 아팠어요', '회사 동료와 이야기했어요']) assert.deepEqual(ids(s), [], s);
});
test('아무 카드나 뽑으면 겹치지 않는다', () => {
  let n = 3; const rnd = (m: number) => (n = (n * 1103515245 + 12345) % 2147483648) % m;
  for (let i = 0; i < 200; i++) assert.equal(new Set(drawSymbols(rnd).map((s) => s.id)).size, MAX);
  assert.equal(drawSymbols(rnd, 999).length, SYMBOLS.length);
});
test('제목과 한마디: 의료·금융·법률 조언처럼 읽히는 말이 없다', () => {
  const by = (...k: string[]) => titleOf(k.map((x) => SYMBOLS.find((s) => s.id === x)!));
  assert.equal(by('fall', 'chase', 'pig'), '한 박자 쉬어 가는 꿈'); assert.equal(by('pig', 'sun', 'fall'), '기분 좋게 시작하는 꿈'); assert.equal(by('fall', 'pig'), '내 마음을 들여다보는 꿈');
  const all = [...SYMBOLS.map((s) => s.line), ...MOODS.map((m) => tipOf(m[0]))].join(' ');
  assert.doesNotMatch(all, /투자|주식|복권|로또|당첨|횡재|대출|소송|재판|질병|치료|임신|태몽|죽음|사고가|병원|약을/);
});
