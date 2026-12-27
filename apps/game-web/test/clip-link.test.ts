import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clipSrc, embedOf, ringOf, snsName } from '../src/talk/app/clip-link.ts';

test('SNS 영상: 유튜브와 틱톡만 앱 안에서, 나머지는 링크', () => {
  assert.equal(embedOf('https://www.youtube.com/watch?v=I7fpN-Fjt7E')?.src, 'https://www.youtube-nocookie.com/embed/I7fpN-Fjt7E?playsinline=1&rel=0');
  assert.equal(embedOf('https://youtu.be/I7fpN-Fjt7E')?.id, 'I7fpN-Fjt7E');
  assert.equal(embedOf('https://www.youtube.com/shorts/I7fpN-Fjt7E')?.tall, true);
  assert.equal(embedOf('https://www.tiktok.com/@kkakkaba_/video/7301234567890123456')?.src, 'https://www.tiktok.com/player/v1/7301234567890123456?rel=0');
  for (const u of ['https://www.youtube.com/watch?v="><b', 'https://youtube.com.evil.com/watch?v=I7fpN-Fjt7E', 'http://youtu.be/I7fpN-Fjt7E', 'https://www.instagram.com/reel/abc/', 'https://www.tiktok.com/@kkakkaba_', 'x']) assert.equal(embedOf(u), null, u);
  assert.equal(snsName('https://www.instagram.com/reel/abc/'), '인스타그램');
});
test('올린 영상 주소와 타이머', () => {
  assert.equal(clipSrc('/video_clips/a_1.mp4', true), '/api/v1/videos/file/a_1.mp4');
  assert.equal(clipSrc('/video_clips/a_1.mp4', false), '/video_clips/a_1.mp4');
  assert.deepEqual(ringOf(0, 32000), { left: 32, k: 0 });
  assert.equal(ringOf(31500, 32000).left, 1);
  assert.deepEqual(ringOf(33000, 32000), { left: 0, k: 1 });
  assert.equal(ringOf(0, 0).k, 0);
});
