/**
 * 다른 페이지에 넣는 한 줄 뉴스 (빌드 결과: news-ticker.js, 의존성 없음).
 *
 *   <div data-kg-news></div>
 *   <script src="https://kkakkaba.com/reward/news-ticker.js" defer></script>
 *
 * 선택 속성: data-api="/api" (뉴스 API 위치, 기본 /api), data-label="속보" (왼쪽 이름표),
 *   data-cat="entertainment" (한 분야만: general·economy·entertainment·sports·life·urgent), data-tabs (분야 탭 보이기)
 * 색은 CSS 변수로 바꿀 수 있다: --kg-news-bg, --kg-news-fg, --kg-news-tag-bg, --kg-news-tag-fg, --kg-news-urgent, --kg-news-h ...
 * 같은 사이트(kkakkaba.com)의 /api/v1/news 만 부르므로 CSP connect-src 'self' 그대로 쓸 수 있다.
 */
import { mountTicker, type NewsFeed } from './ticker.ts';

const script = document.currentScript as HTMLScriptElement | null;
const defaultApi = (script?.dataset.api ?? '/api').replace(/\/$/, '');

function load(api: string): (cat?: string) => Promise<NewsFeed> {
  return (cat) => fetch(`${api}/v1/news${cat ? `?cat=${encodeURIComponent(cat)}` : ''}`, { credentials: 'omit', headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
}

function mountAll() {
  for (const host of document.querySelectorAll<HTMLElement>('[data-kg-news]:not([data-kg-news-ready])')) {
    host.dataset.kgNewsReady = '1';
    mountTicker(host, { label: host.dataset.label || undefined, cat: host.dataset.cat || undefined, tabs: 'tabs' in host.dataset, load: load((host.dataset.api ?? defaultApi).replace(/\/$/, '')) });
  }
}

declare global { interface Window { KkbNewsTicker?: { mountAll: () => void } } }
window.KkbNewsTicker = { mountAll };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAll, { once: true });
else mountAll();
