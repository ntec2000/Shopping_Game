import type { RatePicker } from './types.ts';

/**
 * Web Crypto(CSPRNG) 기반 할인율 추출기. Node 20+와 브라우저 모두 globalThis.crypto 사용.
 * 거부 샘플링으로 1~100 균등 분포를 보장한다 (modulo bias 없음).
 */
export function cryptoRatePicker(): RatePicker {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / 100) * 100;
  return () => {
    for (;;) {
      globalThis.crypto.getRandomValues(buf);
      const v = buf[0]!;
      if (v < limit) return (v % 100) + 1;
    }
  };
}

/** 테스트·시뮬레이션 전용 시드 PRNG (mulberry32). 운영 난수로 쓰지 말 것. */
export function seededRatePicker(seed: number): RatePicker {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return Math.floor(r * 100) + 1;
  };
}

/** 고정 시퀀스 추출기 (테스트용). 시퀀스가 끝나면 오류. */
export function sequenceRatePicker(seq: readonly number[]): RatePicker {
  let i = 0;
  return () => {
    if (i >= seq.length) throw new Error('rate sequence exhausted');
    return seq[i++]!;
  };
}
