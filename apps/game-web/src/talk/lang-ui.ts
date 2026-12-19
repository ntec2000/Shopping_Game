import { h } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { isLang, lang, LANGS, setLang } from './i18n/index.ts';

export function openLang() {
  const pick = h('select', { class: 'inp', 'aria-label': 'Language' }, ...LANGS.map((l) => h('option', { value: l.code, lang: l.code === 'zhTW' ? 'zh-TW' : l.code }, l.name)));
  pick.value = lang();
  pick.addEventListener('change', () => { if (isLang(pick.value)) void setLang(pick.value).then(() => location.reload()); });
  openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '언어'), pick, h('p', { class: 'muted' }, '쇼핑·게임 화면과 약관은 한국어로 보여요. 아직 번역하지 않은 문구는 영어로 보여요.')), { label: '언어' });
}
