/** 설문: 질문 카드로 만들기, 한 질문씩 답하기, 막대 그래프로 보기. 게시판 글의 설문과 신청서(post-tools.ts), 앱 전체 설문(open-survey.ts)이 같이 쓴다 */
import '../survey.css';
import { fmtNum, h, raw, set, tr } from './dom.ts';
import { lucide } from './lucide.ts';
import { openModal } from './modal.ts';
import { push } from './turn.ts';
import { ASKS, asked, asksPrivate, onlyAsked, type AskRow, type Question } from '../talk/app/club3.ts';
import { actBtn } from '../talk/session.ts';

type Kind = 'one' | 'multi' | 'star' | 'scale' | 'text';
const KIND: Record<Kind, string> = { one: '하나 고르기', multi: '여러 개 고르기', star: '별점', scale: '점수', text: '글로 답하기' };
const upTo = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1));
const one = (q: string, ...options: string[]): Question => ({ q, options }), many = (q: string, ...options: string[]): Question => ({ q, options, kind: 'multi' }), star = (q: string): Question => ({ q, options: [], kind: 'star' });
const scale = (q: string, low: string, high: string, n = 5): Question => ({ q, options: upTo(n), kind: 'scale', ends: [low, high] }), words = (q: string): Question => ({ q, options: [], opt: true }), when = (x: Question, q: number, ...is: string[]): Question => ({ ...x, when: { q, is } });
/** 바로 쓰는 양식. 문구는 모두 직접 썼다. 개인정보를 묻는 질문은 넣지 않는다 */
export const FORMS: Record<string, { title: string; questions: Question[]; apply?: true }> = {
  food: { title: '음식 취향', questions: [many('좋아하는 음식을 모두 골라 주세요', '한식', '중식', '일식', '양식', '분식', '고기', '해산물', '채식'), scale('매운 음식은 어때요?', '못 먹어요', '아주 좋아해요'), one('둘 중 하나라면?', '짜장면', '짬뽕'), one('커피는?', '아이스', '따뜻하게', '안 마셔요'), words('못 먹는 음식이 있나요?')] },
  play: { title: '음악과 영화 취향', questions: [many('자주 듣는 음악은?', '발라드', '댄스', '트로트', '힙합', '팝', '클래식', '록'), many('좋아하는 영화는?', '액션', '코미디', '로맨스', '공포', '애니메이션', '다큐멘터리'), one('영화는 어디서 봐요?', '영화관', '집'), words('요즘 추천하고 싶은 작품은?')] },
  trip: { title: '여행 취향', questions: [one('더 가고 싶은 곳은?', '산', '바다', '도시', '시골'), one('여행 계획은?', '시간까지 정해요', '큰 틀만 정해요', '그때그때 정해요'), scale('걷는 여행은 어때요?', '쉬는 게 좋아요', '많이 걸어요'), many('여행에서 꼭 하고 싶은 것은?', '맛집', '사진', '쉬기', '체험', '쇼핑')] },
  meet: { title: '모임 뒤 의견', questions: [star('오늘 모임은 어땠나요?'), many('좋았던 점을 모두 골라 주세요', '사람', '장소', '음식', '진행', '시간'), one('다음에도 올 건가요?', '꼭 올게요', '시간이 되면 올게요', '아직 모르겠어요'), words('다음에 바라는 점')] },
  event: { title: '행사·강의 평가', questions: [scale('내용은 도움이 됐나요?', '아니에요', '많이 됐어요', 7), scale('설명은 이해하기 쉬웠나요?', '어려웠어요', '쉬웠어요', 7), one('길이는 어땠나요?', '짧았어요', '알맞았어요', '길었어요'), words('더 듣고 싶은 주제')] },
  shop: { title: '손님 만족도', questions: [star('물건이나 음식은 어땠나요?'), star('응대는 어땠나요?'), scale('가격은 어땠나요?', '비싸요', '알맞아요'), one('다시 오실 건가요?', '네', '아직 모르겠어요', '아니요'), when(many('어떤 점이 아쉬웠나요?', '맛이나 품질', '가격', '응대', '기다린 시간', '자리나 시설'), 3, '아직 모르겠어요', '아니요'), words('고쳤으면 하는 점')] },
  join: { title: '모임 참가 신청', apply: true, questions: [one('이 모임은 처음인가요?', '처음이에요', '와 본 적이 있어요'), when(one('어떻게 알게 됐나요?', '친구 소개', '앱에서 찾았어요', '지나가다 봤어요'), 0, '처음이에요'), many('나올 수 있는 때는?', '평일 낮', '평일 저녁', '토요일', '일요일'), words('하고 싶은 말')] },
  visit: { title: '행사·체험 신청', apply: true, questions: [one('나를 포함해 몇 명이 오나요?', '1명', '2명', '3명', '4명 이상'), one('아이와 함께 오나요?', '네', '아니요'), when(many('아이 나이대는?', '미취학', '초등학생', '중학생 이상'), 1, '네'), words('미리 알아야 할 점이 있나요?')] },
};

