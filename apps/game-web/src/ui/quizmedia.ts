import { h, raw, tr } from './dom.ts';

/** 퀴즈 그림: person:Q123 (위키미디어 공용 인물 사진, 출처 표시) · flag:kr (국기, flag-icons MIT) · hanja:立春 (큰 한자) · scene:🗼:fr (그림 카드 + 국기) */
export function quizMedia(media: string): HTMLElement | null {
  const [kind, a = '', b] = media.split(':');
  const flag = (cc: string, cls: string) => /^[a-z]{2}(-[a-z]+)?$/.test(cc) ? h('img', { class: cls, src: `./flags/${cc}.svg`, alt: '', loading: 'lazy', decoding: 'async' }) : null;
  if (kind === 'flag') return h('figure', { class: 'qmedia qmedia--flag' }, flag(a, 'qmedia__flag'));
  if (kind === 'hanja') return h('figure', { class: 'qmedia qmedia--hanja', lang: 'zh-Hant' }, a);
  if (kind === 'person' && /^Q\d{1,12}$/.test(a)) {
    const credit = h('figcaption', { class: 'qmedia__credit' });
    void personCredit(a).then((c) => { if (c) credit.replaceChildren(h('a', { href: c[2], target: '_blank', rel: 'noopener noreferrer' }, raw(tr(`사진: ${c[0]} · ${c[1]} · 위키미디어 공용`)))); });
    return h('figure', { class: 'qmedia qmedia--person' }, h('img', { class: 'qmedia__person', src: `./people/${a}.webp`, alt: '인물 사진', width: 180, height: 240, decoding: 'async' }), credit);
  }
  if (kind === 'scene') return h('figure', { class: 'qmedia qmedia--scene', 'aria-hidden': 'true' }, h('span', { class: 'qmedia__emoji' }, a), b ? flag(b, 'qmedia__mini') : null);
  return null;
}

/** 인물 사진 출처 (작가·라이선스·원본 주소), public/people/credits.json */
let credits: Promise<Record<string, [string, string, string]>> | null = null;
export function personCredit(id: string) {
  credits ??= fetch('./people/credits.json').then((r) => r.json()).catch(() => ({}));
  return credits.then((c) => c[id] ?? null);
}
