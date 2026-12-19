/** 언어 고르기. 회사 홈페이지(pathfinderlabs.kr)와 같은 지구본 버튼과 여섯 언어, 그 아래 톡이 지원하는 나머지 언어 */
import { h } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { lang, LANGS, savedLang, setLang, TAG, type Lang } from './i18n/index.ts';

const MAIN: [Lang, string][] = [['ko', '🇰🇷'], ['en', '🇺🇸'], ['ja', '🇯🇵'], ['zh', '🇨🇳'], ['vi', '🇻🇳'], ['fil', '🇵🇭']];

export function openLang() {
  const saved = savedLang();
  const choose = (to: Lang | 'auto') => void setLang(to).then(() => location.reload(), () => { note.textContent = '언어를 불러오지 못했어요. 인터넷 연결을 확인해 주세요. / Could not load the language.'; });
  const row = (to: Lang | 'auto', flag: string, name: string) => h('button', { class: 'lang-opt', type: 'button', lang: to === 'auto' ? undefined : TAG[to], 'aria-pressed': String(saved === to), onclick: () => choose(to) },
    h('span', { 'aria-hidden': 'true' }, flag), name);
  const name = (c: Lang) => LANGS.find((l) => l.code === c)!.name;
  const note = h('p', { class: 'muted', role: 'status' }, '매장과 다른 사람이 쓴 글은 번역하지 않아요.');
  openModal(h('div', { class: 'sheet lang-sheet' }, h('h2', {}, '언어'),
    row('auto', '📱', '휴대폰 설정 언어'),
    h('div', { class: 'lang-grid' }, ...MAIN.map(([c, f]) => row(c, f, name(c)))),
    h('details', { open: !MAIN.some(([c]) => c === lang()) }, h('summary', {}, '다른 언어'), h('p', { class: 'muted' }, '쇼핑과 게임 화면은 영어로 보여요.'),
      h('div', { class: 'lang-grid' }, ...LANGS.filter((l) => !MAIN.some(([c]) => c === l.code)).map((l) => row(l.code, '🌐', l.name)))),
    note), { label: '언어' });
}