const kindOf = (q: Question): Kind => q.kind ?? (q.options.length ? 'one' : 'text');
interface Opt { t: string }
interface Card { q: string; kind: Kind; options: Opt[]; low: string; high: string; n: number; must: boolean; when: { card: Card; on: Set<Opt> } | null }
const NUM: Opt[] = upTo(7).map((t) => ({ t }));
/** 조건에 쓸 수 있는 보기. 글로 답하는 질문에는 없다 */
const choices = (c: Card) => c.kind === 'text' ? [] : c.kind === 'star' || c.kind === 'scale' ? NUM.slice(0, c.kind === 'star' ? 5 : c.n) : c.options;
/** 질문 카드로 설문 만들기. title: 양식을 고르면 제목이 빌 때만 채운다. ifs: 조건 질문을 쓸 수 있는지(앱 전체 설문은 서버가 알아야 한다), apply: 신청서 양식을 보인다 */
export function surveyMaker(title?: HTMLInputElement, { ifs = true, apply = false } = {}) {
  const blank = (): Card => ({ q: '', kind: 'one', options: [{ t: '' }, { t: '' }], low: '', high: '', n: 5, must: true, when: null });
  const from = (x: Question): Card => ({ ...blank(), q: x.q, kind: kindOf(x), options: x.kind === 'star' || x.kind === 'scale' || !x.options.length ? blank().options : x.options.map((t) => ({ t })), low: x.ends?.[0] ?? '', high: x.ends?.[1] ?? '', n: x.options.length === 7 ? 7 : 5, must: !x.opt });
  let cards = [blank()], paints: (() => void)[] = []; const list = h('ol', { class: 'su-cards' }), more = h('button', { type: 'button', class: 'btn btn--line btn--block', onclick: () => { cards.push(blank()); draw(); (list.lastElementChild?.querySelector('input'))?.focus(); } }, lucide('plus'), '질문 더하기');
  const text = (label: string, value: string, max: number, on: (v: string) => void) => h('input', { class: 'inp', maxlength: max, placeholder: label, 'aria-label': label, value, oninput: (e: Event) => { on((e.target as HTMLInputElement).value); for (const p of paints) p(); } });
  const tool = (icon: 'chevron-up' | 'chevron-down' | 'trash-2', label: string, off: boolean, go: () => void) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, disabled: off, onclick: () => { go(); draw(); } }, lucide(icon));
  const swap = (i: number, j: number) => { [cards[i], cards[j]] = [cards[j]!, cards[i]!]; };
  /** 옮기거나 지워서 맞지 않게 된 조건은 없앤다 */
  const tidy = () => cards.forEach((c, i) => { const w = c.when; if (!w) return; const at = cards.indexOf(w.card), ok = choices(w.card); if (at < 0 || at >= i || !ok.length) c.when = null; else for (const o of w.on) if (!ok.includes(o)) w.on.delete(o); });
  /** 앞 질문의 답에 따라 묻기. 앞 질문의 글을 고치면 여기 보이는 글도 같이 바뀐다 */
  function whenBox(c: Card, i: number) {
    const from = cards.slice(0, i).filter((x) => choices(x).length); if (!ifs || !from.length) return null;
    const el = h('div', { class: 'su-when' }), name = (x: Card) => `${cards.indexOf(x) + 1}. ${x.q.trim() || tr('아직 적지 않은 질문')}`;
    const paint = () => {
      const w = c.when; if (!w) { set(el, h('button', { type: 'button', class: 'su-add', onclick: () => { c.when = { card: from.at(-1)!, on: new Set() }; paint(); el.querySelector('select')?.focus(); } }, lucide('route'), '앞의 답에 따라 묻기')); return; }
      const pick = h('select', { class: 'inp', 'aria-label': '조건이 되는 질문', onchange: () => { c.when = { card: cards[Number(pick.value)]!, on: new Set() }; paint(); } }, ...from.map((x) => h('option', { value: String(cards.indexOf(x)), selected: x === w.card }, raw(name(x)))));
      set(el, h('div', { class: 'su-when__top' }, h('b', {}, '이렇게 답한 사람에게만 물어요'), h('button', { type: 'button', class: 'icon-btn', 'aria-label': '조건 지우기', onclick: () => { c.when = null; paint(); el.querySelector('button')?.focus(); } }, lucide('x'))), pick,
        h('div', { class: 'su-kinds', role: 'group', 'aria-label': '조건이 되는 답' }, ...choices(w.card).filter((o) => o.t.trim()).map((o) => { const b = h('button', { type: 'button', 'aria-pressed': String(w.on.has(o)), onclick: () => { if (!w.on.delete(o)) w.on.add(o); b.setAttribute('aria-pressed', String(w.on.has(o))); } }, w.card.kind === 'star' || w.card.kind === 'scale' ? `${o.t}점` : raw(o.t)); return b; })));
    };
    paint(); paints.push(() => { if (c.when) paint(); }); return el;
  }
  function draw() {
    more.hidden = cards.length >= ASKS; tidy(); paints = [];
    set(list, ...cards.map((c, i) => h('li', { class: 'su-card' }, h('div', { class: 'su-card__top' }, h('b', {}, `질문 ${i + 1}`), tool('chevron-up', '위로 옮기기', !i, () => swap(i, i - 1)), tool('chevron-down', '아래로 옮기기', i === cards.length - 1, () => swap(i, i + 1)), tool('trash-2', '질문 지우기', cards.length < 2, () => { cards.splice(i, 1); })),
      text('무엇을 물어볼까요?', c.q, 100, (v) => { c.q = v; }),
      h('div', { class: 'su-kinds', role: 'group', 'aria-label': '답하는 방법' }, ...(Object.keys(KIND) as Kind[]).map((k) => h('button', { type: 'button', 'aria-pressed': String(c.kind === k), onclick: () => { c.kind = k; draw(); } }, KIND[k]))),
      c.kind === 'one' || c.kind === 'multi' ? h('div', { class: 'su-opts' }, ...c.options.map((o, j) => h('div', {}, text(tr('보기 {0}').replace('{0}', String(j + 1)), o.t, 40, (v) => { o.t = v; }), c.options.length > 2 ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': '보기 지우기', onclick: () => { c.options.splice(j, 1); draw(); } }, lucide('x')) : null)),
        c.options.length < 10 ? h('button', { type: 'button', class: 'su-add', onclick: () => { c.options.push({ t: '' }); draw(); list.children[i]?.querySelector<HTMLInputElement>('.su-opts > div:last-of-type input')?.focus(); } }, lucide('plus'), '보기 더하기') : null) : null,
      c.kind === 'scale' ? h('div', { class: 'su-ends' }, h('div', { class: 'su-kinds', role: 'group', 'aria-label': '점수 칸 수' }, ...[5, 7].map((n) => h('button', { type: 'button', 'aria-pressed': String(c.n === n), onclick: () => { c.n = n; draw(); } }, `1~${n}점`))), text('1점의 뜻 (예: 별로예요)', c.low, 20, (v) => { c.low = v; }), text('가장 높은 점수의 뜻 (예: 아주 좋아요)', c.high, 20, (v) => { c.high = v; })) : null,
      h('label', { class: 'su-must' }, h('input', { type: 'checkbox', checked: c.must, onchange: (e: Event) => { c.must = (e.target as HTMLInputElement).checked; } }), '꼭 답해야 하는 질문'), whenBox(c, i))));
  }
  const use = (k: string) => { const f = FORMS[k]!, qs = ifs ? f.questions : f.questions.filter((q) => !q.when); cards = qs.map((q) => from({ ...q, q: tr(q.q), options: q.kind === 'scale' ? q.options : q.options.map((o) => tr(o)), ...(q.ends ? { ends: [tr(q.ends[0]), tr(q.ends[1])] as [string, string] } : {}) })); if (ifs) qs.forEach((q, i) => { if (q.when) { const card = cards[q.when.q]!, is = q.when.is.map((s) => tr(s)); cards[i]!.when = { card, on: new Set(choices(card).filter((o) => is.includes(o.t))) }; } }); if (title && !title.value.trim()) title.value = tr(f.title); draw(); };
  const wrote = () => cards.some((c) => c.q.trim());
  const forms = h('details', { class: 'su-forms' }, h('summary', {}, '양식에서 고르기'), h('div', { class: 'su-kinds' }, ...Object.entries(FORMS).filter(([, f]) => !!f.apply === apply).map(([k, f]) => h('button', { type: 'button', onclick: () => { if (wrote() && !confirm(tr('지금 쓴 질문을 이 양식으로 바꿀까요?'))) return; use(k); forms.open = false; } }, f.title))));
  draw();
  return { el: h('div', { class: 'su-make' }, forms, list, more), use, read(): Question[] {
    tidy(); return cards.map((c, i) => {
      const no = (m: string) => new Error(tr(m).replace('{0}', String(i + 1))), q = c.q.trim(), options = [...new Set(c.options.map((o) => o.t.trim()).filter(Boolean))], w = c.when, is = w ? [...new Set(choices(w.card).filter((o) => w.on.has(o)).map((o) => o.t.trim()).filter(Boolean))] : [];
      if (!q) throw no('질문 {0}의 내용을 적어 주세요.'); if (asksPrivate(q)) throw new Error('전화번호나 주소 같은 개인정보는 물을 수 없어요.');
      if ((c.kind === 'one' || c.kind === 'multi') && options.length < 2) throw no('질문 {0}에 서로 다른 보기를 2개 이상 넣어 주세요.');
      if (w && !is.length) throw no('질문 {0}의 조건에서 답을 골라 주세요.');
      if (options.some((o) => o.includes(' / '))) throw no('질문 {0}의 보기에서 빗금(/)을 빼 주세요.');
      return { q, options: c.kind === 'one' || c.kind === 'multi' ? options : c.kind === 'scale' ? upTo(c.n) : [], ...(c.kind === 'one' || c.kind === 'text' ? {} : { kind: c.kind }), ...(c.kind === 'scale' && (c.low.trim() || c.high.trim()) ? { ends: [c.low.trim(), c.high.trim()] as [string, string] } : {}), ...(c.must ? {} : { opt: true as const }), ...(w ? { when: { q: cards.indexOf(w.card), is } } : {}) };
    });
  } };
}

/** 한 질문씩 답하기. first: 답하기 전에 읽고 동의할 안내, send가 끝나면 닫힌다 */
export function surveyRun(x: { title: string; questions: readonly Question[]; had?: readonly string[] | null; first?: HTMLElement[]; label?: string; send: (answers: string[]) => Promise<unknown> }) {
  const said = x.questions.map((_, i) => x.had?.[i] ?? ''), total = x.questions.length; let at = x.first ? -1 : 0;
  const body = h('div', { class: 'su-page' }), bar = h('progress', { max: total, value: 0, 'aria-label': '설문 진행' }), step = h('small', { 'aria-live': 'polite' }), foot = h('div', { class: 'su-foot' }), agree = h('input', { type: 'checkbox' });
  const input = (q: Question, i: number) => {
    if (!q.options.length && q.kind !== 'star') { const t = h('textarea', { class: 'inp', rows: 4, maxlength: 200, 'aria-label': q.q, placeholder: '전화번호나 주소 같은 개인정보는 적지 마세요.', oninput: () => { said[i] = t.value; } }); t.value = said[i]!; return t; }
    const num = q.kind === 'star' || q.kind === 'scale', list = q.kind === 'star' ? upTo(5) : q.options, picked = () => q.kind === 'multi' ? said[i]!.split(' / ').filter(Boolean) : [said[i]!];
    const on = (o: string) => q.kind === 'star' ? Number(o) <= Number(said[i]) : picked().includes(o);
    const buttons = list.map((o) => h('button', { type: 'button', role: q.kind === 'multi' ? 'checkbox' : 'radio', ...(num ? { 'aria-label': `${o}점` } : {}), onclick: () => { said[i] = q.kind === 'multi' ? list.filter((k) => k === o ? !picked().includes(o) : picked().includes(k)).join(' / ') : said[i] === o ? '' : o; mark(); paint(); } }, q.kind === 'star' ? lucide('star') : q.kind === 'scale' ? raw(o) : h('span', {}, raw(o)), num ? null : lucide('check')));
    const mark = () => buttons.forEach((b, k) => { b.setAttribute('aria-checked', String(q.kind === 'multi' ? picked().includes(list[k]!) : said[i] === list[k])); b.classList.toggle('is-on', on(list[k]!)); }); mark();
    const group = h('div', { class: `su-pick su-pick--${q.kind ?? 'one'}`, role: q.kind === 'multi' ? 'group' : 'radiogroup', 'aria-label': q.q }, ...buttons); if (q.kind === 'scale') group.style.setProperty('--n', String(list.length));
    return q.ends ? h('div', {}, group, h('p', { class: 'su-low' }, h('span', {}, raw(q.ends[0])), h('span', {}, raw(q.ends[1])))) : group;
  };
  /** 묻지 않는 질문은 건너뛴 다음 자리. 앞의 답을 고칠 때마다 남은 질문 수와 단추 글이 달라진다 */
  const near = (step: 1 | -1) => { const on = asked(x.questions, said); let n = at + step; while (n >= 0 && n < total && !on[n]) n += step; return n; };
  function paint() {
    const on = asked(x.questions, said), many = on.filter(Boolean).length, now = at < 0 ? 0 : on.slice(0, at + 1).filter(Boolean).length, last = near(1) >= total;
    bar.max = many; bar.value = now; step.textContent = at < 0 ? '' : `${now}/${many}`;
    set(foot, at > (x.first ? -1 : 0) ? h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => go(near(-1)) }, '이전') : null, actBtn(!last ? at < 0 ? '시작하기' : '다음' : x.label ?? '답 보내기', '', async () => { check(); if (!last) { go(near(1)); return; } await x.send(onlyAsked(x.questions, said).map((s) => s.trim())); m.close(); }));
  }
  const go = (n: number) => { const by = n - at; at = n; push(body, () => { draw(); body.querySelector('h3')?.focus(); }, by); };
  const check = () => { if (at >= 0 && !x.questions[at]!.opt && !said[at]!.trim()) throw new Error('이 질문은 꼭 답해 주세요.'); if (at < 0 && !agree.checked) throw new Error('안내를 읽고 동의에 표시해 주세요.'); };
  function draw() {
    const q = x.questions[at];
    set(body, ...(q ? [h('h3', { tabindex: -1 }, raw(q.q)), h('small', {}, [q.kind === 'multi' ? tr('여러 개를 고를 수 있어요') : '', q.opt ? tr('건너뛰어도 돼요') : ''].filter(Boolean).join(' · ')), input(q, at)] : [...x.first!, h('label', { class: 'su-must' }, agree, '읽었고, 답하는 데 동의해요')])); paint();
  }
  const m = openModal(h('section', { class: 'sheet su-run' }, h('h2', {}, raw(x.title)), h('div', { class: 'su-step' }, bar, step), body, foot), { label: x.title }); draw();
}

