import { h } from './dom.ts';

/** 퀴즈 그림: flag:kr (국기, flag-icons MIT) · hanja:立春 (큰 한자) · scene:🗼:fr (그림 카드 + 국기) */
export function quizMedia(media: string): HTMLElement | null {
  const [kind, a = '', b] = media.split(':');
  const flag = (cc: string, cls: string) => /^[a-z]{2}(-[a-z]+)?$/.test(cc) ? h('img', { class: cls, src: `./flags/${cc}.svg`, alt: '', loading: 'lazy', decoding: 'async' }) : null;
  if (kind === 'flag') return h('figure', { class: 'qmedia qmedia--flag' }, flag(a, 'qmedia__flag'));
  if (kind === 'hanja') return h('figure', { class: 'qmedia qmedia--hanja', lang: 'zh-Hant' }, a);
  if (kind === 'scene') return h('figure', { class: 'qmedia qmedia--scene', 'aria-hidden': 'true' }, h('span', { class: 'qmedia__emoji' }, a), b ? flag(b, 'qmedia__mini') : null);
  return null;
}
