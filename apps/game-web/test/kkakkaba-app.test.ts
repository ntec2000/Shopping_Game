import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appHref, STORE } from '../src/ui/kkakkaba-app.ts';
test('까까바 앱 받기: 플레이스토어까지 추천 번호가 실린다', () => {
  const u = new URL(STORE); assert.equal(u.searchParams.get('id'), 'com.pathfinder.kkakkaba'); assert.equal(u.searchParams.get('referrer'), 'ref=CN86319');
  const i = appHref('Mozilla/5.0 (Linux; Android 16)', false); assert.ok(i.startsWith('intent://kkakkaba.com/invite?ref=CN86319#Intent;'));
  assert.equal(decodeURIComponent(/browser_fallback_url=([^;]+)/.exec(i)![1]!), STORE);
  assert.equal(appHref('Mozilla/5.0 (Linux; Android 16)', true), STORE); assert.equal(appHref('Mozilla/5.0 (iPhone)', false), STORE);
});