/** 결과: 고르기는 가로 막대, 점수는 평균과 세로 막대, 글은 목록. 값은 늘 글자로도 보인다 */
export function surveyResult(rows: readonly AskRow[], total: number) {
  return h('div', { class: 'su-result' }, ...rows.map((r) => {
    const top = Math.max(0, ...r.counts.map((c) => c.n)), pc = (n: number) => r.n ? Math.round(n / r.n * 100) : 0, num = r.kind === 'star' || r.kind === 'scale';
    const size = (el: HTMLElement, side: 'width' | 'height', n: number) => { el.style[side] = `${top ? n / (num ? top : r.n) * 100 : 0}%`; return el; };
    return h('section', {}, h('h3', {}, raw(r.q)), h('small', {}, [`${fmtNum(r.n)}명이 답했어요`, r.when ? '앞의 답에 따라 일부에게만 물었어요' : r.n < total ? `${fmtNum(total - r.n)}명은 건너뛰었어요` : '', r.kind === 'multi' ? '여러 개를 고른 질문이에요' : ''].filter(Boolean).map((s) => tr(s)).join(' · ')),
      num ? h('p', { class: 'su-mean' }, h('strong', {}, r.n ? r.mean!.toFixed(1) : '-'), h('span', {}, `${r.counts.length}점 만점`)) : null,
      num ? h('div', { class: 'su-cols', role: 'list' }, ...r.counts.map((c) => h('div', { role: 'listitem', 'aria-label': `${c.text}점 ${c.n}명` }, h('b', { 'aria-hidden': 'true' }, String(c.n)), h('i', { 'aria-hidden': 'true' }, size(h('u', { class: c.n && c.n === top ? 'is-top' : undefined }), 'height', c.n)), h('small', { 'aria-hidden': 'true' }, c.text)))) : null,
      num && r.ends ? h('p', { class: 'su-low' }, h('span', {}, raw(r.ends[0])), h('span', {}, raw(r.ends[1]))) : null,
      !num && r.counts.length ? h('ul', { class: 'su-bars' }, ...r.counts.map((c) => h('li', {}, h('span', {}, raw(c.text)), h('b', {}, `${fmtNum(c.n)}명 · ${pc(c.n)}%`), h('i', { 'aria-hidden': 'true' }, size(h('u', { class: c.n && c.n === top ? 'is-top' : undefined }), 'width', c.n))))) : null,
      !r.counts.length ? r.texts.length ? h('ul', { class: 'su-said' }, ...r.texts.slice(0, 200).map((t) => h('li', {}, raw(t)))) : h('p', { class: 'muted' }, '아직 글로 쓴 답이 없어요.') : null);
  }));
}
/** 결과를 표로: 질문, 답, 사람 수, 비율. 고른 답은 센 수만, 글로 쓴 답은 이름 없이 한 줄씩 */
export function surveyTable(rows: readonly AskRow[], total: number): string[][] {
  return [['질문', '답', '사람 수', '비율'], ...rows.flatMap((r) => [
    [r.q, '답한 사람', String(r.n), total ? `${Math.round(r.n / total * 100)}%` : ''], ...(r.mean !== undefined && r.n ? [[r.q, '평균', r.mean.toFixed(1), '']] : []),
    ...r.counts.map((c) => [r.q, r.mean === undefined ? c.text : `${c.text}점`, String(c.n), r.n ? `${Math.round(c.n / r.n * 100)}%` : '']), ...r.texts.map((t) => [r.q, t, '', ''])])];
}
/** 엑셀에서 열리는 표 파일로 저장 */
export const saveTable = async (name: string, rows: string[][]) => {
  const [{ saveFile }, { csv }] = await Promise.all([import('./app-shell.ts'), import('../talk/app/own.ts')]), d = new Date();
  await saveFile(`${name.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 40)}-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.csv`, new Blob([csv(rows)], { type: 'text/csv' }));
};
