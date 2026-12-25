/** 생활 도구 (#/tools): 휴대폰 기본 앱에 있는 작은 도구 모음. 적은 것은 이 기기에만 남고 서버로 보내지 않는다 */
import '../tools.css';
import { acts, fmtWon, h, locale, raw, set, toast, tr, type Child } from '../ui/dom.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { routeOn } from '../ui/features.ts';
import { setWarm, warmth } from '../ui/easy.ts';
import { canListen, canSpeak, dictate, hush, speak } from '../ui/voice.ts';
import { qrImg } from '../ui/qr.ts';
import { saveFile } from '../ui/app-shell.ts';
import type { Page } from '../ui/shell.ts';
import { actBtn, client, talkPage } from '../talk/session.ts';
import { convert, fair, loan, password, streak, UNITS, wifiText, type LoanWay } from '../tools/data.ts';
import { awake, levelTool, loupeTool, noiseTool, qrTool, type Off } from '../tools/sense.ts';

type Kids = Child[];
interface Tool { id: string; name: string; em: string; run: (off: Off) => Kids | Promise<Kids> }
const lang = () => document.documentElement.lang || 'ko';
const day = (t = Date.now()) => new Date(t - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
/** 이 기기에만, 회원마다 따로 둔다 */
const keyOf = (name: string) => `kkb-tool:${name}:${client?.session.userId ?? ''}`;
function read<T>(name: string, none: T): T { try { const v = JSON.parse(localStorage.getItem(keyOf(name)) ?? 'null') as T | null; return v && typeof v === 'object' && Array.isArray(v) === Array.isArray(none) ? v : none; } catch { return none; } }
const write = (name: string, v: unknown) => { try { localStorage.setItem(keyOf(name), JSON.stringify(v)); } catch { toast('저장 공간이 모자라 저장하지 못했어요.', 'err'); } };
const btn = (label: string, run: () => void, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, onclick: run }, label);
const input = (label: string, at: Record<string, unknown> = {}) => h('input', { class: 'inp', 'aria-label': label, placeholder: label, maxlength: 100, ...at });
const area = (label: string, rows = 4, max = 5000) => h('textarea', { class: 'inp', 'aria-label': label, placeholder: label, rows, maxlength: max });
const pick = (label: string, list: readonly (readonly [string, string])[], now = list[0]![0]) => { const s = h('select', { class: 'inp', 'aria-label': label }, ...list.map(([v, t]) => h('option', { value: v, selected: v === now }, t))); return s; };
const lab = (text: string, el: HTMLElement) => h('label', { class: 'tl-lab' }, h('span', {}, text), el);
const note = (t: string) => h('p', { class: 'muted' }, t);
const copy = (t: string) => { void navigator.clipboard.writeText(t).then(() => toast('복사했어요.'), () => toast('복사하지 못했어요.', 'err')); };
const num = (el: HTMLInputElement) => el.value.trim() ? Number(el.value.replace(/,/g, '')) : NaN;
const show = (v: number) => v.toLocaleString(locale(), { maximumFractionDigits: Math.abs(v) < 1 ? 6 : 3 });

