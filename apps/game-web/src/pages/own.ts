/** 내 기록: 명함 보관함(#/namecards), 가계부(#/ledger), 반려동물(#/pets). 모두 이 기기에만 잠가 둔다 */
import { datePick } from '../ui/date-pick.ts';
import { saveFile } from '../ui/app-shell.ts';
import { APP_FONT } from '../ui/font.ts';
import { fullAddress, INFO, readInfo } from '../talk/terms.ts';
import { earn } from '../ui/earn.ts';
import '../club.css';
import '../own.css';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { shrinkKeep } from '../ui/image.ts';
import { openModal } from '../ui/modal.ts';
import { qrImg } from '../ui/qr.ts';
import { icBack } from '../ui/icons.ts';
import { talkPage } from '../talk/session.ts';
import { openForward } from '../talk/room-tools.ts';
import { friendsOf } from '../talk/friends.ts';
import type { MatrixClient, Msg } from '../talk/matrix.ts';
import { backup, box, restore, type BoxName } from '../talk/vault.ts';
import { BUDGET, CARD_FIELDS, CARD_LOOKS, CARD_TONES, cardLook, cardOf, CATS, cleanCard, cleanLog, cleanMoney, cleanPet, careOf, EVERY, findCards, INCOME, LOGS, moneyCsv, monthOf, NAMECARD, parseCard, pickCard, parseReceipt, petDue, toVcard, type Met, type CardField, type CardInfo, type CardLook, type Cat, type LogKind, type Money, type NameCard, type Pet, type PetLog } from '../talk/app/own.ts';
import { action, confirmAction, field } from './club.ts';
import { day } from '../life/day.ts';

export { day };
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
export const nice = (d: string) => new Date(`${d}T00:00`).toLocaleDateString(locale(), { month: 'long', day: 'numeric', weekday: 'short' });
export const pick = (label: string, o: Record<string, string>, v: string) => { const s = h('select', { class: 'inp', 'aria-label': label }, ...Object.entries(o).map(([k, t]) => h('option', { value: k }, t))); s.value = v; return s; };
export const dated = (label: string, v: string) => { const el = h('input', { class: 'inp', type: 'date', 'aria-label': label, value: v }); return { el, row: h('label', {}, label, el) }; };
const save = (name: string, blob: Blob) => void saveFile(name, blob).catch((e: Error) => toast(e.message, 'err'));
export const sheet = (title: string, ...nodes: (HTMLElement | null)[]) => openModal(h('div', { class: 'sheet club mr-form' }, h('h2', {}, title), ...nodes), { label: title });

