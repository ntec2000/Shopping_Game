import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ssoProviders, ssoRedirect, takeLoginToken, tokenLogin, pinOk, sealWithPin, openWithPin, addPasskey, openWithPasskey,
  qrOffer, readQr, qrApprove, qrReceive } from '../src/talk/kit/login.ts';

const S = { userId: '@minsu:talk.test', deviceId: 'DEV1', accessToken: 'syt_secret', homeserver: 'https://talk.test' };

test('소셜 로그인 목록·주소·토큰', () => {
  const idps = ssoProviders({ flows: [{ type: 'm.login.password' }, { type: 'm.login.sso', identity_providers: [{ id: 'oidc-kakao', name: '카카오' }, { id: 'bad id!', name: 'x' }] }] });
  assert.deepEqual(idps.map((p) => p.id), ['oidc-kakao']);
  const u = ssoRedirect('https://talk.test/x', 'oidc-kakao', 'https://kkakkabatalk.com/#/login', ['https://kkakkabatalk.com']);
  assert.equal(u, 'https://talk.test/_matrix/client/v3/login/sso/redirect/oidc-kakao?redirectUrl=https%3A%2F%2Fkkakkabatalk.com%2F%23%2Flogin');
  assert.throws(() => ssoRedirect('https://talk.test', 'oidc-kakao', 'https://evil.example/', ['https://kkakkabatalk.com']));
  const t = takeLoginToken('https://kkakkabatalk.com/?loginToken=abcDEF123456&x=1#/login');
  assert.equal(t.token, 'abcDEF123456'); assert.equal(t.clean, 'https://kkakkabatalk.com/?x=1#/login');
  assert.equal(takeLoginToken('https://a.b/?loginToken=<script>').token, null);
  assert.equal(tokenLogin('abc').type, 'm.login.token');
});

test('PIN으로 열기: 맞으면 열리고, 틀리면 잠기고, 10번이면 지운다', async () => {
  assert.equal(pinOk('123456'), false); assert.equal(pinOk('111111'), false); assert.equal(pinOk('975310'), true); assert.equal(pinOk('12345'), false);
  await assert.rejects(sealWithPin(S, '000000', 1000));
  let v = await sealWithPin(S, '975310', 1000);
  assert.ok(!JSON.stringify(v).includes('syt_secret'));
  const ok = await openWithPin(v, '975310', 0);
  assert.deepEqual(ok.session, S);
  let now = 0;
  for (let i = 1; i <= 5; i++) { const r = await openWithPin(v, '111222', now); v = r.vault; }
  assert.ok(v.lockedUntil > 0);
  const locked = await openWithPin(v, '975310', now);
  assert.equal(locked.session, null); assert.ok(locked.waitMs > 0);
  let wipe = false;
  for (let i = 6; i <= 10; i++) { now = v.lockedUntil; const r = await openWithPin(v, '111222', now); v = r.vault; wipe = r.wipe; }
  assert.equal(wipe, true);
});

test('지문·얼굴(패스키 PRF)로 열기', async () => {
  const v = await sealWithPin(S, '975310', 1000);
  const prf = crypto.getRandomValues(new Uint8Array(32)).buffer;
  const v2 = await addPasskey(v, S, new Uint8Array([1, 2, 3]).buffer, prf);
  assert.deepEqual(await openWithPasskey(v2, prf), S);
  assert.equal(await openWithPasskey(v2, crypto.getRandomValues(new Uint8Array(32)).buffer), null);
  assert.equal(await openWithPasskey(v, prf), null);
});

test('QR로 PC 로그인: 같은 확인 숫자, 다른 PC는 못 연다', async () => {
  const pc = await qrOffer();
  assert.ok(readQr(pc.qr)); assert.equal(readQr('https://evil'), null);
  const phone = await qrApprove(pc.qr, 'login_token_123', S.userId);
  const got = await qrReceive(pc.rid, pc.privateKey, phone.box);
  assert.deepEqual([got.token, got.userId, got.check], ['login_token_123', S.userId, phone.check]);
  assert.match(phone.check, /^\d{2}$/);
  const other = await qrOffer();
  await assert.rejects(qrReceive(pc.rid, other.privateKey, phone.box));
  await assert.rejects(qrReceive(other.rid, pc.privateKey, phone.box));
});