/* ── 적어 두기 ── */
interface Note { id: number; title: string; body: string; todo: [string, boolean][]; pin: boolean; at: number }
function notes(): Kids {
  const root = h('div', { class: 'tl-col' }); let all = read<Note[]>('notes', []), find = '';
  const list = () => {
    const q = h('input', { class: 'inp', type: 'search', placeholder: '메모 찾기', 'aria-label': '메모 찾기', value: find }), ul = h('ul', { class: 'tl-list' }); const draw = () => { const hit = all.filter((n) => !find || `${n.title} ${n.body} ${n.todo.map((x) => x[0]).join(' ')}`.toLowerCase().includes(find.toLowerCase())).sort((a, b) => Number(b.pin) - Number(a.pin) || b.at - a.at);
      set(ul, ...hit.map((n) => h('li', {}, h('button', { type: 'button', onclick: () => edit(n) }, h('b', {}, raw(`${n.pin ? '📌 ' : ''}${n.title || n.body.split('\n')[0]?.slice(0, 40) || n.todo[0]?.[0] || tr('제목 없는 메모')}`)), h('small', {}, raw(`${new Date(n.at).toLocaleDateString(locale(), { month: 'long', day: 'numeric' })}${n.todo.length ? ` ${tr('할 일')} ${n.todo.filter((x) => x[1]).length}/${n.todo.length}` : ''}`)))))); if (!hit.length) set(ul, h('li', { class: 'muted' }, find ? '찾는 메모가 없어요.' : '첫 메모를 적어 보세요.')); };
    q.oninput = () => { find = q.value; draw(); }; draw(); set(root, btn('새 메모', () => edit({ id: Date.now(), title: '', body: '', todo: [], pin: false, at: Date.now() }), 'btn--block'), all.length > 5 ? q : null, ul, note('메모는 이 기기에만 저장돼요. 앱 자료를 지우거나 기기를 바꾸면 사라지니 중요한 것은 글로 저장해 두세요.'));
  };
  const edit = (n: Note) => {
    const keep = () => { n.at = Date.now(); all = all.filter((x) => x.id !== n.id); if (n.title.trim() || n.body.trim() || n.todo.length) all.push(n); write('notes', all); };
    const t = input('제목', { value: n.title, maxlength: 60 }), b = area('내용', 8, 20000), add = input('할 일 더하기', { enterkeyhint: 'done' }), ul = h('ul', { class: 'tl-todo' }); b.value = n.body; t.oninput = () => { n.title = t.value; keep(); }; b.oninput = () => { n.body = b.value; keep(); };
    const draw = () => set(ul, ...n.todo.map((x) => { const c = h('input', { type: 'checkbox', checked: x[1] }); c.onchange = () => { x[1] = c.checked; keep(); draw(); }; return h('li', {}, h('label', { class: x[1] ? 'is-done' : '' }, c, h('span', {}, raw(x[0]))), h('button', { type: 'button', 'aria-label': '할 일 지우기', onclick: () => { n.todo = n.todo.filter((y) => y !== x); keep(); draw(); } }, raw('×'))); }));
    const more = () => { const v = add.value.trim(); if (!v || n.todo.length >= 200) return; n.todo.push([v, false]); add.value = ''; keep(); draw(); add.focus(); }; add.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); more(); } }; draw();
    const pin = btn(n.pin ? '고정 풀기' : '위에 고정', () => { n.pin = !n.pin; keep(); pin.textContent = tr(n.pin ? '고정 풀기' : '위에 고정'); }, 'btn--line');
    set(root, t, b, h('h2', {}, '할 일'), ul, h('div', { class: 'tl-row' }, add, btn('더하기', more)), btn('목록으로', list, 'btn--block'), acts(pin, actBtn('글로 저장', 'btn--line', () => saveFile(`${(n.title || 'memo').replace(/[\\/:*?"<>|]/g, ' ').trim()}.txt`, new Blob([`${n.title}\n\n${n.body}\n\n${n.todo.map((x) => `[${x[1] ? 'v' : ' '}] ${x[0]}`).join('\n')}`.trim()], { type: 'text/plain;charset=utf-8' }))), btn('지우기', () => { if (confirm(tr('이 메모를 지울까요? 되돌릴 수 없어요.'))) { all = all.filter((x) => x.id !== n.id); write('notes', all); list(); } }, 'btn--line')));
  };
  list(); return [root];
}
interface Habit { name: string; days: string[] }
function habits(): Kids {
  const all = read<Habit[]>('habits', []), ul = h('div', { class: 'tl-col' }), add = input('새 습관 (예: 물 마시기)', { maxlength: 30 }), week = Array.from({ length: 7 }, (_, i) => day(Date.now() - (6 - i) * 864e5));
  const draw = () => set(ul, ...all.map((x) => h('section', { class: 'tl-habit' }, h('div', {}, h('b', {}, raw(x.name)), h('small', {}, streak(x.days, day()) ? `${streak(x.days, day())}일째 이어 가는 중` : '오늘부터 다시 시작해요'), h('button', { type: 'button', 'aria-label': '습관 지우기', onclick: () => { if (confirm(tr('이 습관과 기록을 지울까요?'))) { all.splice(all.indexOf(x), 1); write('habits', all); draw(); } } }, raw('×'))),
    h('div', { class: 'tl-week' }, ...week.map((d) => h('button', { type: 'button', 'aria-pressed': String(x.days.includes(d)), 'aria-label': new Date(`${d}T00:00:00`).toLocaleDateString(locale(), { month: 'long', day: 'numeric', weekday: 'long' }), onclick: () => { x.days = x.days.includes(d) ? x.days.filter((y) => y !== d) : [...x.days, d].sort().slice(-400); write('habits', all); draw(); } }, raw(new Date(`${d}T00:00:00`).toLocaleDateString(locale(), { weekday: 'narrow' })))))))); 
  const more = () => { const v = add.value.trim(); if (!v || all.length >= 30) return; all.push({ name: v, days: [] }); write('habits', all); add.value = ''; draw(); }; draw();
  return [h('div', { class: 'tl-row' }, add, btn('더하기', more)), ul, note('지킨 날을 누르면 색이 채워져요. 기록은 이 기기에만 남아요.')];
}
function phrases(): Kids {
  const all = read<string[]>('phrases', []), box = area('자주 쓰는 글 (주소, 계좌 안내, 인사말)', 3, 1000), ul = h('ul', { class: 'tl-list' });
  const draw = () => set(ul, ...all.map((t, i) => h('li', { class: 'tl-row' }, h('button', { type: 'button', 'aria-label': `${tr('복사하기')}: ${t.slice(0, 40)}`, onclick: () => copy(t) }, h('b', {}, raw(t))), h('button', { type: 'button', class: 'tl-x', 'aria-label': '이 글 지우기', onclick: () => { all.splice(i, 1); write('phrases', all); draw(); } }, raw('×'))))); draw();
  return [box, btn('담아 두기', () => { const v = box.value.trim(); if (!v || all.includes(v)) return; if (all.length >= 50) { toast('50개까지 담을 수 있어요.', 'err'); return; } all.unshift(v); write('phrases', all); box.value = ''; draw(); }, 'btn--block'), ul, note('누르면 복사돼요. 비밀번호는 담지 마세요. 이 기기에만 남아요.')];
}