/** 사진 한 장을 고르고, 글자를 읽을 수 있는 기기면 읽어서 넘긴다. 사진은 기기 밖으로 나가지 않는다 */
export function photoBox(label: string, src: string, read?: (text: string) => void, english = false) {
  const say = h('p', { class: 'bd-note', role: 'status', hidden: true }, '이 기기에서 글자를 읽고 있어요. 처음에는 몇 초 걸려요.'); let now = src; const img = h('img', { alt: label, hidden: !src, ...(src ? { src } : {}) }), input = h('input', { type: 'file', accept: 'image/*', hidden: true });
  type Eye = { detect(x: ImageBitmap): Promise<{ rawValue: string }[]> };
  const w = window as unknown as { BarcodeDetector?: new (o?: object) => Eye; TextDetector?: new () => Eye };
  input.addEventListener('change', () => void (async () => {
    const f = input.files?.[0]; input.value = ''; if (!f) return;
    try { now = await shrinkKeep(f); } catch { toast('15MB 이하 사진을 골라 주세요.', 'err'); return; }
    img.src = now; img.hidden = false; if (!read) return;
    const pic = await createImageBitmap(f).catch(() => null), see = async (K?: new (o?: object) => Eye, o?: object) => { try { return K && pic ? (await new K(o).detect(pic)).map((x) => x.rawValue).join('\n') : ''; } catch { return ''; } };
    const scan = async () => { if (!pic) return ''; say.hidden = false; try { return await (await import('../ui/ocr.ts')).readText(pic, english); } catch { return ''; } finally { say.hidden = true; } };
    const text = await see(w.BarcodeDetector, { formats: ['qr_code'] }) || await see(w.TextDetector) || await scan(); pic?.close();
    if (text.trim()) { read(text); toast('사진에서 읽은 글을 채웠어요. 틀린 곳이 없는지 봐 주세요.'); } else toast('사진에서 글자를 읽지 못했어요. 밝은 곳에서 가까이 찍거나 아래에 글자를 붙여 넣어 주세요.');
  })());
  const el = h('div', {}, img, h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => input.click() }, label), say, input);
  const paste = read ? (() => { const t = field('사진에서 복사한 글자', 8000, true); return h('details', {}, h('summary', {}, '글자를 붙여 넣어 채우기'), h('p', { class: 'bd-note' }, '휴대폰 사진첩에서 사진을 열고 글자를 길게 누르면 복사할 수 있어요.'), t, action('칸에 나눠 넣기', async () => { read(t.value); })); })() : null;
  return { el: h('div', {}, el, paste), value: () => now };
}
/** 기록을 불러와 그리는 화면. 새 소식이 와도 적던 글이 남도록 화면은 한 번만 만든다 */
export function ownPage<T extends { id: string }>(title: string, name: BoxName, draw: (c: MatrixClient, rows: T[], again: () => Promise<void>) => (HTMLElement | null)[]) {
  let root: HTMLElement | null = null;
  return talkPage(title, (c) => {
    if (root) return [root]; const me = c.session.userId, body = h('div', { class: 'club mr' }); root = body;
    const again = async () => {
      try {
        const { rows, bad } = await box<T>(me, name).all();
        set(body, ...draw(c, rows, again), bad ? h('p', { class: 'bd-note' }, `열지 못한 기록이 ${bad}개 있어요. 백업 파일이 있으면 가져와 주세요.`) : null, h('p', { class: 'bd-note' }, '이 기록은 이 휴대폰(브라우저)에만 잠가 두고 서버로 보내지 않아요. 브라우저 기록을 지우면 함께 사라지니 가끔 백업해 주세요.'),
          h('div', { class: 'mr-acts' }, action('백업 파일 만들기', async () => {
            const p = h('input', { class: 'inp', type: 'password', autocomplete: 'new-password', 'aria-label': '백업 비밀번호', placeholder: '백업 비밀번호 (여덟 글자 이상)' }), m = sheet('백업 파일 만들기', h('p', { class: 'bd-note' }, '명함, 가계부, 반려동물, 식물, 하루 기록을 모두 담아요. 비밀번호를 잊으면 열 수 없어요.'), p, action('만들기', async () => { save(`까까바톡-내기록-${day()}.kkb`, await backup(me, p.value)); m.close(); toast('백업 파일을 만들었어요.'); }, 'btn--primary'));
          }), action('백업 가져오기', async () => {
            const f = h('input', { type: 'file', 'aria-label': '백업 파일' }), p = h('input', { class: 'inp', type: 'password', autocomplete: 'off', 'aria-label': '백업 비밀번호', placeholder: '백업 비밀번호' }), m = sheet('백업 가져오기', f, p, action('가져오기', async () => { const x = f.files?.[0]; if (!x) throw new Error('백업 파일을 골라 주세요.'); const n = await restore(me, p.value, x); m.close(); toast(`${n}개를 가져왔어요.`); await again(); }, 'btn--primary'));
          })));
      } catch (e) { set(body, h('p', { class: 'bd-empty' }, e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '이 브라우저에서는 기록을 열 수 없어요.')); }
    };
    void again(); return [body];
  });
}

/* ── 명함 ── */
/** 연락처 줄과 앞 글자 */
const LINES: [CardField, string][] = [['address', 'A.'], ['phone', 'M.'], ['tel', 'T.'], ['email', 'E.'], ['web', 'W.'], ['sns', 'S.']];
/** 명함 한 장: 로고, 이름과 영문 이름, 직함, 연락처, 오른쪽 아래 회사, 오른쪽 색 띠. 대화방, 보관함, 만들기 화면이 함께 쓴다 */
const paper = (c: CardInfo & CardLook) => { const l = LINES.filter(([k]) => c[k]); return h('div', { class: 'mr-card', 'data-look': c.look, 'data-tone': c.tone },
  c.logo ? h('img', { src: c.logo, alt: '' }) : null, h('b', {}, raw(c.name), c.en ? h('span', {}, raw(c.en)) : null), c.title ? h('small', {}, raw(c.title)) : null,
  l.length ? h('dl', {}, ...l.flatMap(([k, t]) => [h('dt', {}, h('span', { 'aria-hidden': 'true' }, raw(t)), h('span', { class: 'sr-only' }, CARD_FIELDS[k])), h('dd', {}, raw(c[k]))])) : null, c.company ? h('i', {}, raw(c.company)) : null); };
