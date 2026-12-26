/** 글에 붙이는 도구 화면: 투표, 날짜 맞추기, 설문, 신청서, 할 일, 나눠 내기, 미션, 같이해요, 파일 (세는 규칙은 club3.ts) */
import { isMedia, mediaName, shownName } from '../talk/media-name.ts';
import { inlineVideo } from '../ui/inline-video.ts';
import { runsByName, scanFile } from '../talk/guard/scan.ts';
import { h, raw, set, toast, locale, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { saveTable, surveyMaker, surveyResult, surveyRun, surveyTable } from '../ui/survey.ts';
import { datesBox, datesPicker } from './post-dates.ts';
import { roomHref, time, txnId } from '../talk/session.ts';
import { stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { KitError } from '../talk/kit/errors.ts';
import type { TEvent } from '../talk/kit/event.ts';
import { ANSWER, answer, applyState, bookState, FILES, gatherState, isPost, makeTool, MY_TOOLS, MY_TOOLS_MAX, readMyTools, type MyTool, missionState, perPerson, readFiles, readTool, splitState, surveyState, todoState, TOOL, voteState, type ClubFile, type Tool } from '../talk/app/club3.ts';
import { nameOf, photoGrid, who } from './post-card.ts';
import { action, confirmAction, dialog, field, isAdult, myAge, photoInput, safeText, uploadPhotos } from './club.ts';

const KINDS = { '': '없음', vote: '투표', dates: '날짜 맞추기', survey: '설문', apply: '신청서 받기', book: '예약 받기', todo: '할 일 나누기', split: 'N빵 계산', mission: '미션 인증', gather: '같이해요·같이사요' } as const;
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const check = (label: string) => { const el = h('input', { type: 'checkbox', 'aria-label': label }); return { el, row: h('label', {}, el, label) }; };
const clock = (label: string) => { const el = h('input', { class: 'inp', type: 'datetime-local', 'aria-label': label }); return { el, row: h('label', {}, label, el) }; };
const number = (label: string, max: number) => { const el = field(label, max); el.inputMode = 'numeric'; return el; };
const split = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const amount = (s: string) => Number(s.replace(/[,\s원]/g, '') || 0);
/** 글쓰기 창에 넣는 도구 고르기. read()는 고른 것이 없으면 null */
export function toolPicker(c: MatrixClient) {
  const pills = h('div', { class: 'k-chips', role: 'radiogroup', 'aria-label': '참여 기능' }), box = h('div', { class: 'pt-form' });
  let read: () => Tool | null = () => null;
  const build: Record<keyof typeof KINDS, () => void> = {
    '': () => { read = () => null; set(box); },
    vote: () => {
      const o = field('투표 보기 (한 줄에 하나, 2~10개)', 420, true), multi = check('여러 개 고르기'), names = check('누가 골랐는지 보이기'), add = check('회원이 보기를 더할 수 있음'), end = clock('마감 (선택)');
      set(box, o, multi.row, names.row, add.row, end.row); read = () => ({ t: 'vote', options: [...new Set(split(o.value))], multi: multi.el.checked, names: names.el.checked, add: add.el.checked, until: Date.parse(end.el.value) || 0 });
    },
    survey: () => {
      const make = surveyMaker(), end = clock('마감 (선택)'); set(box, make.el, h('p', {}, '결과에는 이름을 보이지 않아요. 글로 쓴 답은 회원 모두에게 보여요.'), end.row);
      read = () => ({ t: 'survey', questions: make.read(), until: Date.parse(end.el.value) || 0 });
    },
    dates: () => { const d = datesPicker(), end = clock('마감 (선택)'); set(box, ...d.els, end.row); read = () => ({ t: 'dates', slots: d.read(), until: Date.parse(end.el.value) || 0 });
    },
    apply: () => {
      const make = surveyMaker(undefined, { apply: true }), cap = number('정원 (없으면 비워 두세요)', 3), end = clock('마감 (선택)');
      set(box, make.el, cap, end.row, h('p', {}, '누가 신청했는지 글쓴이가 보고 확정하거나 거절해요. 전화번호는 묻지 말고, 할 말은 톡으로 보내세요.'));
      read = () => ({ t: 'apply', questions: make.read(), cap: amount(cap.value), until: Date.parse(end.el.value) || 0 });
    },
    book: () => { const o = field('예약할 때나 자리 (한 줄에 하나, 40개까지)', 1640, true), cap = number('한 칸에 몇 명? (1~100)', 3); cap.value = '1'; set(box, o, cap, h('p', {}, '예: 12월 24일 오후 2시. 먼저 누른 순서대로 자리가 정해지고, 차면 대기로 들어가요. 돈은 앱이 받지 않아요.')); read = () => ({ t: 'book', slots: [...new Set(split(o.value))], cap: amount(cap.value) }); },
    todo: () => { const o = field('할 일이나 준비물 (한 줄에 하나, 20개까지)', 1300, true); set(box, o); read = () => ({ t: 'todo', items: split(o.value) }); },
    split: () => {
      const total = number('모두 얼마인가요? (원)', 12), people = number('몇 명이 나누나요?', 3), memo = field('무엇에 썼나요? (선택)', 60), out = h('output', { class: 'pt-sum' });
      const show = () => { const a = amount(total.value), b = amount(people.value); out.textContent = a > 0 && b > 1 ? `${won(perPerson(a, b))}` : ''; }; total.oninput = show; people.oninput = show;
      set(box, total, people, memo, out, h('p', {}, '금액만 계산해요. 돈은 앱이 받거나 보내지 않아요.')); read = () => ({ t: 'split', total: amount(total.value), people: amount(people.value), memo: memo.value });
    },
    mission: () => {
      const title = field('미션 이름 (예: 매일 30분 걷기)', 30), days = h('select', { 'aria-label': '미션 기간' }, ...[7, 14, 21, 30, 60].map((n) => h('option', { value: n }, `${n}일`)));
      set(box, title, days, h('p', {}, '오늘부터 하루 한 번 인증해요. 돈이나 포인트를 걸 수 없어요.')); read = () => ({ t: 'mission', title: title.value, days: Number(days.value), start: Date.now() });
    },
    gather: () => {
      const what = h('select', { 'aria-label': '모집 종류' }, h('option', { value: 'do' }, '같이해요'), ...(isAdult(c) ? [h('option', { value: 'buy' }, '같이사요')] : [])), at = clock('만나는 시각'), place = field('만나는 곳', 60), cap = number('나를 포함해 몇 명? (2~50)', 2), price = number('전체 물건값 (같이사요만, 원)', 12);
      price.hidden = true; what.onchange = () => { price.hidden = what.value !== 'buy'; };
      set(box, what, at.row, place, cap, price, h('p', {}, '사람이 많은 곳에서 만나요. 돈은 앱이 받지 않아요.'));
      read = () => ({ t: 'gather', kind: what.value === 'buy' ? 'buy' : 'do', at: Date.parse(at.el.value) || 0, place: place.value, cap: amount(cap.value), price: what.value === 'buy' ? amount(price.value) : 0 });
    },
  };
  let now: { t: keyof typeof KINDS; name?: string } = { t: '' }; const mine = () => readMyTools(c.account.get(MY_TOOLS)), keep = (list: MyTool[]) => c.setAccount(MY_TOOLS, { list });
  const choose = (x: typeof now) => {
    now = x; build[x.t](); draw();
    if (x.name) box.append(action('이 항목 지우기', async () => { await keep(mine().filter((y) => y.name !== x.name)); choose({ t: '' }); }));
  };
  const add = () => {
    const name = field('이름 (예: 회식 메뉴 고르기)', 20), how = h('select', { 'aria-label': '회원이 어떻게 참여하나요?' }, ...Object.entries(KINDS).filter(([k]) => k).map(([k, label]) => h('option', { value: k }, label)));
    dialog('참여 기능 직접 추가', [name, how, h('p', { class: 'muted' }, '지은 이름은 내 목록에 남고, 글에도 이 이름으로 보여요.')], async () => {
      const x = { name: name.value.trim().replace(/\s+/g, ' '), t: how.value as MyTool['t'] }, had = mine();
      if (!x.name) throw new KitError('required', '이름을 넣어 주세요.');
      if (had.some((y) => y.name === x.name) || Object.values(KINDS).some((y) => tr(y) === x.name)) throw new KitError('invalid', '이미 있는 이름이에요.');
      if (had.length >= MY_TOOLS_MAX) throw new KitError('limit', '직접 추가한 기능은 20개까지예요. 안 쓰는 것을 지워 주세요.');
      await keep([...had, x]); choose(x);
    }, '추가');
  };
  function draw() {
    const pill = (x: typeof now, ...label: (string | Node)[]) => { const b = h('button', { type: 'button', role: 'radio', onclick: () => choose(x) }, ...label); b.setAttribute('aria-checked', String(now.t === x.t && now.name === x.name)); return b; };
    set(pills, ...Object.entries(KINDS).map(([k, label]) => pill({ t: k as keyof typeof KINDS }, label)), ...mine().map((x) => pill(x, raw(x.name))), h('button', { type: 'button', class: 'pt-add', onclick: add }, '+ 직접 추가'));
  }
  draw();
  return { el: h('section', { class: 'pt-tools' }, h('h3', {}, '참여 기능'), h('p', { class: 'muted' }, '투표나 신청처럼 회원이 함께하는 기능을 글에 넣어요.'), pills, box), read: () => { const t = read(); return t && makeTool(now.name ? { ...t, name: now.name } : t, Date.now()); } };
}

const bar = (n: number, of: number) => h('progress', { max: 100, value: of ? Math.round((n / of) * 100) : 0, 'aria-hidden': 'true' });
const names = (r: Room, users: readonly string[]) => users.map((u) => nameOf(r, u)).join(', ');
const people = (r: Room, title: string, users: readonly string[]) => { openModal(h('div', { class: 'sheet club' }, h('h2', {}, title), h('ul', { class: 'bd-members' }, ...(users.length ? users.map((u) => h('li', {}, who(r, u))) : [h('li', {}, '아직 없어요.')]))), { label: title }); };
const closes = (until: number, closed: boolean) => closed ? h('small', {}, '마감됐어요') : until ? h('small', {}, '마감 ', raw(new Date(until).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))) : null;

/** 글쓴이가 보는 신청서: 한 사람씩 읽고 확정하거나 거절한다 */
function applicants(r: Room, t: Tool & { t: 'apply' }, read: () => ReturnType<typeof applyState>, say: (v: Record<string, unknown>) => Promise<unknown>) {
  const s = read(), STATE = { yes: '확정', no: '거절', '': '확인 전' } as const, list = h('ul', { class: 'su-apply' }), head = h('p', { class: 'muted', 'aria-live': 'polite' });
  const draw = () => {
    const yes = s.rows.filter((x) => x.ok === 'yes').length, full = t.cap > 0 && yes >= t.cap; head.textContent = tr(t.cap ? `확정 ${yes}/${t.cap}명` : `확정 ${yes}명`);
    set(list, ...s.rows.map((x) => {
      const pick = (ok: 'yes' | 'no', label: string) => { const on = x.ok === ok, b = action(label, async () => { if (ok === 'yes' && !on && full) throw new KitError('limit', '정원이 찼어요. 확정한 사람을 먼저 풀어 주세요.'); await say({ pick: { user: x.user, ok: on ? '' : ok } }); x.ok = on ? '' : ok; draw(); }, on ? '' : 'btn--ghost'); b.setAttribute('aria-pressed', String(on)); return b; };
      return h('li', {}, h('div', { class: 'su-apply__top' }, who(r, x.user, time(x.ts)), h('b', {}, STATE[x.ok])), h('dl', {}, ...t.questions.flatMap((q, i) => x.said[i] ? [h('dt', {}, raw(q.q)), h('dd', {}, q.kind === 'star' || q.kind === 'scale' ? `${x.said[i]}점` : raw(x.said[i]!.replaceAll(' / ', ', ')))] : [])), h('div', { class: 'su-apply__do' }, pick('yes', '확정'), pick('no', '거절')));
    }), s.rows.length ? null : h('li', {}, '아직 신청한 사람이 없어요.'));
  };
  draw();
  openModal(h('div', { class: 'sheet club' }, h('h2', {}, '신청한 사람'), head, list, s.rows.length ? action('표로 저장', () => saveTable('신청한 사람', [['이름', '상태', '낸 때', ...t.questions.map((q) => q.q)], ...s.rows.map((x) => [nameOf(r, x.user), STATE[x.ok], new Date(x.ts).toLocaleString('sv-SE').slice(0, 16), ...x.said])])) : null), { label: '신청한 사람' });
}
/** 글 카드 안에 그리는 도구. 붙은 것이 없으면 null */
export function toolBox(c: MatrixClient, r: Room, e: TEvent, evs: readonly TEvent[]): HTMLElement | null {
  const t = readTool(e.content[TOOL]); if (!t || !isPost(e)) return null; const el = toolBody(c, r, e, evs, t);
  if (el && t.name) el.prepend(h('b', { class: 'pt-name' }, raw(t.name))); return el;
}
function toolBody(c: MatrixClient, r: Room, e: TEvent, evs: readonly TEvent[], t: Tool): HTMLElement | null {
  const me = c.session.userId, id = e.event_id, now = Date.now(), say = (v: Record<string, unknown>) => c.event(r.id, ANSWER, answer(id, v), txnId());
  if (t.t === 'vote') {
    const s = voteState(evs, id, t, me, now);
    return h('div', { class: 'pc-poll' }, ...s.rows.map((o) => {
      const on = s.mine.includes(o.text), b = action('', async () => { if (s.closed) throw new KitError('invalid', '마감된 투표예요.'); await say({ picks: t.multi ? on ? s.mine.filter((x) => x !== o.text) : [...s.mine, o.text] : on ? [] : [o.text] }); });
      b.setAttribute('aria-pressed', String(on)); b.append(raw(o.text), bar(o.users.length, s.total), h('small', {}, `${o.users.length}표`)); return b;
    }), h('small', {}, `${s.total}명 참여`, t.multi ? ' · 여러 개 고를 수 있어요' : ''), closes(t.until, s.closed),
    h('div', { class: 'club-row' }, t.names ? action('누가 골랐는지 보기', async () => { openModal(h('div', { class: 'sheet club' }, h('h2', {}, '투표 결과'), ...s.rows.map((o) => h('p', {}, h('b', {}, raw(o.text)), ' ', o.users.length ? raw(names(r, o.users)) : '아직 없어요.'))), { label: '투표 결과' }); }) : null,
      t.add && !s.closed && s.rows.length < 10 ? action('보기 더하기', async () => { const x = field('새 보기', 40); dialog('보기 더하기', [x], async () => { const text = safeText(r, me, x.value.trim()); if (!text) throw new KitError('required', '보기를 넣어 주세요.'); await say({ add: text }); }); }) : null));
  }
  if (t.t === 'survey') {
    const s = surveyState(evs, id, t, me, now);
    return h('div', { class: 'pt-box' }, h('b', {}, `설문 ${t.questions.length}문항`), h('small', {}, `${s.total}명이 답했어요`), closes(t.until, s.closed), h('div', { class: 'club-row' },
      s.closed ? null : action(s.mine ? '답 고치기' : '답하기', async () => {
        surveyRun({ title: '설문', questions: t.questions, had: s.mine, send: async (said) => { await say({ answers: said.map((x, i) => x && !t.questions[i]!.options.length ? safeText(r, me, x) : x) }); toast('답을 보냈어요.'); } });
      }), action('결과 보기', async () => { openModal(h('div', { class: 'sheet club' }, h('h2', {}, '설문 결과'), surveyResult(s.rows, s.total), e.sender === me && s.total ? action('표로 저장', () => saveTable('설문 결과', surveyTable(s.rows, s.total))) : null), { label: '설문 결과' }); })));
  }
  if (t.t === 'apply') {
    const s = applyState(evs, id, e.sender, t, me, now), host = e.sender === me, OK = { yes: '확정됐어요', no: '이번에는 함께하지 못해요', '': '글쓴이의 확인을 기다려요' } as const;
    const send = action(s.mine ? '신청서 고치기' : '신청하기', async () => {
      surveyRun({ title: '신청서', label: '신청하기', questions: t.questions, had: s.mine?.said ?? null, first: [h('p', {}, '내 이름과 답을 글쓴이가 봐요. 답은 모임 게시판에 저장돼 다른 회원이 볼 수도 있으니 전화번호나 주소는 적지 마세요.'), ...(s.mine ? [h('p', {}, '고쳐서 다시 내면 처음부터 다시 확인받아요.')] : [])],
        send: async (said) => { await say({ answers: said.map((x, i) => x && !t.questions[i]!.options.length ? safeText(r, me, x) : x) }); toast('신청서를 냈어요.'); } });
    }, 'btn--primary');
    return h('div', { class: 'pt-box' }, h('b', {}, '신청서'), h('small', {}, t.cap ? `확정 ${s.yes}/${t.cap}명` : `확정 ${s.yes}명`, ' · ', `신청 ${s.rows.length}명`), closes(t.until, s.closed), !host && s.mine ? h('p', {}, OK[s.mine.ok]) : null,
      !host && !s.mine && s.full && !s.closed ? h('small', {}, '정원이 찼어요. 자리가 나면 확정될 수 있어요.') : null,
      h('div', { class: 'club-row' }, host ? action(`신청한 사람 ${s.rows.length}`, async () => applicants(r, t, () => applyState(evs, id, e.sender, t, me, now), say)) : s.closed ? null : send,
        !host && s.mine ? action('신청 취소', async () => confirmAction('신청을 취소할까요?', async () => { await say({ cancel: true }); })) : null));
  }
  if (t.t === 'dates') return datesBox(c, r, e, evs, t, (closed) => closes(t.until, closed));
  if (t.t === 'todo') {
    const s = todoState(evs, id, t, me), done = s.filter((x) => x.users.length).length;
    return h('div', { class: 'pt-box' }, h('b', {}, `할 일 ${done}/${s.length}`), ...s.map((x, i) => {
      const b = action('', async () => { await say({ item: i, on: !x.mine }); }); b.className = 'pt-todo'; b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', String(x.mine));
      b.append(h('span', { class: x.users.length ? 'is-done' : undefined }, raw(x.text)), h('small', {}, x.users.length ? raw(names(r, x.users.slice(0, 3)) + (x.users.length > 3 ? ` +${x.users.length - 3}` : '')) : '맡을 사람을 기다려요')); return b;
    }));
  }
  if (t.t === 'split') {
    const s = splitState(evs, id, me);
    return h('div', { class: 'pt-box' }, t.memo ? h('b', {}, raw(t.memo)) : null, h('p', { class: 'pt-sum' }, '한 사람 ', h('strong', {}, won(perPerson(t.total, t.people)))), h('small', {}, `${won(t.total)}을 ${t.people}명이 나눠요`), h('small', {}, '앱에서는 돈을 보내지 않아요. 보낸 뒤 표시만 남겨요.'),
      h('div', { class: 'club-row' }, e.sender === me ? null : action(s.mine ? '표시 지우기' : '보냈어요', async () => { await say({ paid: !s.mine }); }), action(`보낸 사람 ${s.users.length}`, async () => { people(r, '보냈다고 표시한 사람', s.users); })));
  }
  if (t.t === 'mission') {
    const s = missionState(evs, id, t, me, now);
    return h('div', { class: 'pt-box' }, h('b', {}, raw(t.title)), h('small', {}, s.over ? '끝난 미션이에요' : `${t.days}일 가운데 ${s.today + 1}일째`), bar(s.mine?.done ?? 0, t.days), h('p', {}, `내 인증 ${s.mine?.done ?? 0}일 · 이어서 ${s.mine?.run ?? 0}일`),
      h('div', { class: 'club-row' }, s.over || s.doneToday ? null : action('오늘 인증하기', async () => {
        const note = field('한마디', 200, true), file = photoInput(); file.multiple = false; note.rows = 2;
        dialog('오늘 인증', [note, file], async () => { const text = note.value.trim() ? safeText(r, me, note.value) : '', [photo = ''] = await uploadPhotos(c, r, file); if (!text && !photo) throw new KitError('required', '한마디나 사진을 넣어 주세요.'); await say({ check: true, text, photo }); toast('오늘 인증을 남겼어요.'); });
      }), action(`참여 ${s.rows.length}명 보기`, async () => {
        openModal(h('div', { class: 'sheet club' }, h('h2', {}, raw(t.title)), h('ul', { class: 'bd-members' }, ...(s.rows.length ? s.rows.slice(0, 50).map((x) => h('li', {}, who(r, x.user, `이어서 ${x.run}일`), h('b', {}, `${x.done}/${t.days}일 · ${x.rate}%`))) : [h('li', {}, '첫 인증을 기다려요.')])),
          ...s.proofs.slice(0, 30).map((p) => h('article', { class: 'pt-proof' }, who(r, p.user, time(p.ts)), p.text ? h('p', {}, raw(p.text)) : null, p.photo ? photoGrid(c, [p.photo]) : null, p.user === me ? action('지우기', async () => confirmAction('이 인증을 지울까요?', async () => { await c.remove(r.id, p.id, txnId()); })) : null))), { label: '미션 현황' });
      })));
  }
  if (t.t === 'book') {
    const host = e.sender === me, left = (n: number) => t.cap - n;
    return h('div', { class: 'pt-box' }, h('b', {}, '예약'), ...bookState(evs, id, t, me).map((x) => {
      const go = action(x.mine >= 0 ? '취소' : x.users.length < t.cap ? '예약하기' : '대기하기', async () => { await say({ slot: x.slot, on: x.mine < 0 }); toast(x.mine >= 0 ? '예약을 취소했어요.' : x.users.length < t.cap ? '예약했어요.' : '대기로 넣었어요. 자리가 나면 올라가요.'); });
      return h('div', { class: 'pt-slot', 'aria-label': x.slot }, h('span', {}, h('b', {}, raw(x.slot)), h('small', {}, x.mine >= t.cap ? `대기 ${x.mine - t.cap + 1}번` : x.mine >= 0 ? '내 예약' : left(x.users.length) > 0 ? `${left(x.users.length)}자리 남음` : `꽉 찼어요${x.waiting.length ? ` · 대기 ${x.waiting.length}명` : ''}`)), host ? action(`${x.users.length}/${t.cap}명 보기`, async () => people(r, x.slot, [...x.users, ...x.waiting])) : go);
    }));
  }
  const s = gatherState(evs, id, e.sender, t, now), mine = s.going.includes(me), wait = s.waiting.indexOf(me), host = e.sender === me, chat = s.room ? c.rooms.get(s.room) : undefined;
  return h('div', { class: 'pt-box' }, h('b', {}, t.kind === 'buy' ? '같이사요' : '같이해요', ' ', h('small', {}, s.closed ? '모집이 끝났어요' : s.full ? '자리가 찼어요' : '모집 중')), h('p', {}, raw([new Date(t.at).toLocaleString(locale(), { month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' }), t.place].filter(Boolean).join(' · '))),
    t.kind === 'buy' && t.price ? h('p', {}, `${won(t.price)}을 ${t.cap}명이 나누면 한 사람 ${won(perPerson(t.price, t.cap))}`) : null, h('small', {}, `${s.going.length}/${t.cap}명`, s.waiting.length ? ` · 대기 ${s.waiting.length}명` : ''), wait >= 0 ? h('small', {}, `대기 ${wait + 1}번이에요. 자리가 나면 바로 참석으로 바뀌어요.`) : null,
    h('div', { class: 'club-row' }, host || s.closed && !mine && wait < 0 ? null : action(mine || wait >= 0 ? '참여 취소' : s.full ? '대기하기' : '나도 할래요', async () => {
      if (t.kind === 'buy' && !mine && wait < 0 && !isAdult(c)) throw new KitError('ownerOnly', myAge(c) === null ? '프로필에 생년월일을 먼저 넣어 주세요.' : '같이사요는 19세 이상만 할 수 있어요.');
      await say({ join: !(mine || wait >= 0) });
    }), action('참여한 사람', async () => { people(r, '참여한 사람', [...s.going, ...s.waiting]); }),
    chat && (mine || host) ? chat.invite ? action('참여자 대화방 들어가기', async () => { await c.join(chat.id); location.hash = roomHref(chat.id); }) : h('a', { class: 'btn btn--ghost', href: roomHref(chat.id) }, '참여자 대화방') : null,
    host && s.going.length > 1 ? action(s.room ? '새 참여자 초대하기' : '참여자 대화방 만들기', async () => { await say({ room: await attendeeRoom(c, s.room, String(stateOf(r, 'm.room.name').name ?? '') || '같이해요', s.going) }); toast('참여한 사람을 초대했어요.'); }) : null,
    host && !s.closed ? action('모집 끝내기', async () => confirmAction('모집을 끝낼까요? 다시 열 수 없어요.', async () => { await say({ close: true }); })) : null));
}
/** 참석자만 모은 대화방을 만들거나, 이미 있으면 빠진 사람만 초대한다 */
export async function attendeeRoom(c: MatrixClient, room: string, name: string, users: readonly string[]) {
  const list = users.filter((u) => u !== c.session.userId), old = room ? c.rooms.get(room) : undefined;
  if (!old) return c.openGroup(name.slice(0, 60), list.slice(0, 100));
  for (const u of list) if (!/^(join|invite)$/.test(old.members[u]?.membership ?? '')) await c.invite(old.id, u);
  return old.id;
}

const size = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1e3))}KB`;
export function fileRow(c: MatrixClient, f: ClubFile, at?: number, n = 1) {
  if (/^video\/(mp4|webm|quicktime)$/.test(f.type)) return inlineVideo(c, f, () => void import('../talk/video-view.ts').then((x) => x.playVideos(c, [{ url: f.url, type: f.type }]))); // 이름 대신 영상이 바로 보인다
  const name = shownName(f, at, n); // 사진·영상·음성은 규칙 이름(이미 올라간 글도), 문서는 원래 이름
  const b = action('', async () => { const g = await import('../talk/guard/ui.ts'); await g.saveChecked(c, await c.media(f.url), name); });
  b.className = 'pt-file'; b.append(h('b', {}, raw(name)), h('small', {}, f.size ? `${size(f.size)} · ` : '', '내려받기')); return b;
}
export const filesOf = (e: TEvent) => isPost(e) ? readFiles(e.content[FILES]) : [];
export const fileInput = () => h('input', { type: 'file', multiple: true, 'aria-label': '파일 첨부 (5개까지, 하나에 20MB)' });
export async function uploadFiles(c: MatrixClient, input: HTMLInputElement): Promise<ClubFile[]> {
  const list = [...(input.files ?? [])], out: ClubFile[] = [];
  if (list.length > 5) throw new KitError('limit', '파일은 5개까지예요.');
  for (const f of list) { if (runsByName(f.name) || (await scanFile(f, f.name)).level === 'block') throw new KitError('invalid', '실행 파일이나 위험한 파일은 올릴 수 없어요.'); if (f.size > 20_000_000) throw new KitError('limit', '파일은 하나에 20MB까지예요.'); }
  const at = Date.now(); let n = 0; // 사진·영상·음성은 규칙 이름으로(원래 이름은 보내지 않는다), 문서는 원래 이름
  for (const f of list) { const name = isMedia(f.type) ? mediaName(f.type, at, ++n) : f.name.slice(0, 120); out.push({ url: await c.upload(new Blob([f], { type: 'application/octet-stream' }), name), name, size: f.size, type: f.type.slice(0, 80) }); }
  return out;
}
