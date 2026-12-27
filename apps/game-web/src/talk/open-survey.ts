/** 앱 전체 설문(#/survey): 주소를 받은 회원이 안내에 동의하고 이름 없이 답한다. 답은 가게 서버가 모아 세고, 글로 쓴 답은 만든 사람에게만 준다 (Surveys.php) */
import './plus-menu.css';
import { fmtNum, h, raw, set, toast, tr } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import { openModal } from '../ui/modal.ts';
import type { Page } from '../ui/shell.ts';
import { saveTable, surveyMaker, surveyResult, surveyRun, surveyTable } from '../ui/survey.ts';
import { api } from '../api/index.ts';
import type { AskRow, Question } from './app/club3.ts';
import { bannedWord, WAGER } from './app/safety.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';
import { day, idOk, shareLink } from './open-poll.ts';
import { actBtn, message, txnId } from './session.ts';
import { sure } from '../ui/sure.ts';

export const OPENSURVEY = 'com.kkakkabatalk.opensurvey';
interface View { id: string; title: string; note: string; questions: Question[]; endsAt: number; ended: boolean; own: boolean; mine: string[] | null; total: number; rows: AskRow[] | null }
const linkOf = (id: string) => `${location.origin}${location.pathname}#/survey?id=${id}`, HELP = '주소를 받은 회원이 이름 없이 답해요. 누가 어떤 답을 했는지는 만든 사람에게도 보이지 않아요.';
const guard = (all: string) => { if (bannedWord(all) || WAGER.test(all)) throw new Error(tr('내용을 확인해 주세요. 내기·금지 품목은 올릴 수 없어요.')); };

