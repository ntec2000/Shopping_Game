import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles.css';
import { renderShell, type Page } from './ui/shell.ts';
import { homePage } from './pages/home.ts';
import { gameListPage } from './pages/game-list.ts';
import { gamePlayPage } from './pages/game-play.ts';
import { videosPage } from './pages/videos.ts';
import { historyPage } from './pages/history.ts';
import { exchangePage } from './pages/exchange.ts';

const root = document.getElementById('app')!;
let current: Page | null = null;

function resolve(hash: string): [string, Page] {
  const route = hash || '#/';
  const m = /^#\/game\/([\w-]{1,64})$/.exec(route);
  if (m) return [route, gamePlayPage(m[1]!)];
  switch (route) {
    case '#/game': return [route, gameListPage()];
    case '#/videos': return [route, videosPage()];
    case '#/history': return [route, historyPage()];
    case '#/exchange': return [route, exchangePage()];
    default: return ['#/', homePage()];
  }
}

function navigate() {
  current?.dispose?.();
  const [route, page] = resolve(location.hash);
  current = page;
  renderShell(root, page, route);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', navigate);
navigate();
