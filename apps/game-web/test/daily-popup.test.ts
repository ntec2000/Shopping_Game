import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldShowDailyPopup } from '../src/ui/daily-popup.ts';

test('저장소 차단 시 자동 팝업을 생략하고 홈 표시를 막지 않는다', () => {
  assert.equal(shouldShowDailyPopup(() => { throw new Error('blocked'); }, '2026-12-19'), false);
  assert.equal(shouldShowDailyPopup(() => '2026-12-19', '2026-12-19'), false);
  assert.equal(shouldShowDailyPopup(() => null, '2026-12-19'), true);
});