/* ── 셈하기 ── */
function units(): Kids {
  const n = input('숫자', { inputmode: 'decimal', value: '1', maxlength: 15 }), kind = pick('종류', Object.entries(UNITS).map(([k, v]) => [k, v[0]] as const), 'area'), from = h('select', { class: 'inp', 'aria-label': '바꿀 단위' }), out = h('ul', { class: 'tl-units', role: 'status' });
  const names = () => Object.keys(UNITS[kind.value]![1]), fill = () => { set(from, ...names().map((u) => h('option', { value: u }, u))); if (kind.value === 'area') from.value = '평'; }, draw = () => set(out, ...names().filter((u) => u !== from.value).map((u) => { const v = convert(kind.value, num(n), from.value, u); return h('li', {}, h('b', {}, raw(v === null ? '-' : show(v))), h('span', {}, u)); }));
  kind.onchange = () => { fill(); draw(); }; from.onchange = n.oninput = draw; fill(); draw(); return [kind, h('div', { class: 'tl-row' }, n, from), out];
}
function loans(): Kids {
  const sum = input('빌리는 돈 (만원)', { inputmode: 'numeric', maxlength: 9 }), rate = input('이자율 (1년, %)', { inputmode: 'decimal', maxlength: 6 }), term = input('기간 (개월)', { inputmode: 'numeric', maxlength: 3 }), way = pick('갚는 방법', [['even', '원리금 균등 (매달 같은 돈)'], ['principal', '원금 균등 (갈수록 줄어듦)'], ['end', '만기에 한꺼번에']]), out = h('div', { class: 'tl-out', role: 'status' });
  const draw = () => { const r = loan(num(sum) * 1e4, num(rate), num(term), way.value as LoanWay), w = (v: number) => fmtWon(Math.round(v)); set(out, ...(r ? [h('small', {}, way.value === 'even' ? '매달 내는 돈' : '첫 달에 내는 돈'), h('b', {}, raw(w(r.first))), way.value === 'even' ? null : h('span', {}, raw(`${tr('마지막 달')} ${w(r.last)}`)), h('span', {}, raw(`${tr('이자 합계')} ${w(r.interest)}`)), h('span', {}, raw(`${tr('모두 갚는 돈')} ${w(num(sum) * 1e4 + r.interest)}`))] : [h('small', {}, '금액, 이자율, 기간을 넣으면 바로 셈해요.')])); }; for (const e of [sum, rate, term]) e.oninput = draw; way.onchange = draw; draw();
  return [lab('빌리는 돈 (만원)', sum), lab('이자율 (1년, %)', rate), lab('기간 (개월)', term), lab('갚는 방법', way), out, note('참고용 셈이에요. 실제 금액은 은행의 조건, 수수료, 날짜 세는 방법에 따라 달라요. 대출을 권하거나 이어 주지 않아요.')];
}
function pass(): Kids {
  const len = h('input', { type: 'range', min: 8, max: 32, value: '16', 'aria-label': '길이' }), many = h('output', {}, '16'), out = h('div', { class: 'tl-out', role: 'status' }), kinds = ([['low', '소문자'], ['up', '대문자'], ['num', '숫자'], ['mark', '기호']] as const).map(([k, t]) => { const c = h('input', { type: 'checkbox', checked: true }); c.onchange = () => make(); return { k, c, el: h('label', { class: 'tl-check' }, c, t) }; }); let now = '';
  const make = () => { many.textContent = len.value; now = password(Number(len.value), kinds.filter((x) => x.c.checked).map((x) => x.k), fair); set(out, h('b', { class: 'tl-mono' }, raw(now || tr('종류를 하나 이상 골라 주세요.')))); }; len.oninput = make; make();
  return [out, acts(btn('다시 만들기', make), btn('복사하기', () => { if (now) copy(now); }, 'btn--line')), h('label', { class: 'tl-slide' }, h('span', {}, '길이'), len, many), h('div', { class: 'tl-checks' }, ...kinds.map((x) => x.el)), note('이 기기 안에서 만들고 어디에도 저장하지 않아요. 쓰는 곳마다 다르게 만들어, 휴대폰의 비밀번호 저장 기능에 넣어 두세요.')];
}
/** 와이파이나 글을 QR로 */
function qrMake() {
  const kind = pick('무엇을 담을까요?', [['text', '글이나 주소'], ['wifi', '와이파이']]), a = area('담을 글이나 주소', 2, 500), n = input('와이파이 이름', { maxlength: 32 }), p = input('와이파이 비밀번호 (없으면 비워 두세요)', { maxlength: 63, autocomplete: 'off' }), form = h('div', { class: 'tl-col' }), out = h('div', { class: 'tl-qr', role: 'status' });
  const draw = () => { set(form, ...(kind.value === 'wifi' ? [n, p] : [a])); set(out); }; kind.onchange = draw; draw();
  return h('div', { class: 'tl-col' }, kind, form, btn('QR 만들기', () => { const t = kind.value === 'wifi' ? n.value.trim() && wifiText(n.value.trim(), p.value) : a.value.trim(); if (!t) { toast('담을 내용을 먼저 적어 주세요.', 'err'); return; } set(out, qrImg(t, 'QR 코드', 240), note('휴대폰 카메라로 찍으면 열려요. 이 기기 안에서 만들었어요.')); }, 'btn--block'), out);
}