/** 명함 그림(QR 포함): 화면의 명함과 같은 색과 배치로 그림판에 그린다 */
async function cardPng(x: CardInfo & CardLook): Promise<Blob> {
  const { default: qrcode } = await import('qrcode-generator'), q = qrcode(0, 'M'); q.addData(toVcard(x)); q.make();
  const W = 1000, H = 600, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!, el = paper(x); el.hidden = true; document.body.append(el);
  const css = getComputedStyle(el), v = (k: string) => css.getPropertyValue(k).trim(), [bg, ink, sub, role, from, to] = ['--nc-bg', '--nc-ink', '--nc-sub', '--nc-role', '--nc-a', '--nc-b'].map(v) as [string, string, string, string, string, string];
  const say = (t: string, at: number, y: number, max: number, w: number, size: number, color: string) => { g.font = `${w} ${size}px ${APP_FONT}`; g.fillStyle = color; let s = t; while (s.length > 1 && g.measureText(s).width > max) s = `${s.slice(0, -2)}…`; g.fillText(s, at, y); return g.measureText(s).width; };
  const pic = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };
  g.fillStyle = bg; g.fillRect(0, 0, W, H); const bar = g.createLinearGradient(0, 0, 0, H); bar.addColorStop(0, from); bar.addColorStop(1, to); g.fillStyle = bar; g.fillRect(W - 20, 0, 20, H);
  let y = 150; if (x.logo) { const i = await pic(x.logo), k = Math.min(300 / i.width, 110 / i.height); g.drawImage(i, 60, 50, i.width * k, i.height * k); y = 246; }
  const n = say(x.name, 60, y, 560, 800, 58, ink); if (x.en) say(x.en, 60 + n + 20, y, 660 - n, 700, 34, ink); if (x.title) say(x.title, 60, y += 48, 640, 700, 30, role);
  y += 62; for (const [k, t] of LINES) if (x[k]) { say(t, 60, y, 40, 400, 26, sub); say(x[k], 104, y, k === 'address' ? 820 : 560, 400, 26, sub); y += 42; }
  if (x.company) { g.textAlign = 'right'; say(x.company, W - 60, H - 40, 300, 700, 26, role); g.textAlign = 'left'; }
  g.fillStyle = 'white'; g.fillRect(W - 252, 44, 192, 192); g.drawImage(await pic(q.createDataURL(6, 2)), W - 246, 50, 180, 180); el.remove();
  return new Promise((ok, no) => cv.toBlob((b) => b ? ok(b) : no(new Error('그림을 만들지 못했어요.')), 'image/png'));
}
/** 로고 그림을 명함에 맞게 줄인다. 메시지로도 보내므로 작게 */
async function smallLogo(f: File): Promise<string> {
  const p = await createImageBitmap(f).catch(() => null); if (!p) throw new Error('그림을 열지 못했어요. 다른 그림을 골라 주세요.');
  for (const [w, t] of [[320, 'image/webp'], [200, 'image/webp'], [160, 'image/jpeg']] as const) {
    const k = Math.min(1, w / p.width, w / 2 / p.height), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(p.width * k)); cv.height = Math.max(1, Math.round(p.height * k)); const g = cv.getContext('2d')!;
    if (t === 'image/jpeg') { g.fillStyle = 'white'; g.fillRect(0, 0, cv.width, cv.height); } g.drawImage(p, 0, 0, cv.width, cv.height); const out = cardLook({ logo: cv.toDataURL(t, .85) }).logo; if (out) return out;
  }
  throw new Error('그림이 너무 복잡해요. 더 단순한 로고를 골라 주세요.');
}
/** 휴대폰 공유 창으로 명함 그림과 연락처 파일을 보낸다. 보내기 전에 전화·이메일을 넣을지 고른다 */
function shareCard(mine: CardInfo & CardLook) {
  const ph = h('input', { type: 'checkbox', checked: !!(mine.phone || mine.tel) }) as HTMLInputElement, em = h('input', { type: 'checkbox', checked: !!mine.email }) as HTMLInputElement;
  const files = async () => { const x = { ...mine, ...pickCard(mine, { phone: ph.checked, email: em.checked }) }, name = (x.name || 'card').replace(/[\\/:*?"<>|]/g, ''); return { x, png: new File([await cardPng(x)], `${name}.png`, { type: 'image/png' }), vcf: new File([toVcard(x)], `${name}.vcf`, { type: 'text/vcard' }) }; };
  const m = sheet('다른 앱·SNS로 보내기', h('label', { class: 'talk-check' }, ph, '전화번호 넣기'), h('label', { class: 'talk-check' }, em, '이메일 넣기'), h('p', { class: 'muted' }, '명함 그림(QR 포함)과 연락처 파일을 보내요.'),
    h('div', { class: 'mr-acts' }, action('공유 창 열기', async () => {
      const f = await files(), data = { files: [f.png, f.vcf], title: f.x.name, text: [f.x.name, f.x.company, f.x.sns || f.x.web].filter(Boolean).join(' · ') };
      if (navigator.canShare?.(data)) { try { await navigator.share(data); m.close(); } catch { /* 닫음 */ } return; }
      if (navigator.share) { try { await navigator.share({ title: data.title, text: data.text }); m.close(); } catch { /* 닫음 */ } return; }
      await saveFile(f.png.name, f.png); toast('이 기기는 공유 창이 없어 그림으로 저장했어요.');
    }, 'btn--primary'), action('그림 저장', async () => { const f = await files(); await saveFile(f.png.name, f.png); toast('명함 그림을 저장했어요.'); }), action('연락처 파일 저장', async () => { const f = await files(); await saveFile(f.vcf.name, f.vcf); })));
}
const face = (c: { name: string; photo?: string }) => c.photo ? h('img', { src: c.photo, alt: '' }) : h('span', { class: 'mr-face', 'aria-hidden': 'true' }, raw(c.name.slice(0, 1)));
const plain = (c: NameCard) => Object.fromEntries((Object.keys(CARD_FIELDS) as CardField[]).filter((k) => c[k]).map((k) => [k, c[k]]).concat(Object.entries(cardLook(c as unknown as Record<string, unknown>)).filter(([, v]) => v)));
function editCard(c: MatrixClient, old: Partial<NameCard>, again: () => Promise<void>) {
  const f = Object.fromEntries((Object.keys(CARD_FIELDS) as CardField[]).map((k) => { const el = h('input', { class: 'inp', 'aria-label': CARD_FIELDS[k], maxlength: 120, value: old[k] ?? '', ...(k === 'phone' || k === 'tel' ? { type: 'tel' } : {}) }); return [k, el]; })) as Record<CardField, HTMLInputElement>;
  const tags = field('꼬리표 (쉼표로 나눠 적기)', 160), memo = field('메모', 500, true), friends = Object.keys(friendsOf(c).friends), user = pick('톡 친구와 잇기', { '': '잇지 않음', ...Object.fromEntries(friends.map((u) => [u, u.slice(1).split(':')[0]!])) }, friends.includes(old.user ?? '') ? old.user! : ''); tags.value = (old.tags ?? []).join(', '); memo.value = old.memo ?? ''; memo.rows = 2;
  const pic = photoBox(old.mine ? '내 사진 고르기' : '명함 찍기·고르기', old.photo ?? '', old.mine ? undefined : (t) => { for (const [k, v] of Object.entries(parseCard(t))) if (v) f[k as CardField].value = v; }, true);
  const [bm, bd] = (old.birth ?? '').split('-'), nums = (n: number, t: string) => Object.fromEntries([['', t], ...Array.from({ length: n }, (_, i) => [String(i + 1).padStart(2, '0'), `${i + 1}${t}`])]), month = pick('생일 달', nums(12, '월'), bm ?? ''), date = pick('생일 날', nums(31, '일'), bd ?? ''), every = pick('안부 알림', Object.fromEntries(Object.entries(EVERY).map(([k, v]) => [k, v])), String(old.every ?? 0)), metOn = dated('만난 날', day()), metAt = field('만난 곳', 60);
  // 내 명함은 모양을 고르고, 적는 대로 바로 보인다
  const now = cardLook(old as Record<string, unknown>), show = h('div', {}), draw = () => set(show, paper({ ...Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value.trim()])) as CardInfo, ...now, name: f.name.value.trim() || tr('이름') }));
  const pills = <K extends 'look' | 'tone'>(key: K, list: Record<string, string>, label: string) => { const el = h('div', { class: key === 'look' ? 'pc-pills' : 'mr-tones', role: 'group', 'aria-label': label }, ...Object.entries(list).map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(now[key] === v), ...(key === 'tone' ? { 'aria-label': t, 'data-tone': v } : {}), onclick: (e: Event) => { now[key] = v as CardLook[K]; for (const x of el.children) x.setAttribute('aria-pressed', String(x === e.currentTarget)); draw(); } }, key === 'look' ? t : null))); return el; };
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true }), drop = action('로고 빼기', async () => { now.logo = ''; drop.hidden = true; draw(); }); drop.hidden = !now.logo;
  file.addEventListener('change', () => { const x = file.files?.[0]; file.value = ''; if (x) void smallLogo(x).then((v) => { now.logo = v; drop.hidden = false; draw(); }, (e: Error) => toast(e.message, 'err')); });
  const look = old.mine ? h('div', { class: 'mr' }, show, pills('look', CARD_LOOKS, '명함 바탕'), pills('tone', CARD_TONES, '명함 색'), h('div', { class: 'mr-acts' }, action('로고 고르기', async () => file.click()), drop, file)) : null;
  if (look) { for (const el of Object.values(f)) el.addEventListener('input', draw); draw(); }
  const m = sheet(old.mine ? '내 명함' : old.id ? '명함 고치기' : '명함 넣기', look, old.mine ? null : pic.el, ...(Object.keys(CARD_FIELDS) as CardField[]).map((k) => h('label', {}, CARD_FIELDS[k], f[k])), old.mine ? null : tags, old.mine || !friends.length ? null : h('label', {}, '톡 친구와 잇기', user), old.mine ? null : memo, old.mine ? null : h('div', { class: 'mr-two' }, h('label', {}, '생일', h('span', {}, month, date)), h('label', {}, '안부 알림', every)), old.mine || old.id ? null : h('div', { class: 'mr-two' }, metOn.row, metAt),
    action('저장', async () => {
      const row = cleanCard({ ...old, ...now, ...Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value])), tags: tags.value.split(','), memo: memo.value, photo: pic.value(), user: user.value, birth: month.value && date.value ? `${month.value}-${date.value}` : '', every: every.value, met: old.id || old.mine ? old.met : metAt.value.trim() ? [{ d: metOn.el.value, place: metAt.value }] : [] }); if (!row.name) throw new Error('이름을 적어 주세요.');
      await box<NameCard>(c.session.userId, 'card').put(row); m.close(); toast('저장했어요.'); void earn('card'); if (row.birth || row.every) try { localStorage.setItem(`kkb-care:${c.session.userId}`, '1'); } catch { /* 알림만 못 한다 */ } await again();
    }, 'btn--primary'));
}
/** 만나거나 연락한 기록 더하기 */
async function addMet(c: MatrixClient, x: NameCard, met: Met) { await box<NameCard>(c.session.userId, 'card').put(cleanCard({ ...x, met: [met, ...x.met] } as unknown as Record<string, unknown>)); }
function metForm(c: MatrixClient, x: NameCard, again: () => Promise<void>) {
  const on = dated('날짜', day()), at = field('만난 곳', 60), note = field('나눈 이야기', 200, true); note.rows = 2;
  const m = sheet('만난 기록 적기', on.row, at, note, action('저장', async () => { if (!at.value.trim() && !note.value.trim()) throw new Error('만난 곳이나 나눈 이야기를 적어 주세요.'); await addMet(c, x, { d: on.el.value || day(), place: at.value, note: note.value }); m.close(); toast('저장했어요.'); await again(); }, 'btn--primary'));
}
function viewCard(c: MatrixClient, x: NameCard, again: () => Promise<void>) {
  const call = (n: string) => h('a', { class: 'btn', href: `tel:${n.replace(/[^\d+]/g, '')}` }, '전화'), m = sheet('명함', paper(x), x.photo ? h('img', { src: x.photo, alt: '명함 사진' }) : null, x.tags.length ? h('p', {}, raw(x.tags.map((t) => `#${t}`).join(' '))) : null, x.memo ? h('p', {}, raw(x.memo)) : null, x.birth || x.every ? h('p', { class: 'bd-note' }, ...(x.birth ? [h('span', {}, '생일 '), raw(new Date(`2000-${x.birth}T00:00`).toLocaleDateString(locale(), { month: 'long', day: 'numeric' })), raw(x.every ? ' · ' : '')] : []), x.every ? h('span', {}, `안부 ${EVERY[x.every as 1]}`) : null) : null,
    h('section', { class: 'mr-met' }, h('h3', {}, '만난 기록'), x.met?.length ? h('ul', {}, ...x.met.map((e) => h('li', {}, h('time', {}, raw(new Date(`${e.d}T00:00`).toLocaleDateString(locale()))), h('b', {}, raw(e.place)), e.note ? h('p', {}, raw(e.note)) : null))) : h('p', { class: 'bd-note' }, '언제 어디서 만났는지 적어 두면 다음에 떠올리기 쉬워요.'), action('만난 기록 적기', async () => { m.close(); metForm(c, cleanCard(x as unknown as Record<string, unknown>), again); }))
    ,    h('div', { class: 'mr-acts' }, x.phone || x.tel ? call(x.phone || x.tel) : null, x.phone ? h('a', { class: 'btn btn--ghost', href: `sms:${x.phone.replace(/[^\d+]/g, '')}` }, '문자') : null, x.email ? h('a', { class: 'btn btn--ghost', href: `mailto:${encodeURIComponent(x.email)}` }, '이메일') : null,
      x.user ? action('톡 보내기', async () => { const id = await c.openDm(x.user); m.close(); location.hash = `#/talk/r/${encodeURIComponent(id)}`; }) : null, action('휴대폰 연락처로', async () => { save('명함.vcf', new Blob([toVcard(x)], { type: 'text/vcard' })); }),
      action('고치기', async () => { m.close(); editCard(c, x, again); }), action('지우기', async () => confirmAction('이 명함을 지울까요? 되돌릴 수 없어요.', async () => { await box<NameCard>(c.session.userId, 'card').del(x.id); m.close(); await again(); }))));
}
export function namecardsPage() {
  let tab = 'box', q = '', tag = '';
  return ownPage<NameCard>('명함', 'card', (c, rows, again) => {
    const mine = rows.find((x) => x.mine), nav = h('nav', { class: 'pc-pills', 'aria-label': '명함' }, ...[['box', `받은 명함 ${rows.filter((x) => !x.mine).length}`], ['me', '내 명함']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k!; void again(); } }, t)));
    if (tab === 'me') return [nav, ...(mine ? [paper(mine), h('div', { class: 'mr-qr' }, qrImg(toVcard(mine), '내 명함 QR 코드', 200), h('small', {}, '휴대폰 카메라로 찍으면 연락처에 저장돼요')),
      h('div', { class: 'mr-acts' }, action('톡으로 보내기', async () => openForward(c, { id: '', sender: c.session.userId, ts: Date.now(), body: `${mine.name}님의 명함`, content: { msgtype: 'm.text', body: `📇 ${[mine.name, mine.company, mine.title, mine.phone, mine.email].filter(Boolean).join(' / ')}`, [NAMECARD]: plain(mine) } } as unknown as Msg), 'btn--primary'), action('다른 앱·SNS로 보내기', async () => shareCard(mine)), action('고치기', async () => editCard(c, mine, again)))]
      : [h('p', { class: 'bd-empty' }, '내 명함을 만들어 두면 QR이나 톡으로 바로 건넬 수 있어요.'), action('내 명함 만들기', async () => { const my = readInfo(c.account.get(INFO)); editCard(c, { mine: true, name: my.name || c.me.name, phone: my.phone, address: fullAddress(my) }, again); }, 'btn--primary')])];
    const list = h('ul', { class: 'mr-list' }), find = field('이름, 회사, 전화로 찾기', 60), tags = [...new Set(rows.flatMap((x) => x.tags))].slice(0, 20); find.type = 'search'; find.value = q; if (!tags.includes(tag)) tag = '';
    const show = () => { const got = findCards(rows, q, tag); set(list, ...(got.length ? got.map((x) => h('li', {}, h('button', { class: 'mr-row', type: 'button', onclick: () => viewCard(c, x, again) }, face(x), h('span', {}, h('b', {}, raw(x.name)), h('small', {}, raw([x.company, x.title].filter(Boolean).join(' ') || x.phone)))))) : [h('li', { class: 'bd-empty' }, rows.some((x) => !x.mine) ? '찾는 명함이 없어요.' : '받은 명함을 찍어서 모아 보세요.')])); };
    find.oninput = () => { q = find.value; show(); }; show();
    const care = careOf(rows, day()).slice(0, 5);
    return [nav, action('명함 넣기', async () => editCard(c, {}, again), 'btn--primary'), care.length ? h('section', { class: 'mr-care' }, h('h2', {}, '챙길 사람'), h('ul', { class: 'mr-list' }, ...care.map((k) => h('li', {}, h('button', { class: 'mr-row', type: 'button', onclick: () => viewCard(c, k.card, again) }, face(k.card), h('span', {}, h('b', {}, raw(k.card.name)), h('small', {}, k.kind === 'birthday' ? (k.left ? `생일 ${k.left}일 전` : '오늘 생일이에요') : '안부 전할 때가 됐어요'))), k.kind === 'hello' ? action('연락했어요', async () => { await addMet(c, cleanCard(k.card as unknown as Record<string, unknown>), { d: day(), place: tr('안부 연락'), note: '' }); await again(); }, 'btn--sm') : null)))) : null, find, tags.length ? h('div', { class: 'pc-pills' }, ...tags.map((t) => h('button', { type: 'button', 'aria-pressed': String(tag === t), onclick: () => { tag = tag === t ? '' : t; void again(); } }, raw(`#${t}`)))) : null, list];
  });
}
/** 대화방에 온 명함 카드 */
export function nameCard(c: MatrixClient, m: Msg): HTMLElement | null {
  const v = m.deleted ? null : cardOf(m.content); if (!v) return null;
  return h('div', { class: 'mr' }, paper(v), m.sender === c.session.userId ? null : action('명함 보관함에 담기', async () => { await box<NameCard>(c.session.userId, 'card').put(cleanCard({ ...v, id: `c${m.id.replace(/[^\w-]/g, '')}`.slice(0, 64), user: m.sender })); toast('담았어요.'); }));
}

