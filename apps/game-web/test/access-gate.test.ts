import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsLogin } from '../src/ui/access-gate.ts';

test('쇼핑·게임·혜택 화면은 로그인해야 보인다', () => {
  for (const path of ['', '#/', '#/play', '#/game/123', '#/store/123', '#/arcade/example', '#/wallet', '#/exchange?store=1', '#/trivia', '#/videos', '#/me', '#/menu', '#/talkx', '#/off', '#/talk/unknown', '#/friends/unknown', '#/unknown']) assert.equal(needsLogin(path), true, path);
});
test('톡과 회사 안내는 로그인 전에도 열린다', () => {
  for (const path of ['#/talk', '#/talk/r/abc', '#/talk?x=1', '#/friends', '#/ad-info']) assert.equal(needsLogin(path), false, path);
});
