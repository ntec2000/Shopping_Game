// 한 줄 공지(긴급 공지·소식): 홍보 문구(promo.ts) 바로 아래 얇은 줄. 화면을 옮겨도 같은 줄을 다시 쓰므로 새로 불러오지 않는다.
// 관리자가 '한 줄 공지' 기능을 끄거나 공지가 없으면 자리도 차지하지 않는다.
import { api } from '../api/index.ts';
import { mountTicker } from '../news/ticker.ts';
import { h } from './dom.ts';

export const newsBar = h('div', { class: 'newsbar' });
mountTicker(newsBar, { load: () => api.news() });
