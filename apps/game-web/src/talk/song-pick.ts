/** 프로필 음악 고르기: 분류, 찾기, 즐겨찾기, 미리 듣기. 곡마다 만든 사람과 라이선스를 보여 준다 */
import './profile-home.css';
import { h, raw, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { now, play, stop } from '../ui/music.ts';
import { licName, licUrl, SONGS } from '../ui/songs.ts';

const FAV = 'kkb-song-fav';
const favs = (): string[] => { try { const v = JSON.parse(localStorage.getItem(FAV) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; } };

export function pickSong(cur: string | undefined, done: (id: string | null) => void) {
  const all = Object.entries(SONGS).map(([id, s]) => ({ id, n: s.n, cat: s.cat, sub: `${s.by} · ${licName(s)}`, src: s.src }));
  const cats = ['즐겨찾기', ...new Set(all.map((x) => x.cat))];
  let cat = cats[1]!, fav = favs();
  const q = h('input', { class: 'inp', type: 'search', placeholder: '곡 이름이나 만든 사람', 'aria-label': '음악 찾기' }), tabs = h('div', { class: 'k-chips song-cats', role: 'radiogroup', 'aria-label': '분류' }), list = h('ul', { class: 'song-list' });
  const draw = () => {
    const v = q.value.trim().toLowerCase();
    set(tabs, ...cats.map((c) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(c === cat && !v), onclick: () => { cat = c; q.value = ''; draw(); } }, c)));
    const rows = all.filter((x) => v ? (x.n + x.sub).toLowerCase().includes(v) : cat === '즐겨찾기' ? fav.includes(x.id) : x.cat === cat);
    set(list, ...rows.map((x) => h('li', { class: x.id === cur ? 'is-now' : undefined },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': `${x.n} 미리 듣기`, 'aria-pressed': String(now() === x.id), onclick: () => { if (now() === x.id) stop(); else void play(x.id).catch(() => toast('이 브라우저에서는 소리를 낼 수 없어요.', 'err')); setTimeout(draw, 300); } }, now() === x.id ? '■' : '▶'),
      h('span', { class: 'song-list__t' }, h('b', {}, x.n), h('small', {}, x.sub, ...(x.src ? [' · ', h('a', { href: x.src, target: '_blank', rel: 'noopener noreferrer' }, '출처')] : []))),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': `${x.n} 즐겨찾기`, 'aria-pressed': String(fav.includes(x.id)), onclick: () => { fav = fav.includes(x.id) ? fav.filter((y) => y !== x.id) : [...fav, x.id]; try { localStorage.setItem(FAV, JSON.stringify(fav)); } catch { /* 이번만 */ } draw(); } }, fav.includes(x.id) ? '★' : '☆'),
      h('button', { class: 'btn btn--sm', type: 'button', onclick: () => { stop(); m.close(); done(x.id); } }, '고르기'))),
      rows.length ? null : h('li', { class: 'muted' }, cat === '즐겨찾기' && !v ? '☆를 누르면 여기에 모여요.' : '찾는 곡이 없어요.'));
  };
  q.addEventListener('input', draw);
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '프로필 음악'), q, tabs, list, h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => { stop(); m.close(); done(null); } }, '음악 없애기')), { label: '프로필 음악', onClose: () => { if (now()) stop(); } }); // 닫으면 미리 듣기를 멈춘다
  draw();
}

/** 설정 > 앱 관리 > 그림·음악 출처: 가져다 쓴 그림과 음악의 만든 사람과 라이선스 */
/** 앱에 든 공개 소프트웨어와 글꼴. 원문은 public/oss (XAMPP의 Apache가 /licenses를 자기 폴더로 돌려 막으므로 그 이름은 쓰지 않는다) */
export const LICENSES: readonly [string, string][] = [['Pretendard (OFL 1.1)', 'pretendard'], ['Lucide (ISC)', 'lucide'], ['three.js (MIT)', 'three'], ['Phaser (MIT)', 'phaser-MIT'], ['cannon-es (MIT)', 'cannon-es'], ['chess.js (BSD-2-Clause)', 'chess.js'], ['Apache ECharts (Apache-2.0)', 'echarts'], ['matrix-sdk-crypto-wasm (Apache-2.0)', 'matrix-sdk-crypto-wasm'],
  ['DiceBear (MIT, CC0)', 'dicebear'], ['QR Code Generator (MIT)', 'qrcode-generator'], ['korean-lunar-calendar (MIT)', 'korean-lunar-calendar'], ['Fluent Emoji Animated (MIT)', 'fluent-emoji-animated'], ['Kenney (CC0)', 'kenney-3d']];