/* ── 듣고 보기 ── */
function reader(off: Off): Kids {
  if (!canSpeak()) return [note('이 브라우저는 글을 읽어 주지 못해요.')]; const t = area('읽을 글을 붙여 넣으세요 (2,000자까지)', 8, 2000), to = pick('읽을 말', [['ko', '한국어'], ['en', '영어'], ['ja', '일본어'], ['zh', '중국어'], ['vi', '베트남어'], ['fil', '필리핀어']], lang()); off(hush);
  return [t, lab('읽을 말', to), acts(btn('읽어 주기', () => { if (t.value.trim()) speak(t.value, to.value); }), btn('멈추기', hush, 'btn--line')), note('목소리는 기기에 들어 있는 것을 써요. 기기에 따라 없는 말도 있어요.')];
}
function caption(off: Off): Kids {
  if (!canListen()) return [note('이 브라우저에서는 말로 쓸 수 없어요. 자판의 마이크를 써 주세요.')]; const out = h('div', { class: 'tl-cap', role: 'log', tabindex: 0, 'aria-label': '자막' }), to = pick('들을 말', [['ko', '한국어'], ['en', '영어'], ['ja', '일본어'], ['zh', '중국어'], ['vi', '베트남어'], ['fil', '필리핀어']], lang()); let stop: (() => void) | null = null, gone = false; off(() => { gone = true; stop?.(); });
  const b = btn('자막 켜기', () => { if (stop) { stop(); return; } try { stop = dictate(to.value, (t) => { out.append(h('p', {}, raw(t))); while (out.childElementCount > 60) out.firstChild!.remove(); out.scrollTop = out.scrollHeight; }, (e) => { stop = null; if (gone) return; b.textContent = tr('자막 켜기'); if (e) toast(e.message, 'err'); }); if (stop) b.textContent = tr('자막 끄기'); } catch (e) { toast((e as Error).message, 'err'); } }, 'btn--block');
  return [out, lab('들을 말', to), b, note('앞사람의 말을 큰 글자로 보여 줘요. 화면을 나가면 지워져요. 말을 글로 바꾸려고 브라우저 회사의 서버를 쓸 수 있어요.')];
}
function light(off: Off): Kids {
  const face = h('button', { type: 'button', class: 'tl-light', 'aria-label': '화면 가득 켜기' }, h('b', {}, '누르면 화면 가득 밝아져요')), tones = [['흰빛', 'white'], ['따뜻한 빛', 'hsl(38 100% 78%)'], ['붉은빛', 'hsl(4 90% 55%)'], ['푸른빛', 'hsl(205 100% 80%)']] as const;
  face.onclick = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void face.requestFullscreen?.().catch(() => toast('이 기기에서는 화면을 가득 채울 수 없어요.', 'err')); }; awake(off); off(() => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); });
  return [face, h('div', { class: 'tl-two' }, ...tones.map(([t, c]) => btn(t, () => { face.style.background = c; }, 'btn--line'))), note('이 화면이 켜져 있는 동안에는 화면이 저절로 꺼지지 않아요. 휴대폰 밝기를 가장 밝게 하면 더 환해요.')];
}
function warm(): Kids {
  const r = h('input', { type: 'range', min: 0, max: 60, step: 5, value: String(warmth()), 'aria-label': '따뜻한 정도' }), o = h('output', {}, String(warmth())); r.oninput = () => { o.textContent = r.value; setWarm(Number(r.value)); };
  return [h('label', { class: 'tl-slide' }, h('span', {}, '따뜻한 정도'), r, o), btn('끄기', () => { r.value = o.textContent = '0'; setWarm(0); }, 'btn--line btn--block'), note('밤에 화면 빛을 따뜻하게 바꿔요. 이 앱 안에서만 바뀌고 다른 앱에는 휴대폰의 야간 조명을 써 주세요.'), h('a', { class: 'btn btn--ghost btn--block', href: '#/theme' }, '어두운 화면은 테마와 색에서')];
}

