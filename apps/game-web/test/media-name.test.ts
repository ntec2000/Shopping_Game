import test from 'node:test';
import assert from 'node:assert/strict';
import { isMedia, mediaName, shownName } from '../src/talk/media-name.ts';

test('파일 이름 규칙: 한국 시각, 번호, 확장자', () => {
  const at = Date.UTC(2026, 11, 23, 0, 33, 51); // 한국 09:33:51
  assert.equal(mediaName('video/mp4', at), '까까바톡_20261223_093351.mp4');
  assert.equal(mediaName('image/jpeg', at, 2), '까까바톡_20261223_093351_2.jpg');
  assert.equal(mediaName('audio/webm;codecs=opus', Date.UTC(2026, 11, 23, 15, 0, 0)), '까까바톡_20261224_000000.webm');
  assert.equal(isMedia('application/pdf'), false);
  assert.equal(shownName({ name: '계약서.pdf', type: 'application/pdf' }, at), '계약서.pdf');
  assert.equal(shownName({ name: 'gemini_generated_video_bdfca977.mp4', type: 'video/mp4' }, at), '까까바톡_20261223_093351.mp4');
});
