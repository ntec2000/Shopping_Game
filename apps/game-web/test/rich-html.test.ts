import test from 'node:test';
import assert from 'node:assert/strict';
import { nodesToRich, richToHtml, type N } from '../src/ui/rich-html.ts';
import { readRich, richText } from '../src/ui/rich.ts';
import { ytIdOf } from '../src/talk/app/clip-link.ts';

/** 시험용 노드 */
const el = (name: string, at: Record<string, string>, ...kids: (N | string)[]): N => { const childNodes = kids.map((k) => typeof k === 'string' ? { nodeType: 3, nodeName: '#text', textContent: k, childNodes: [] } : k); return { nodeType: 1, nodeName: name.toUpperCase(), childNodes, get textContent() { return childNodes.map((c) => c.textContent).join(''); }, getAttribute: (k) => at[k] ?? null }; };
const ID = 'aaaaaaaaaaa';

test('유튜브: 주소와 퍼가기 코드에서 번호만, 다른 사이트와 속임 주소는 버린다', () => {
  for (const t of [`https://youtu.be/${ID}?si=x`, `https://www.youtube.com/watch?v=${ID}&t=3`, `https://m.youtube.com/shorts/${ID}`, `https://www.youtube.com/live/${ID}?feature=share`, `<iframe width="560" height="315" src="https://www.youtube.com/embed/${ID}?si=abc&amp;start=3" title="YouTube video player" allowfullscreen></iframe>`, `<iframe src='//www.youtube-nocookie.com/embed/${ID}'></iframe>`]) assert.equal(ytIdOf(t), ID, t);
  for (const t of [`https://evil.example/embed/${ID}`, `https://youtube.com.evil.example/embed/${ID}`, `https://youtube.com@evil.example/embed/${ID}`, `<iframe src="https://evil.example/?https://www.youtube.com/embed/${ID}"></iframe>`, `<iframe src="javascript:alert(1)"></iframe>`, `<script src="https://www.youtube.com/embed/${ID}"></script>`, 'https://www.youtube.com/@name', '안녕', `이 영상 https://youtu.be/${ID}`]) assert.equal(ytIdOf(t), '', t);
});
test('HTML: 허락한 꾸밈만 남기고 스크립트·이벤트·다른 iframe은 지운다', () => {
  const { rich, dropped } = nodesToRich(el('body', {}, el('script', {}, 'alert(1)'), el('h1', { onclick: 'x()' }, '제목'), el('p', { style: 'text-align:center' }, '가 ', el('strong', {}, '굵게'), el('span', { style: 'color: rgb(225, 29, 72); font-size: 18pt; background: url(https://x)' }, '빨강'), el('a', { href: 'javascript:alert(1)' }, '나쁨'), el('a', { href: 'https://example.com/a' }, '좋음')),
    el('iframe', { src: 'https://evil.example/' }), el('iframe', { src: `https://www.youtube.com/embed/${ID}` }), el('img', { src: 'https://example.com/a.png', onerror: 'x()' }), el('ul', {}, el('li', {}, '하나'), el('li', {}, '둘')), el('table', {}, el('tbody', {}, el('tr', {}, el('th', {}, '이름'), el('th', {}, '값')), el('tr', {}, el('td', {}, '가'), el('td', {}, '1'))))));
  assert.equal(dropped, 3); assert.deepEqual(rich.map((p) => p.kind), ['h', 'p', 'video', 'ul', 'ul', 'table']); assert.equal(rich[1]!.align, 'center');
  assert.deepEqual(rich[1]!.runs, [{ text: '가 ' }, { text: '굵게', bold: true }, { text: '빨강', size: 24, color: '#e11d48' }, { text: '나쁨' }, { text: '좋음', link: 'https://example.com/a' }]); assert.equal(rich[2]!.yt, ID); assert.deepEqual(rich[5]!.rows, [['이름', '값'], ['가', '1']]); assert.ok(!JSON.stringify(rich).includes('alert'));
});
test('HTML로 볼 때: 글자는 모두 바꿔 적고 유튜브는 공식 주소만', () => {
  const html = richToHtml(readRich([{ kind: 'h', runs: [{ text: '<img src=x onerror=alert(1)>' }] }, { kind: 'p', align: 'right', runs: [{ text: 'a&b', bold: true, fx: 'gold', link: 'https://example.com/?q="x' }] }, { kind: 'ul', runs: [{ text: '하나' }] }, { kind: 'ul', runs: [{ text: '둘' }] }, { kind: 'video', yt: ID, runs: [{ text: 'x' }] }]));
  assert.equal(html, `<h3>&lt;img src=x onerror=alert(1)&gt;</h3>\n<p style="text-align:right"><a href="https://example.com/?q=%22x"><b><span class="rich-fx-gold">a&amp;b</span></b></a></p>\n<ul>\n<li>하나</li>\n<li>둘</li>\n</ul>\n<iframe src="https://www.youtube-nocookie.com/embed/${ID}"></iframe>`);
});
test('꾸민 글: 영상은 번호가 맞을 때만, 효과는 정한 것만', () => {
  const ps = readRich([{ kind: 'video', yt: 'https://evil', runs: [{ text: 'x' }] }, { kind: 'video', yt: ID, runs: [{ text: 'y', fx: 'blink' }] }]); assert.deepEqual(ps, [{ align: 'left', kind: 'video', yt: ID, runs: [{ text: 'y' }] }]); assert.equal(richText(ps), 'y');
});