/** 멤버십 카드, 유리와 벤토 위젯, 어두운 테마를 만들 때 구성을 참고한 파일. 파일이나 그림은 옮기지 않았다(docs/자료_출처.md) */
const DESIGNS: readonly [string, string][] = [['Rewards & Loyalty Points App UI | Pika', '1710312442142643390'], ['Loyalty Programs UI Kit', '1162414825186962172'], ['Spindle & Co Ecommerce Loyalty Program', '1499731349295698508'], ['Loyalty Kit - Free', '1322561827767522207'], ['LUMEN Minimalist E-Commerce UI Kit', '1681687170182582443'], ['Luxury Dark E-commerce UI Kit (Hero)', '1561745020867016714'], ['Dark Mode Design System Free Preview', '1686100941205779015'], ['Social Media App Glassmorphism UI', '1631772151867824195'], ['Minimalist Interface with Glassmorphism', '1642934617405896119'], ['Bento Widget Templates', '1211353149077070779'], ['Bento UI Kit', '1639503244259822935']];
export async function openCredits() {
  const link = (t: string, href: string) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, t);
  const bg = await fetch('./bg-photos/credits.json').then((r) => r.json() as Promise<{ title: string; by: string; license: string; page: string }[]>).catch(() => []);
  const sec = (title: string, ...rows: (string | Node)[][]) => h('section', {}, h('h3', {}, title), h('ul', { class: 'credit-list' }, ...rows.map((r) => h('li', {}, ...r))));
  openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '그림·음악 출처'),
    sec('움직이는 이모지', ['Microsoft Fluent Emoji Animated · MIT License · ', link('GitHub', 'https://github.com/microsoft/fluentui-emoji-animated')]),
    sec('그림 스타일 아바타', ['DiceBear (코드 MIT) · ', link('dicebear.com', 'https://www.dicebear.com')], ['Notionists (Zoish), Lorelei (Lisa Wischofsky), Open Peeps (Pablo Stanley), Pixel Art·Thumbs (DiceBear) · CC0 1.0']),
    sec('내 아바타 (3D, 2D, 실사)', ['3D: VRoid Project 견본 모델 8개를 다듬어 씀 · CC0 1.0 · ', link('원본', 'https://github.com/madjin/vrm-samples/tree/e16eb187100149a315ad92c3c9968f1d5baa6c7d/vroid/beta'), ' · ', link('이용 조건', 'https://vroid.pixiv.help/hc/en-us/articles/4402614652569')], ['2D: Lorelei (Lisa Wischofsky) · CC0 1.0 · ', link('출처', 'https://www.dicebear.com/styles/lorelei/')], ['실사: FLUX.2 [klein] 4B 그림 모델로 만든 가상 인물 · Apache License 2.0 · ', link('원본', 'https://huggingface.co/black-forest-labs/FLUX.2-klein-4B')], ['three.js · MIT License']),
    sec('서버에서 쓰는 공개 소프트웨어', ['패스키 서명 확인: passkeys-php v2.0.1 (Lukas Buchs, Report URI) · MIT License · ', link('GitHub', 'https://github.com/report-uri/passkeys-php')]),
    h('section', {}, h('h3', {}, '공개 소프트웨어 허락 글'), h('p', { class: 'muted' }, ...LICENSES.flatMap(([n, f], i) => [raw(i ? ' · ' : ''), link(n, `./oss/${f}.txt`)]))),
    sec('화면 구성을 참고한 디자인 (CC BY 4.0, 색과 배치를 새로 그림)', ...DESIGNS.map(([n, id]) => [`${n} · `, link('Figma', `https://www.figma.com/community/file/${id}`)])),
    sec('게임 효과음', ['Kenney · CC0 1.0 · ', link('kenney.nl', 'https://kenney.nl')]),
    sec('배경 사진', ...bg.map((x) => [`${x.title || '제목 없음'} · ${x.by || '작가 미상'} · ${x.license === 'pdm' ? '퍼블릭 도메인' : x.license === 'cc0' ? 'CC0' : x.license} · `, link('원본', x.page)])),
    sec('음악 (앞부분 90초 안팎으로 다듬고 소리 크기를 맞췄어요)', ...Object.values(SONGS).map((s) => [`${s.n} · ${s.by} · `, link(licName(s), licUrl(s)), ' · ', link('출처', s.src), ` · ${s.at} 받음`]))), { label: '그림·음악 출처' });
}