/* ── 안전과 기기 ── */
const SOS = [['name', '이름'], ['birth', '태어난 해'], ['blood', '혈액형'], ['sick', '앓는 병'], ['drug', '먹는 약'], ['allergy', '알레르기'], ['who', '보호자 이름'], ['tel', '보호자 전화번호']] as const;
function sos(): Kids {
  const root = h('div', { class: 'tl-col' }); let v = read<Record<string, string>>('sos', {}); const call = (t: string, n: string, cls = '') => h('a', { class: `btn ${cls}`, href: `tel:${n}` }, t);
  const view = () => { const tel = (v.tel ?? '').replace(/[^\d+]/g, ''); set(root, acts(call('119 구급·화재', '119'), call('112 경찰', '112', 'btn--line')), tel ? call('보호자에게 전화', tel, 'btn--line btn--block') : null,
    h('dl', { class: 'tl-sos' }, ...SOS.filter(([k]) => v[k]).flatMap(([k, t]) => [h('dt', {}, t), h('dd', {}, raw(v[k]!))])), Object.values(v).some(Boolean) ? null : note('혈액형, 먹는 약, 알레르기, 보호자를 적어 두면 급할 때 바로 보여 줄 수 있어요.'), btn(Object.values(v).some(Boolean) ? '고치기' : '응급 정보 적기', edit, 'btn--line btn--block'),
    actBtn('지금 위치 복사하기', 'btn--line btn--block', () => new Promise<void>((ok, no) => navigator.geolocation.getCurrentPosition((p) => { copy(`${tr('도와주세요. 지금 제 위치예요.')} ${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)} (${tr('오차')} ${Math.round(p.coords.accuracy)}m)`); ok(); }, () => no(new Error(tr('위치를 쓸 수 있게 허락해 주세요.'))), { enableHighAccuracy: true, timeout: 15000 }))), note('적은 내용은 이 기기에만 있고 까까바톡도 볼 수 없어요. 잠긴 화면에는 보이지 않으니 휴대폰 설정의 응급 정보에도 적어 두세요.')); };
  const edit = () => { const f = SOS.map(([k, t]) => [k, input(t, { value: v[k] ?? '', maxlength: 60, ...(k === 'tel' ? { type: 'tel', inputmode: 'tel' } : {}) }), t] as const); set(root, ...f.map(([, el, t]) => lab(t, el)), acts(btn('저장', () => { v = Object.fromEntries(f.map(([k, el]) => [k, el.value.trim()])); write('sos', v); view(); }), btn('그만두기', view, 'btn--line'))); }; view(); return [root];
}
async function storage(): Promise<Kids> {
  const e = await navigator.storage?.estimate?.().catch(() => null), mb = (n = 0) => `${(n / 1048576).toLocaleString(locale(), { maximumFractionDigits: 1 })}MB`, kept = await navigator.storage?.persisted?.().catch(() => false) ?? false;
  return [h('div', { class: 'tl-out', role: 'status' }, h('small', {}, '이 앱이 쓰는 공간'), h('b', {}, raw(e ? mb(e.usage) : '-')), e?.quota ? h('span', {}, raw(`${tr('쓸 수 있는 공간')} ${mb(e.quota)}`)) : null),
    actBtn('임시 파일 지우기', 'btn--block', async () => { if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k); toast('임시 파일을 지웠어요. 필요한 것은 다시 받아요.'); }), kept || !navigator.storage?.persist ? null : actBtn('기기가 마음대로 지우지 않게 하기', 'btn--line btn--block', async () => { toast(await navigator.storage.persist() ? '이제 공간이 모자라도 먼저 지우지 않아요.' : '이 기기가 허락하지 않았어요. 앱을 홈 화면에 추가하면 될 수 있어요.'); }), note('대화, 메모, 로그인은 지워지지 않아요. 다른 앱이 쓰는 공간은 휴대폰 설정에서 볼 수 있어요.')];
}
function paint(): Kids {
  const out = h('div', { class: 'tl-col' }); const go = async () => { const c = h('canvas', { width: 1080, height: 1350 }), g = c.getContext('2d')!; g.fillStyle = 'white'; g.fillRect(0, 0, 1080, 1350); const f = await (await import('../ui/pen.ts')).openPen(c); if (!f) return; const b = await createImageBitmap(f), v = h('canvas', { class: 'tl-pic', width: b.width, height: b.height, role: 'img', 'aria-label': '그린 그림' }); v.getContext('2d')!.drawImage(b, 0, 0); b.close(); const me = client;
    set(out, v, acts(actBtn('저장하기', '', () => saveFile(f.name, f)), me ? actBtn('톡으로 보내기', 'btn--line', async () => (await import('../talk/room-tools.ts')).openSendPicture(me, f, () => {})) : null)); };
  return [actBtn('새 그림 그리기', 'btn--block', go), out];
}