/* ── 가계부 ── */
function editMoney(c: MatrixClient, old: Partial<Money>, again: () => Promise<void>) {
  const amount = field('금액 (원)', 15), memo = field('어디에 썼나요?', 100), date = dated('날짜', old.date ?? day()), cat = pick('종류', CATS, old.cat ?? 'food'); amount.inputMode = 'numeric'; amount.value = old.amount ? old.amount.toLocaleString('ko-KR') : ''; memo.value = old.memo ?? '';
  const pic = photoBox('영수증 찍기·고르기', old.photo ?? '', (t) => { const r = parseReceipt(t); if (r.amount) amount.value = r.amount.toLocaleString('ko-KR'); if (r.date) date.el.value = r.date; if (r.memo) memo.value = r.memo; });
  const store = box<Money>(c.session.userId, 'money'), m = sheet(old.id ? '고치기' : '적기', amount, cat, memo, date.row, pic.el, action('저장', async () => { await store.put(cleanMoney({ ...old, amount: amount.value, memo: memo.value, date: date.el.value, cat: cat.value, photo: pic.value() })); m.close(); toast('저장했어요.'); void earn('money'); await again(); }, 'btn--primary'),
    old.id ? action('지우기', async () => confirmAction('이 기록을 지울까요?', async () => { await store.del(old.id!); m.close(); await again(); })) : null);
}
export function ledgerPage() {
  const at = new Date(); at.setDate(1);
  return ownPage<Money>('가계부', 'money', (c, rows, again) => {
    const ym = day(at).slice(0, 7), s = monthOf(rows, ym), move = (n: number) => { at.setMonth(at.getMonth() + n); void again(); };
    return [h('div', { class: 'mr-month' }, h('button', { class: 'btn btn--ghost', type: 'button', 'aria-label': '지난달', onclick: () => move(-1) }, icBack()), h('b', {}, at.toLocaleDateString(locale(), { year: 'numeric', month: 'long' })), h('button', { class: 'btn btn--ghost', type: 'button', 'aria-label': '다음 달', onclick: () => move(1) }, icBack())),
      h('section', { class: 'mr-sum' }, h('div', {}, h('span', {}, '나간 돈'), h('strong', {}, won(s.out))), h('div', {}, h('span', {}, '들어온 돈'), h('strong', {}, won(s.in))), s.budget ? h('progress', { max: 100, value: Math.min(100, Math.round(s.out / s.budget * 100)), 'aria-label': '예산 쓴 만큼' }) : null, s.budget ? h('p', {}, s.left >= 0 ? `예산 ${won(s.budget)} 가운데 ${won(s.left)} 남았어요` : `예산보다 ${won(-s.left)} 더 썼어요`) : null),
      h('div', { class: 'mr-acts' }, action('적기', async () => editMoney(c, {}, again), 'btn--primary'), action('한 달 예산', async () => {
        const n = field('한 달 예산 (원, 비우면 없앰)', 15); n.inputMode = 'numeric'; n.value = s.budget ? String(s.budget) : '';
        const store = box<Money>(c.session.userId, 'money'), m = sheet('한 달 예산', n, action('저장', async () => { if (!n.value.trim()) await store.del(BUDGET); else await store.put({ ...cleanMoney({ amount: n.value, date: day(), cat: 'etc' }), id: BUDGET, budget: cleanMoney({ amount: n.value, date: day() }).amount }); m.close(); await again(); }, 'btn--primary'));
      }), rows.length ? action('표로 저장', async () => save(`가계부-${day()}.csv`, new Blob([moneyCsv(rows)], { type: 'text/csv' }))) : null),
      s.by.length ? h('section', {}, h('h2', {}, '어디에 많이 썼나요'), ...s.by.slice(0, 6).map(([k, n]) => h('p', { class: 'mr-bar' }, h('span', {}, CATS[k]), h('span', {}, won(n)), h('progress', { max: 100, value: Math.round(n / s.out * 100), 'aria-hidden': 'true' })))) : null,
      h('ul', { class: 'mr-list' }, ...(s.list.length ? s.list.map((x) => h('li', {}, h('button', { class: 'mr-row', type: 'button', onclick: () => editMoney(c, x, again) }, x.photo ? h('img', { src: x.photo, alt: '' }) : h('span', { class: 'mr-face', 'aria-hidden': 'true' }, CATS[x.cat].slice(0, 1)), h('span', {}, h('b', {}, x.memo ? raw(x.memo) : CATS[x.cat]), h('small', {}, `${nice(x.date)} · `, CATS[x.cat])), h('strong', {}, `${INCOME.includes(x.cat as Cat) ? '+' : '-'}${won(x.amount)}`)))) : [h('li', { class: 'bd-empty' }, '이달 기록이 없어요. 영수증을 찍어 시작해 보세요.')]))];
  });
}

