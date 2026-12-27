import { createHash } from 'node:crypto';

/** Git의 Windows 줄바꿈 변환만으로 게임 캐시 버전이 달라지지 않게 한다. */
export const gameVersion = (html, image) => createHash('sha256')
  .update(html.toString().replaceAll('\r\n', '\n')).update(image).digest('hex').slice(0, 8);
