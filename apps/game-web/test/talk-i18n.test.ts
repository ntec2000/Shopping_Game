import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGS, pickLang, setLang, t, errorText, typing, listTime, dayDivider } from '../src/talk/i18n/index.ts';
import { ko } from '../src/talk/i18n/ko.ts';
import { kitError } from '../src/talk/kit/errors.ts';

const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('모든 언어가 모든 문구를 같은 자리표시와 함께 가진다', async () => {
  for (const { code } of LANGS) {
    if (code === 'ko') continue;
    const mod = await import(`../src/talk/i18n/${code}.ts`);
    const d = mod[code] as Record<string, string>;
    for (const k of Object.keys(ko) as (keyof typeof ko)[]) {
      assert.ok(typeof d[k] === 'string' && d[k].trim(), `${code} ${k} 빠짐`);
      assert.equal(holes(d[k]), holes(ko[k]), `${code} ${k} 자리표시 다름`);
    }
    assert.equal(Object.keys(d).length, Object.keys(ko).length, `${code} 남는 키`);
  }
});

test('기기 언어 고르기', () => {
  assert.equal(pickLang(['zh-TW']), 'zhTW'); assert.equal(pickLang(['zh-Hant-HK']), 'zhTW'); assert.equal(pickLang(['zh-CN']), 'zh');
  assert.equal(pickLang(['tl-PH']), 'fil'); assert.equal(pickLang(['sv-SE', 'vi-VN']), 'vi'); assert.equal(pickLang(['sv']), 'en'); assert.equal(pickLang([]), 'ko');
});

test('문구·오류·날짜가 고른 언어로', async () => {
  await setLang('en');
  assert.equal(t('friends.all', { n: 1200 }), 'Friends 1,200');
  assert.equal(errorText(kitError('limit', '사진은 10장까지예요', { n: 10 })), 'Up to 10 allowed');
  assert.equal(errorText(new Error('P2P_TIMEOUT')), 'No response, sending via server');
  assert.equal(typing(['Mina', 'Jun', 'Ari']), 'Mina and 2 others are typing');
  const ts = Date.UTC(2026, 11, 18, 3);
  assert.match(dayDivider(ts), /December 18, 2026/);
  assert.equal(listTime(ts - 2 * 86_400_000 * 400, ts).includes('2024'), true);
  await setLang('ja');
  assert.equal(t('msg.nudge', { a: 'A', b: 'B' }), 'AさんがBさんをつつきました');
  await setLang('ko');
  assert.equal(errorText(kitError('limit', '사진은 10장까지예요', { n: 10 })), '사진은 10장까지예요');
  assert.equal(t('time.min', { n: 5 }), '5분 전');
});

test('화면 글 바꾸기: 정확한 문구·숫자 자리·이어 붙인 글만 바꾸고, 사람이 쓴 글과 모르는 글은 그대로', async () => {
  const { screenText } = await import('../src/talk/i18n/screens.ts'), { screensEn } = await import('../src/talk/i18n/screens-en.ts');
  const { en } = await import('../src/talk/i18n/en.ts'), { ja } = await import('../src/talk/i18n/ja.ts');
  for (const [k, v] of Object.entries(screensEn)) assert.equal(holes(v), holes(k), k);
  const { shopJa } = await import('../src/talk/i18n/shop-ja.ts');
  const f = screenText(en, screensEn), j = screenText(ja, shopJa);
  assert.equal(f('친구 3'), 'Friends 3'); assert.equal(f('참여 12명'), '12 members'); assert.equal(f('오늘 목표'), '오늘 목표');
  assert.equal(f('카카오 로그인 · 준비 중'), 'Log in with Kakao · Coming soon'); assert.equal(f('5.0MB · 내려받기'), '5.0MB · Download');
  assert.equal(f('민수네 떡집'), '민수네 떡집'); assert.equal(f('Hello'), 'Hello');
  assert.equal(j('보내기'), ja['msg.send']); assert.equal(j('대화 폴더별 보기'), shopJa['대화 폴더별 보기']);
});

test('쇼핑·게임 화면 글: 다섯 언어가 같은 글을 같은 자리표시로 가지고, 한글이 남지 않는다', async () => {
  const { screensEn } = await import('../src/talk/i18n/screens-en.ts'), { shopEn } = await import('../src/talk/i18n/shop-en.ts'), { shopJa } = await import('../src/talk/i18n/shop-ja.ts');
  const { shopZh } = await import('../src/talk/i18n/shop-zh.ts'), { shopVi } = await import('../src/talk/i18n/shop-vi.ts'), { shopFil } = await import('../src/talk/i18n/shop-fil.ts');
  const keys = Object.keys({ ...shopEn, ...screensEn });
  for (const [code, d] of Object.entries<Record<string, string>>({ en: { ...shopEn, ...screensEn }, ja: shopJa, zh: shopZh, vi: shopVi, fil: shopFil })) for (const k of keys) {
    assert.ok(d[k]?.trim(), `${code} 빠짐: ${k}`); assert.equal(holes(d[k]!), holes(k), `${code} 자리표시: ${k}`);
    assert.ok(!/[가-힣]/.test(d[k]!) || /한글|훈민|초성|자음|모음|ㄱ/.test(k), `${code} 한글 남음: ${k} → ${d[k]}`);
  }
});
