import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSocialProvider, takeSocialToken } from '../src/talk/social-login.ts';

function store(initial: string | null): Storage {
  const m = new Map<string, string>(); if (initial) m.set('kkb-sso-state', initial);
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
test('간편 로그인은 같은 탭의 상태를 확인하고 토큰을 주소에서 지운다', () => {
  const s = store('state1'); let cleaned = '';
  const token = takeSocialToken(new URL('https://example.com/app/?kkb_sso=state1&loginToken=secret#/talk'), () => s, (v) => { cleaned = v; });
  assert.equal(token, 'secret'); assert.equal(cleaned, '/app/#/talk'); assert.equal(s.length, 0);
});
test('다른 탭이나 변조된 로그인 요청을 거절하고 주소는 정리한다', () => {
  const s = store('expected'); let cleaned = '';
  assert.throws(() => takeSocialToken(new URL('https://example.com/?kkb_sso=wrong&loginToken=secret'), () => s, (v) => { cleaned = v; }));
  assert.equal(cleaned, '/'); assert.equal(s.length, 0);
});
test('저장소가 차단되면 토큰은 주소에서 지우고 상태 확인 실패로 거절한다', () => {
  let cleaned = '';
  assert.throws(() => takeSocialToken(new URL('https://example.com/?kkb_sso=state&loginToken=secret'), () => { throw new Error('blocked'); }, (v) => { cleaned = v; }), /저장소/);
  assert.equal(cleaned, '/');
});
test('콜백이 없으면 차단된 저장소에 접근하지 않는다', () => {
  assert.equal(takeSocialToken(new URL('https://example.com/'), () => { throw new Error('blocked'); }, () => {}), null);
});
test('Synapse oidc 접두사와 대소문자가 달라도 등록된 네 제공자를 찾는다', () => {
  for (const [id, name] of [['oidc-kakao', '카카오'], ['oidc-naver', '네이버'], ['oidc-email', '이메일'], ['oidc-google', 'Google']] as const) {
    const provider = { id: id.toUpperCase(), name: '외부 로그인' };
    assert.equal(findSocialProvider([provider], name)?.id, provider.id);
  }
  assert.equal(findSocialProvider([{ id: 'other', name: '다른 서비스' }], 'Google'), undefined);
});
test('앱 안 브라우저가 sessionStorage를 잃어도 10분 안의 기기 저장 값으로 확인한다', () => {
  const g = globalThis as { localStorage?: Storage }, before = g.localStorage;
  g.localStorage = store(null); g.localStorage.setItem('kkb-sso-state', JSON.stringify(['st9', Date.now()]));
  try {
    assert.equal(takeSocialToken(new URL('https://example.com/?kkb_sso=st9&loginToken=tok'), () => store(null), () => {}), 'tok');
    g.localStorage.setItem('kkb-sso-state', JSON.stringify(['st9', Date.now() - 700_000]));
    assert.throws(() => takeSocialToken(new URL('https://example.com/?kkb_sso=st9&loginToken=tok'), () => store(null), () => {}));
  } finally { g.localStorage = before; }
});