/** room이 있으면 만든 뒤 그 방에 올린다. form: 처음부터 채워 둘 양식 */
export function makeSurvey(c: MatrixClient | null, r?: Room, done?: (id: string) => void, form?: string) {
  const title = h('input', { class: 'inp', maxlength: 40, placeholder: '예: 우리 동네 음식 취향' }), note = h('input', { class: 'inp', maxlength: 200, placeholder: '설명 (없어도 돼요)', 'aria-label': '설명' }), make = surveyMaker(title, { ifs: featureOn('surveyplus') });
  const days = h('select', { class: 'inp' }, ...[1, 3, 7, 14, 30].map((d) => h('option', { value: String(d), selected: d === 7 }, `${d}일 동안`))), txn = txnId(); let id = ''; if (form) make.use(form);
  const m = openModal(h('section', { class: 'sheet talk-ask op' }, h('h2', {}, '설문 만들기'), h('p', { class: 'muted' }, HELP), h('label', { class: 'field' }, '제목', title), note, make.el, h('label', { class: 'field' }, '기간', days),
    actBtn(r ? '만들어서 대화방에 올리기' : '설문 만들기', 'btn--block', async () => {
      if (!title.value.trim()) throw new Error('설문 제목을 적어 주세요.'); const questions = make.read(); guard([title.value, note.value, ...questions.flatMap((q) => [q.q, ...q.options, ...(q.ends ?? [])])].join(' '));
      id ||= (await api.raw<View>('POST', '/v1/surveys', { title: title.value, note: note.value, questions, days: Number(days.value) })).id; // 글이 안 올라가면 다시 눌러 글만 보낸다
      if (c && r) await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `📝 ${title.value.trim()}\n${linkOf(id)}`, [OPENSURVEY]: { id, title: title.value.trim() } }, txn); m.close(); done?.(id);
    })), { label: '설문 만들기' });
}
function box(id: string, gone?: () => void) {
  const el = h('section', { class: 'op' }, h('p', { role: 'status' }, '불러오는 중이에요.')); let v: View;
  const load = async (method: 'GET' | 'POST' = 'GET', act = '', body?: Record<string, unknown>) => { v = await api.raw<View>(method, `/v1/surveys/${id}${act}`, body); draw(); };
  const run = () => surveyRun({ title: v.title, questions: v.questions, had: v.mine, first: [...(v.note ? [h('p', {}, raw(v.note))] : []), h('p', {}, '이름과 연락처는 모으지 않아요. 고른 답은 모아서 센 수로만 보이고, 글로 쓴 답은 만든 사람이 이름 없이 읽어요.'), h('p', {}, '답한 사람이 적으면 누구의 답인지 짐작할 수도 있어요. 끝난 뒤 90일이 지나면 답을 지워요.')],
    send: async (answers) => { guard(answers.filter((_, i) => !v.questions[i]!.options.length).join(' ')); await load('POST', '/answer', { agree: true, answers }); toast('답을 보냈어요. 끝나기 전에는 고칠 수 있어요.'); } });
  const draw = () => set(el, h('h2', {}, raw(v.title)), v.note ? h('p', {}, raw(v.note)) : null,
    h('p', { class: 'muted' }, v.ended ? `${fmtNum(v.total)}명이 답했어요. 끝난 설문이에요.` : `질문 ${v.questions.length}개, ${fmtNum(v.total)}명이 답했어요. ${day(v.endsAt)}에 끝나요.`),
    v.ended ? null : h('button', { type: 'button', class: 'btn btn--block', onclick: run }, v.mine ? '답 고치기' : '답하기'), v.rows ? null : h('p', { class: 'muted' }, '답하면 결과가 보여요.'),
    v.rows ? v.total ? surveyResult(v.own ? v.rows : v.rows.filter((x) => x.counts.length), v.total) : h('p', { class: 'muted' }, '아직 답한 사람이 없어요. 주소를 나눠 보세요.') : null,
    actBtn('주소 나누기', 'btn--ghost btn--block', () => shareLink(v.title, linkOf(id))),
    v.own && v.rows && v.total ? actBtn('표로 저장', 'btn--ghost btn--block', () => saveTable(v.title, surveyTable(v.rows!, v.total))) : null,
    v.own && !v.ended ? actBtn('설문 끝내기', 'btn--line btn--block', async () => { if (await sure(tr('설문을 지금 끝낼까요? 다시 열 수 없어요.'))) await load('POST', '/close'); }) : null,
    v.own ? actBtn('설문 지우기', 'btn--line btn--block', async () => { if (!await sure(tr('설문과 답을 모두 지울까요? 되돌릴 수 없어요.'))) return; await api.raw('POST', `/v1/surveys/${id}/remove`); gone?.(); }) : null);
  void load().catch((e: unknown) => set(el, h('p', { role: 'alert' }, message(e)))); return el;
}
/** 지금 화면 위에 설문을 연다 (대화방 카드, 앱 안 설문 카드) */
export function openSurvey(id: string) { const d = openModal(h('div', { class: 'sheet talk-ask' }, box(id, () => d.close())), { label: '설문' }); }
/** 대화방에 올린 설문 */
export function surveyCard(m: Msg): HTMLElement | null {
  const x = m.content?.[OPENSURVEY] as { id?: unknown; title?: unknown } | undefined; if (m.deleted || !x || !idOk(x.id) || typeof x.title !== 'string') return null; const id = x.id;
  return h('section', { class: 'op-card' }, h('small', {}, '설문'), h('b', {}, raw(x.title.slice(0, 40))), h('small', {}, '이름 없이 답해요'), h('button', { type: 'button', class: 'btn btn--block', onclick: () => openSurvey(id) }, '답하기'));
}
export function surveyPage(id: string | null): Page {
  if (idOk(id)) return { title: '설문', el: h('div', { class: 'op-page' }, box(id, () => { location.hash = '#/survey'; })) };
  const list = h('ul', { class: 'op-list' }, h('li', {}, '불러오는 중이에요.')), make = (form?: string) => makeSurvey(null, undefined, (x) => { location.hash = `#/survey?id=${x}`; }, form);
  void api.raw<{ items: { id: string; title: string; ended: boolean; total: number }[] }>('GET', '/v1/surveys').then((x) => set(list, ...x.items.map((p) => h('li', {}, h('a', { href: `#/survey?id=${p.id}` }, h('b', {}, raw(p.title)), h('small', {}, `${p.ended ? '끝난 설문' : '진행 중'} · ${p.total}명 참여`)))), x.items.length ? null : h('li', { class: 'muted' }, '아직 만든 설문이 없어요.')), (e: unknown) => set(list, h('li', {}, h('p', { role: 'alert' }, message(e)))));
  return { title: '설문', el: h('div', { class: 'op op-page' }, h('p', { class: 'muted' }, HELP), h('button', { type: 'button', class: 'btn btn--block', onclick: () => make() }, '설문 만들기'),
    h('h2', {}, '취향 조사'), h('div', { class: 'su-kinds' }, ...([['food', '음식'], ['play', '음악과 영화'], ['trip', '여행']] as const).map(([k, t]) => h('button', { type: 'button', onclick: () => make(k) }, t))),
    h('h2', {}, '의견 듣기'), h('div', { class: 'su-kinds' }, ...([['meet', '모임 뒤 의견'], ['event', '행사·강의 평가'], ['shop', '손님 만족도']] as const).map(([k, t]) => h('button', { type: 'button', onclick: () => make(k) }, t))),
    h('h2', {}, '내 설문'), list) };
}