const hash = async (k: 'calcPanel' | 'moneyPanel') => (await import('../talk/hash.ts'))[k]();
/** 묶음: 문자열은 이미 있는 화면으로 가는 길 */
const GROUPS: [string, (Tool | [string, string, string])[]][] = [
  ['적어 두기', [{ id: 'notes', name: '메모와 할 일', em: '✍️', run: notes }, { id: 'habits', name: '습관', em: '🎯', run: habits }, { id: 'phrases', name: '자주 쓰는 글', em: '📋', run: phrases }, { id: 'paint', name: '그림판', em: '🎨', run: paint }, ['#/calendar', '달력', '📅'], ['#/clock', '시계·알람', '⏰'], ['#/memo', '녹음', '🎤'], ['#/ledger', '가계부', '💰']]],
  ['셈하기', [{ id: 'calc', name: '계산기', em: '🧮', run: () => hash('calcPanel') }, { id: 'units', name: '단위와 평수', em: '📏', run: units }, { id: 'money', name: '환율', em: '💵', run: () => hash('moneyPanel') }, { id: 'loan', name: '대출 이자', em: '🏛️', run: loans }]],
  ['카메라와 소리', [{ id: 'scan', name: '문서 스캐너', em: '📜', run: async () => (await import('../tools/scan.ts')).scanTool() }, { id: 'qr', name: 'QR 코드', em: '🎫', run: (off) => qrTool(off, qrMake) }, { id: 'loupe', name: '돋보기·거울', em: '🔍', run: loupeTool }, ['#/photos', '사진첩', '🖼️'], { id: 'read', name: '글 읽어 주기', em: '📗', run: reader }, { id: 'caption', name: '큰 자막', em: '📺', run: caption }, { id: 'noise', name: '소리 크기', em: '🔔', run: noiseTool }, ['#/interpret', '통역', '🌐']]],
  ['안전과 화면', [{ id: 'sos', name: '응급 정보', em: '🫀', run: sos }, { id: 'pass', name: '비밀번호 만들기', em: '🔢', run: pass }, { id: 'level', name: '수평계·나침반', em: '🧭', run: levelTool }, { id: 'light', name: '밝은 화면', em: '💡', run: light }, { id: 'warm', name: '눈 편한 화면', em: '🌕', run: warm }, ['#/simple', '큰 글씨', '🔤'], { id: 'storage', name: '저장공간', em: '📦', run: storage }, ['#/security', '보안 점검', '🧱']]],
];
export function toolsPage(id?: string): Page {
  const tool = id ? GROUPS.flatMap((g) => g[1]).find((x): x is Tool => !Array.isArray(x) && x.id === id) : undefined, ends: (() => void)[] = []; let el: HTMLElement | null = null, gone = false;
  const tile = (href: string, name: string, em: string) => routeOn(href) ? h('a', { href }, emoji3d(em, 32), h('span', {}, name)) : null;
  const build = () => { if (!tool) return h('div', { class: 'tl' }, ...GROUPS.map(([g, list]) => h('section', {}, h('h2', {}, g), h('div', { class: 'tl-grid' }, ...list.map((x) => Array.isArray(x) ? tile(x[0], x[1], x[2]) : tile(`#/tools/${x.id}`, x.name, x.em))))));
    const box = h('div', { class: 'tl tl-one' }, h('p', { class: 'muted', role: 'status' }, '여는 중')); void Promise.resolve(tool.run((f) => { if (gone) f(); else ends.push(f); })).then((k) => set(box, ...k), () => set(box, h('p', { role: 'status' }, '열지 못했어요. 인터넷을 확인하고 다시 열어 주세요.'))); return box; };
  const page = talkPage(tool?.name ?? '생활 도구', () => [el ??= build()]); return { ...page, dispose: () => { gone = true; page.dispose?.(); for (const f of ends) f(); } };
}
