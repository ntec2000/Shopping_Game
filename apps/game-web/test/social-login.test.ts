import { test } from 'node:test';
import assert from 'node:assert/strict';
import { takeSocialToken } from '../src/talk/social-login.ts';

function store(initial: string | null): Storage {
  const m = new Map<string, string>(); if (initial) m.set('kkb-sso-state', initial);
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
test('간편 로그인은 같은 탭의 상태를 확인하고 토큰을 주소에서 지운다', () => {
  const s = store('state1'); let cleaned = '';
  const token = takeSocialToken(new URL('https://example.com/app/?kkb_sso=state1&loginToken=secret#/talk'), s, (v) => { cleaned = v; });
  assert.equal(token, 'secret'); assert.equal(cleaned, '/app/#/talk'); assert.equal(s.length, 0);
});
test('다른 탭이나 변조된 로그인 요청을 거절하고 주소는 정리한다', () => {
  const s = store('expected'); let cleaned = '';
  assert.throws(() => takeSocialToken(new URL('https://example.com/?kkb_sso=wrong&loginToken=secret'), s, (v) => { cleaned = v; }));
  assert.equal(cleaned, '/'); assert.equal(s.length, 0);
});