/* ── 반려동물 ── */
export function petsPage() {
  let at = '';
  return ownPage<Pet | PetLog>('반려동물', 'pet', (c, rows, again) => {
    const store = box<Pet | PetLog>(c.session.userId, 'pet'), pets = rows.filter((x): x is Pet => x.t === 'pet'), pet = pets.find((x) => x.id === at) ?? pets[0], logs = rows.filter((x): x is PetLog => x.t === 'log' && x.pet === pet?.id).sort((a, b) => b.date.localeCompare(a.date));
    const editPet = (old?: Pet) => {
      const name = field('이름', 20), kind = field('종류 (예: 푸들)', 20), birth = datePick('태어난 날', old?.birth ?? ''), pic = photoBox('사진 고르기', old?.photo ?? ''); name.value = old?.name ?? ''; kind.value = old?.kind ?? '';
      const m = sheet(old ? '고치기' : '가족 더하기', name, kind, h('div', { class: 'field' }, '태어난 날 (선택)', birth.el), pic.el, action('저장', async () => { const x = cleanPet({ ...old, name: name.value, kind: kind.value, birth: birth.value(), photo: pic.value() }); await store.put(x); at = x.id; m.close(); await again(); }, 'btn--primary'),
        old ? action('지우기', async () => confirmAction(`${old.name}의 기록을 모두 지울까요? 되돌릴 수 없어요.`, async () => { for (const x of logs) await store.del(x.id); await store.del(old.id); m.close(); await again(); })) : null);
    };
    const editLog = (old?: PetLog) => {
      const kind = pick('무엇을 적을까요?', LOGS, old?.kind ?? 'weight'), date = dated('날짜', old?.date ?? day()), value = field('', 8), next = dated('다음에 갈 날 (선택)', old?.next ?? ''), note = field('메모', 1000, true), pic = photoBox('사진 고르기', old?.photo ?? ''); value.inputMode = 'decimal'; value.value = old?.value ? String(old.value) : ''; note.value = old?.note ?? ''; note.rows = 2;
      const fit = () => { const k = kind.value as LogKind, unit = { weight: '몸무게 (kg)', walk: '걸은 시간 (분)', meal: '먹은 양 (g)' }[k as string]; value.hidden = !unit; value.placeholder = unit ?? ''; value.setAttribute('aria-label', unit ?? ''); next.row.hidden = k !== 'shot' && k !== 'vet'; }; kind.onchange = fit; fit();
      const m = sheet(old ? '고치기' : '기록하기', kind, value, date.row, next.row, note, pic.el, action('저장', async () => { await store.put(cleanLog({ ...old, pet: pet!.id, kind: kind.value, date: date.el.value, value: value.hidden ? 0 : value.value, next: next.row.hidden ? '' : next.el.value, note: note.value, photo: pic.value() })); m.close(); void earn('pet'); await again(); }, 'btn--primary'), old ? action('지우기', async () => confirmAction('이 기록을 지울까요?', async () => { await store.del(old.id); m.close(); await again(); })) : null);
    };
    if (!pet) return [h('p', { class: 'bd-empty' }, '함께 사는 동물의 몸무게, 산책, 예방접종을 적어 두세요.'), action('가족 더하기', async () => editPet(), 'btn--primary')];
    const due = petDue(logs, pet.id), weights = logs.filter((x) => x.kind === 'weight'), gap = weights.length > 1 ? Math.round((weights[0]!.value - weights[1]!.value) * 100) / 100 : 0, unit = (x: PetLog) => x.kind === 'weight' ? `${x.value}kg` : x.value ? `${x.value}${x.kind === 'walk' ? '분' : 'g'}` : '';
    return [h('div', { class: 'pc-pills' }, ...pets.map((x) => h('button', { type: 'button', 'aria-pressed': String(x === pet), onclick: () => { at = x.id; void again(); } }, raw(x.name))), h('button', { type: 'button', onclick: () => editPet() }, '+ 가족')),
      h('button', { class: 'mr-row', type: 'button', onclick: () => editPet(pet) }, face(pet), h('span', {}, h('b', {}, raw(pet.name)), h('small', {}, raw([pet.kind, pet.birth && `${pet.birth} 출생`].filter(Boolean).join(' · ') || '눌러서 고치기'))), weights[0] ? h('strong', {}, `${weights[0].value}kg${gap ? ` (${gap > 0 ? '+' : ''}${gap})` : ''}`) : null),
      ...due.map((x) => h('p', { class: 'mr-due' }, h('b', {}, LOGS[x.kind]), x.next < day() ? `${nice(x.next)}이 지났어요` : x.next === day() ? '오늘이에요' : `${nice(x.next)}에 가요`)), action('기록하기', async () => editLog(), 'btn--primary'),
      h('ul', { class: 'mr-list' }, ...(logs.length ? logs.slice(0, 200).map((x) => h('li', {}, h('button', { class: 'mr-row', type: 'button', onclick: () => editLog(x) }, x.photo ? h('img', { src: x.photo, alt: '' }) : h('span', { class: 'mr-face', 'aria-hidden': 'true' }, LOGS[x.kind].slice(0, 1)), h('span', {}, h('b', {}, LOGS[x.kind]), h('small', {}, `${nice(x.date)}${x.note ? ' · ' : ''}`, raw(x.note.slice(0, 80)))), h('strong', {}, unit(x))))) : [h('li', { class: 'bd-empty' }, '첫 기록을 남겨 보세요.')]))];
  });
}
