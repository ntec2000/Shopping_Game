/**
 * 노래방(#/sing): 유튜브 반주를 공식 플레이어로 틀고, 친구가 휴대폰으로 QR을 찍어 예약한다.
 * 예약 목록은 이 노래방에 들어온 사람끼리의 방에만 있다. 노래 소리는 이 기기에서만 듣고 어디에도 보내거나 저장하지 않는다.
 * 유튜브 영상을 보는 것으로는 포인트를 주지 않는다(유튜브 규칙).
 */
import '../club.css';
import './karaoke.css';
import { api } from '../api/index.ts';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { mediaGate } from '../ui/media-gate.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { qrImg } from '../ui/qr.ts';
import { ytPlayer, ytWhy } from '../ui/yt-player.ts';
import { message, paint, talkPage, txnId } from '../talk/session.ts';
import { KIND, kindOf, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { book, COS, findTracks, guess, KARAOKE, KINDS, lineAt, MAX_EACH, noteAt, NOW, ofCo, order, readSheet, Score, SHUT, singers, SONG, VoiceScore, ytId, type Live, type Sheet, type Song, type Track } from '../talk/app/karaoke.ts';
import { SONGS } from '../talk/app/karaoke-songs.ts';
import { midiOf, noteName, pitchOf } from '../games/sing-rules.ts';
import { action, confirmAction, events, ownerOf, str } from './club.ts';
import { nameOf } from './post-card.ts';
import { modeBar } from './mr.ts';
import { MR_SONGS } from '../talk/app/mr-songs.ts';

const DONE = 'com.kkakkabatalk.singdone', CODE = /^[a-z0-9]{12}$/, aliasOf = (code: string, me: string) => `#kkbsing-${code}:${me.split(':').slice(1).join(':')}`;
const newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map((x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
const codeOf = (r: Room) => /^#kkbsing-([a-z0-9]{12}):/.exec(str(stateOf(r, 'm.room.canonical_alias').alias, 300))?.[1] ?? '';
const hostOf = (r: Room) => ownerOf(r);
const live = (r: Room) => !r.invite && kindOf(r) === KARAOKE && stateOf(r, NOW).over !== true;
const roomBody = (me: string, code: string) => ({ name: '노래방', preset: 'public_chat', visibility: 'private', room_alias_name: `kkbsing-${code}`, initial_state: [{ type: KIND, state_key: '', content: { kind: KARAOKE } }, { type: NOW, state_key: '', content: { fair: true } }],
  power_level_content_override: { users: { [me]: 100 }, events_default: 0, state_default: 100, invite: 0, redact: 50 } });

export function karaokePage(code = ''): ReturnType<typeof talkPage> {
  let c0: MatrixClient | null = null, joinedFor = '', failed = '', busy = false, playingKey = '', solo: Song[] = [], soloDone = new Set<string>(), soloNow = '', soloFair = true, soloMine = 1, sheet: Sheet | null = null, sheetFor = '', older = '', gone = false;
  const player = ytPlayer((e) => { if (e.kind === 'list') { void grew(e.ids); return; } if (filling) { if (e.kind === 'error') fillNext(); return; } if (e.kind === 'play') played = true; if (e.kind === 'end' && played) finish(); if (e.kind === 'error') { const s = cur(); if (s && !retried && ![2, 100, 101, 150].includes(e.code)) { retried = true; player.clear(); player.load(s.id, s.title); return; } why.hidden = false; set(why, h('p', { role: 'alert' }, ytWhy(e.code)), h('div', { class: 'kr-two' }, h('a', { class: 'btn btn--line', href: `https://www.youtube.com/watch?v=${encodeURIComponent(cur()?.id ?? '')}`, target: '_blank', rel: 'noopener' }, '유튜브에서 열기'), action('다음 곡', next, 'btn--primary'))); } });
  const why = h('div', { class: 'kr-why', hidden: true }), stage = h('div', { class: 'kr-stage' }, h('p', { class: 'kr-idle' }, '노래를 예약하면 여기에서 반주가 나와요')), nowBox = h('div', { class: 'kr-now', 'aria-live': 'polite' }), findBox = h('section', { class: 'kr-find' }), hits = h('ul', { class: 'kr-hits' }), listBox = h('section', { class: 'kr-list' }), pastBox = h('section', { class: 'kr-past', hidden: true }), withBox = h('section', { class: 'kr-with' }), singBox = h('section', { class: 'kr-sing', hidden: true }), root = h('div', { class: 'club kr' });
  const input = h('input', { class: 'inp', type: 'search', maxlength: 60, placeholder: '가수나 노래 이름', 'aria-label': '가수나 노래 이름', enterkeyhint: 'search' }) as HTMLInputElement;
  const room = (): Room | undefined => c0 ? [...c0.rooms.values()].find((r) => live(r) && (code ? codeOf(r) === code : hostOf(r) === c0!.session.userId)) : undefined;
  const isHost = () => { const r = room(); return !code && !r || !!r && hostOf(r) === c0!.session.userId; };

  /* 예약: 혼자면 이 화면에만, 친구와 함께면 방에 */
  const all = (): Song[] => { const r = room(); return r ? events(r).filter((e) => e.type === SONG && !e.redacted && ytId(str(e.content.id, 11))).map((e) => ({ key: e.event_id, id: str(e.content.id, 11), title: str(e.content.title, 100) || '노래', who: e.sender, ts: e.origin_server_ts })) : solo; };
  const doneSet = () => { const r = room(); return r ? new Set(events(r).filter((e) => e.type === DONE && e.sender === hostOf(r)).map((e) => str(e.content.ref, 300))) : soloDone; };
  const nowKey = () => { const r = room(); return r ? str(stateOf(r, NOW).ref, 300) : soloNow; }, fair = () => { const r = room(); return r ? stateOf(r, NOW).fair !== false : soloFair; };
  const cur = () => all().find((s) => s.key === nowKey() && !doneSet().has(s.key)), line = () => order(all(), doneSet(), cur()?.key ?? '', fair());
  const setNow = async (ref: string, f = fair()) => { const r = room(); if (r) await c0!.setState(r.id, NOW, { ref, fair: f }); else { soloNow = ref; soloFair = f; } };
  async function add(id: string, title: string) {
    const me = c0!.session.userId, r = room(); if (code && !r) return;
    if (line().filter((s) => s.who === me).length >= (r ? MAX_EACH : 50)) { toast(tr('한 사람이 {0}곡까지 미리 예약할 수 있어요.').replace('{0}', String(MAX_EACH)), 'err'); return; }
    if (r) await c0!.event(r.id, SONG, { id, title: title.slice(0, 100) }, txnId()); else solo.push({ key: `s${soloMine++}`, id, title: title.slice(0, 100), who: me, ts: Date.now() });
    toast('예약했어요.'); if (!cur() && isHost()) { if (!r) await next(); stage.scrollIntoView({ block: 'center' }); } paint();
  }
  /** 다음 곡으로. 끝난 곡은 끝났다고 적는다 */
  async function next() {
    if (busy || !isHost()) return; busy = true; clearTimeout(rest); try {
      const old = cur(), n = line()[0], r = room(), got = mark(); if (old) { if (r) await c0!.event(r.id, DONE, { ref: old.key, ...(got === null ? {} : { score: got }) }, txnId()); else { soloDone.add(old.key); if (got !== null) soloScore.set(old.key, got); } }
      await setNow(n?.key ?? ''); if (n) start(n); else { playingKey = ''; player.clear(); }
    } catch (e) { toast(message(e), 'err'); } finally { busy = false; paint(); }
  }
  function start(s: Song) { stopFill(); playingKey = s.key; played = false; retried = false; why.hidden = true; result.hidden = true; sheet = null; sheetFor = ''; voice = new VoiceScore(); notes = null; singBox.dataset.k = ''; player.load(s.id, s.title); }

  /* 곡 찾기 */
  let searchOn: boolean | null = null;
  const hitRow = (id: string, title: string, by: string) => h('li', {}, h('span', {}, h('b', {}, raw(title)), by ? h('small', {}, raw(by)) : null), action('예약', async () => add(id, title), 'btn--sm'));
  async function find() {
    const q = input.value.trim(), id = ytId(q); if (id) {
      const v = await api.raw<{ ok: boolean; title: string }>('GET', `/v1/karaoke/video?id=${id}`).catch(() => ({ ok: true, title: '' }));
      if (!v.ok) { toast('앱 안에서 틀 수 없는 영상이에요. 다른 반주를 골라 주세요.', 'err'); return; }
      await add(id, v.title || tr('주소로 넣은 노래')); if (!tracks.some((t) => t.id === id)) { wantUrl.value = `https://youtu.be/${id}`; prefill(v.title); want.open = true; } input.value = ''; label(); hits.replaceChildren(); drawBook(); return; }
    if ([...q].length < 2) { toast('노래 이름이나 가수를 두 글자 넘게 넣어 주세요.', 'err'); return; }
    if (searchOn === false) { open(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${q} 노래방`)}`, '_blank', 'noopener'); return; }
    set(hits, h('li', { class: 'muted' }, '찾고 있어요'));
    const r = await api.raw<{ on: boolean; full?: boolean; items: { id: string; title: string; by: string }[] }>('GET', `/v1/karaoke/search?q=${encodeURIComponent(q)}`).catch((e: unknown) => { toast(message(e), 'err'); return null; });
    if (gone) return; if (!r) { hits.replaceChildren(); return; }
    if (searchOn !== r.on) { searchOn = r.on; drawFind(); }
    if (!r.on) { hits.replaceChildren(); toast('찾기가 아직 준비되지 않았어요. 유튜브에서 찾아 주소를 붙여 넣어 주세요.', 'err'); return; }
    set(hits, ...r.items.map((x) => hitRow(x.id, x.title, x.by)), ...(r.full ? [h('li', { class: 'muted' }, '오늘 찾을 수 있는 횟수를 다 썼어요. 유튜브에서 찾아 주소를 붙여 넣어 주세요.')] : r.items.length ? [] : [h('li', { class: 'muted' }, '찾은 노래가 없어요. 다른 말로 찾아보세요.')]));
  }
  const go = h('button', { type: 'submit', class: 'btn btn--sm' }, '찾기'), label = () => { set(go, ytId(input.value) ? '예약' : searchOn === false ? '유튜브에서 찾기' : '찾기'); }; input.addEventListener('input', () => { label(); hits.replaceChildren(); shown = 30; drawBook(); });
  function drawFind() {
    label();
    set(findBox, h('h2', {}, '노래 예약'), h('form', { class: 'kr-form', onsubmit: (e: Event) => { e.preventDefault(); void find(); } }, input, go), h('p', { class: 'muted' }, searchOn === false ? '목록에 없는 노래는 유튜브에서 찾아 주소를 여기에 붙여 넣으면 예약돼요.' : '글자를 넣으면 목록에서 바로 골라 드려요. 찾기를 누르면 유튜브에서도 찾아요.'), hits, want);
  }

  /* 찾는 노래가 없을 때: 유튜브 주소로 신청하면 관리자가 확인한 뒤 모두의 목록에 들어간다 */
  const box = (name: string, max: number, mode = 'text') => h('input', { class: 'inp', type: 'text', inputmode: mode, maxlength: max, 'aria-label': name, placeholder: name, required: true }) as HTMLInputElement;
  const wantUrl = box('유튜브 주소', 200, 'url'), wantTitle = box('노래 이름', 80), wantSinger = box('가수', 60), mineBox = h('ul', { class: 'kr-mine' });
  const prefill = (name: string) => { const g = guess(name); wantTitle.value = g.title; wantSinger.value = g.singer; };
  wantUrl.addEventListener('change', () => void (async () => { const id = ytId(wantUrl.value); if (!id || wantTitle.value || wantSinger.value) return; const v = await api.raw<{ title: string }>('GET', `/v1/karaoke/video?id=${id}`).catch(() => null); if (v && !gone && !wantTitle.value && !wantSinger.value) prefill(v.title); })());
  const want = h('details', { class: 'kr-want' }, h('summary', {}, '찾는 노래가 없나요?'), h('p', { class: 'muted' }, '유튜브 반주 주소와 가수, 노래 이름을 보내 주세요. 확인한 뒤 모두의 노래 목록에 넣어요.'), wantUrl, wantTitle, wantSinger, action('목록에 넣어 달라고 하기', async () => {
    const id = ytId(wantUrl.value); if (!id) { toast('유튜브 영상 주소를 확인해 주세요.', 'err'); return; } if (!wantTitle.value.trim() || !wantSinger.value.trim()) { toast('가수와 노래 이름을 적어 주세요.', 'err'); return; }
    try { await api.raw('POST', '/v1/karaoke/song', { id, title: wantTitle.value.trim(), singer: wantSinger.value.trim() }); } catch (e) { toast(message(e), 'err'); return; }
    toast('신청했어요. 확인하면 모두의 목록에 들어가요.'); wantUrl.value = wantTitle.value = wantSinger.value = ''; await loadBook();
  }, 'btn--line'), mineBox) as HTMLDetailsElement;
  const STATE: Record<string, string> = { wait: '확인 기다림', ok: '목록에 넣음', no: '넣지 않음', gone: '영상이 지워짐' };

  /* 친구와 함께 */
  async function together() {
    const me = c0!.session.userId, cd = newCode(), id = await c0!.create(roomBody(me, cd)), keep = order(solo, soloDone, '', soloFair), nowSolo = keep.find((s) => s.key === soloNow); joinedFor = cd;
    for (const s of keep) { const e = await c0!.event(id, SONG, { id: s.id, title: s.title }, txnId()) as string | { event_id: string }; if (s === nowSolo) { const k = typeof e === 'string' ? e : e.event_id; await c0!.setState(id, NOW, { ref: k, fair: soloFair }); playingKey = k; } }
    solo = []; soloDone = new Set(); soloScore.clear(); soloNow = ''; paint();
  }
  function drawWith(r: Room | undefined) {
    const key = r ? `${r.id}|${isHost()}|${Object.values(r.members).filter((m) => m.membership === 'join').length}` : 'solo'; if (withBox.dataset.k === key) return; withBox.dataset.k = key;
    if (!r) { set(withBox, h('h2', {}, '친구와 함께 부르기'), h('p', { class: 'muted' }, 'QR을 보여 주면 친구가 자기 휴대폰으로 노래를 예약해요. 노래는 이 화면에서 나와요.'), action('함께 부르는 방 만들기', together)); return; }
    const url = `${location.origin}${location.pathname}#/sing?room=${codeOf(r)}`, n = Object.values(r.members).filter((m) => m.membership === 'join').length;
    set(withBox, h('h2', {}, raw(tr('함께 부르는 방 · {0}명').replace('{0}', String(n)))), ...(isHost() ? [h('div', { class: 'kr-qr' }, qrImg(url, '노래 예약 QR 코드', 168), h('p', {}, '휴대폰 카메라로 찍으면 바로 예약할 수 있어요. 까까바톡 회원만 들어와요.'))] : []),
      h('div', { class: 'kr-two' }, action('초대 주소 복사', async () => { await navigator.clipboard.writeText(url); toast('주소를 복사했어요.'); }, 'btn--line'), action(isHost() ? '노래방 끝내기' : '나가기', async () => {
        const mine = isHost(); confirmAction(mine ? '노래방을 끝낼까요? 예약한 노래도 사라져요.' : '노래방에서 나갈까요?', async () => { if (mine) { await c0!.setState(r.id, NOW, { over: true }); player.clear(); playingKey = ''; } await c0!.leave(r.id); if (code) location.hash = '#/sing'; paint(); }); }, 'btn--line')));
  }

  /* 점수: 음표 파일이 있으면 가락과 견주고, 없으면 목소리만 본다. 소리는 이 기기에서 재고 바로 버린다 */
  const gate = mediaGate(), soloScore = new Map<string, number>(); let voice = new VoiceScore(), notes: Score | null = null, closeMic: (() => void) | null = null, played = false, retried = false, rest = 0;
  const wantB = h('b', { class: 'num' }, '·'), mineB = h('b', { class: 'num' }, '·'), words = h('div', { class: 'kr-words' }), result = h('div', { class: 'kr-result', role: 'status', hidden: true }), mark = () => closeMic ? notes?.value ?? voice.value : null;
  async function openMic() {
    let got: MediaStream | null; try { got = await gate.open(() => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } })); } catch { toast('마이크를 켜지 못했어요. 브라우저에서 마이크를 허락해 주세요.', 'err'); return; } if (!got) return;
    const stream = got, ac = new AudioContext(), an = ac.createAnalyser(), buf = new Float32Array(an.fftSize = 2048); ac.createMediaStreamSource(stream).connect(an); let shown = '', was = -1;
    const tick = window.setInterval(() => {
      const t = player.time(), dt = t - was; was = t; if (!cur() || dt <= 0) return; // 반주가 나오는 동안만 잰다
      an.getFloatTimeDomainData(buf); const hz = pitchOf(buf, ac.sampleRate), m = hz ? midiOf(hz) : 0, n = sheet ? noteAt(sheet, t) : undefined; voice.add(dt, m); if (sheet) (notes ??= new Score()).add(sheet, t, m);
      wantB.textContent = n && !n.free ? tr(noteName(n.midi)) : '·'; mineB.textContent = m ? tr(noteName(m)) : '·'; mineB.classList.toggle('is-hit', !!n && !n.free && !!m && noteName(m) === noteName(n.midi));
      const ls = sheet ? lineAt(sheet, t) : [], k = `${ls[0]?.at ?? ''}|${ls[0]?.notes.filter((x) => t >= x.at).length ?? 0}`; if (k !== shown) { shown = k; words.replaceChildren(...ls.map((l, i) => h('p', {}, ...l.notes.map((x) => h('span', { class: !i && t >= x.at ? 'is-sung' : '' }, raw(x.word)))))); }
    }, 60);
    closeMic = () => { clearInterval(tick); stream.getTracks().forEach((x) => x.stop()); void ac.close().catch(() => {}); closeMic = null; mineB.textContent = '·'; };
  }
  const offMic = () => closeMic?.();
  /* 연속 도전: 지금 보는 목록에서 아무 노래나 틀고, 80점을 넘으면 다음 노래로 이어진다 */
  const CHAIN = 'kkb-sing-chain', PASS = 80; let chain = -1; const chainBest = () => Number(localStorage.getItem(CHAIN)) || 0;
  async function dare() {
    const l = ofCo(tracks, co).filter((t) => t.id && !t.how && !solo.some((s) => s.id === t.id)), t = l[Math.floor(Math.random() * l.length)]; if (!t) { toast('노래 목록을 받은 뒤에 할 수 있어요.', 'err'); return; }
    if (!closeMic) { voice = new VoiceScore(); await openMic(); if (!closeMic || gone) return; } if (chain < 0) chain = 0; await add(t.id, `${t.title} - ${t.singer}`);
  }
  /** 노래가 끝나면 점수를 보여 주고 잠시 뒤 다음 곡으로 */
  function finish() {
    const s = cur(), v = mark(), pass = chain >= 0 && v !== null && v >= PASS, was = chain; if (pass) { chain++; if (chain > chainBest()) localStorage.setItem(CHAIN, String(chain)); } else chain = -1;
    if (!s || !closeMic || v === null) { if (was >= 0) toast(tr('연속 도전 {0}곡에서 멈췄어요').replace('{0}', String(was))); void next(); return; }
    const p = voice.parts, bar = (name: string, n: number) => h('li', {}, h('span', {}, name), h('meter', { min: 0, max: 100, value: n }), h('b', { class: 'num' }, String(n)));
    player.clear(); stage.hidden = true; result.hidden = false; const again = async () => { result.hidden = true; await next(); if (pass && !gone && !cur()) await dare(); };
    set(result, h('p', {}, raw(s.title)), h('strong', { class: 'num' }, raw(tr('{0}점').replace('{0}', String(v)))), notes ? null : h('ul', {}, bar('음이 또렷해요', p.clear), bar('흔들리지 않아요', p.held), bar('열심히 불렀어요', p.sung)), was >= 0 ? h('b', {}, raw(tr(pass ? '연속 {0}곡 성공! 다음 노래가 기다려요' : '연속 도전 {0}곡에서 멈췄어요').replace('{0}', String(pass ? chain : was)))) : null, action(line().length || pass ? '다음 곡' : '확인', again, 'btn--primary'));
    clearTimeout(rest); rest = window.setTimeout(() => { if (!gone && !result.hidden) void again(); }, 9000);
  }
  /* 조절 단추: 화면 바로 아래 한 줄. 빠르기와 소리는 유튜브 공식 플레이어에 부탁한다 */
  const SPEEDS = [.75, 1, 1.25]; let speed = 1, loud = 100;
  const key = (ic: LucideName, name: string, on: () => unknown, pressed?: boolean, off = false) => h('button', { type: 'button', ...(pressed === undefined ? {} : { 'aria-pressed': String(pressed) }), disabled: off, onclick: () => void on() }, lucide(ic), h('span', {}, name));
  const dial = (name: string, shown: string, down: (() => void) | null, up: (() => void) | null) => h('div', { role: 'group', 'aria-label': name }, h('button', { type: 'button', 'aria-label': tr('{0} 줄이기').replace('{0}', tr(name)), disabled: !down, onclick: () => down?.() }, '−'), h('span', {}, h('small', {}, name), h('b', { class: 'num', 'aria-live': 'polite' }, raw(shown))), h('button', { type: 'button', 'aria-label': tr('{0} 늘리기').replace('{0}', tr(name)), disabled: !up, onclick: () => up?.() }, '+'));
  const keys = h('div', { class: 'kr-keys' }), dials = h('div', { class: 'kr-dials' });
  function drawKeys(s: Song | undefined, waiting: number) {
    keys.hidden = dials.hidden = !isHost(); if (keys.hidden) return; const at = SPEEDS.indexOf(speed), to = (n: number) => () => { speed = SPEEDS[n]!; player.speed(speed); drawKeys(cur(), line().length); }, vol = (n: number) => () => { loud = n; player.volume(n); drawKeys(cur(), line().length); };
    const had = keys.contains(document.activeElement) ? [...keys.children].indexOf(document.activeElement!) : -1, hadDial = dials.contains(document.activeElement) ? document.activeElement!.getAttribute('aria-label') : null;
    set(keys, key('mic', closeMic ? '점수 켜짐' : '점수 켜기', async () => { if (closeMic) offMic(); else { voice = new VoiceScore(); await openMic(); } if (!gone) paint(); }, !!closeMic),
      key('skip-forward', waiting || !s ? '다음 곡' : '노래 끝내기', next, undefined, !s), key('users', '번갈아', () => setNow(nowKey(), !fair()).then(() => paint(), (e: unknown) => toast(message(e), 'err')), fair()), key('list-music', '노래 예약', () => { findBox.scrollIntoView({ block: 'start' }); input.focus({ preventScroll: true }); }));
    set(dials, dial('빠르기', `${speed}`, at > 0 ? to(at - 1) : null, at < 2 ? to(at + 1) : null), dial('반주 소리', `${loud}`, loud > 0 ? vol(loud - 20) : null, loud < 100 ? vol(loud + 20) : null));
    if (had >= 0) (keys.children[had] as HTMLElement | undefined)?.focus(); if (hadDial) dials.querySelector<HTMLElement>(`[aria-label="${CSS.escape(hadDial)}"]`)?.focus();
  }
  function drawSing(s: Song | undefined) {
    singBox.hidden = !isHost(); const k = `${s?.key}|${!!closeMic}|${sheetFor}`; if (singBox.hidden || singBox.dataset.k === k) return; singBox.dataset.k = k;
    const f = h('input', { type: 'file', accept: '.txt,text/plain', hidden: true, onchange: () => void (async () => { const file = f.files?.[0]; if (!file || !s) return; const got = file.size > 400_000 ? null : readSheet(await file.text()); if (!got) { toast('음표 파일이 아니에요. UltraStar 양식(.txt)만 읽어요.', 'err'); return; } sheet = got; sheetFor = s.key; notes = null; if (!closeMic) await openMic(); paint(); })() }) as HTMLInputElement;
    set(singBox, ...(closeMic ? [h('div', { class: 'kr-pts' }, h('span', {}, '내 음', mineB), ...(sheet ? [h('span', {}, '부를 음', wantB)] : [])), ...(sheet ? [words] : [])] : []),
      h('details', {}, h('summary', {}, '점수는 이렇게 내요'), h('p', { class: 'muted' }, '음이 또렷한지, 흔들리지 않는지, 얼마나 불렀는지로 내는 까까바톡 점수예요. 유튜브 영상에는 음표가 없어서 원래 가락과 맞는지는 재지 않아요. 목소리는 이 기기에서만 재고 바로 버려요. 이어폰을 끼면 반주가 섞이지 않아 더 정확해요.'), ...(s ? [f, h('p', { class: 'muted' }, '이 노래의 음표 파일(UltraStar .txt)이 있으면 원래 가락과 견줘 점수를 내요.'), action('음표 파일 고르기', async () => { f.click(); }, 'btn--line')] : [])));
  }

  /* 곡 목록: 처음 자료에 서버가 모은 영상을 합친다. 비었거나 7일이 지난 재생목록은 보이는 플레이어에 잠깐 올려 영상 번호를 받아 서버에 알려 준다 */
  type Book = { lists: Live[]; need: string[]; stale?: boolean; at?: number; added?: [string, string, string, string][]; mine?: [string, string, string][] };
  let tracks: Track[] = book(SONGS, []), co = 'all', at = 0, looked = false, tab = 0, singer = '', shown = 30, need: string[] = [], filling = '', fillAll = 0, asked = false; const bookBox = h('section', { class: 'kr-book' });
  const loadBook = async () => { const r = await api.raw<Book>('GET', '/v1/karaoke/book').catch(() => null); if (gone || !r) return; tracks = book(SONGS, r.lists, r.added); need = r.need; at = r.at ?? 0; drawBook();
    set(mineBox, ...(r.mine ?? []).map(([t, s, st]) => h('li', {}, h('span', {}, h('b', {}, raw(t)), h('small', {}, raw(s))), h('small', {}, STATE[st] ?? ''))));
    if (r.stale && !looked) { looked = true; void api.raw<{ ok: number }>('POST', '/v1/karaoke/refresh', {}).then((x) => { if (x.ok && !gone) void loadBook(); }, () => {}); } // 서버의 새벽 작업이 없어도 하루에 한 번은 새 곡을 찾는다
  };
  function fillNext() { filling = need.shift() ?? ''; clearTimeout(slow); if (!filling || cur() || !isHost()) { stopFill(); paint(); return; } player.list(filling, tr('노래방 회사 공식 재생목록')); slow = window.setTimeout(fillNext, 15000); stage.classList.remove('is-idle'); player.el.hidden = false; drawFill(); }
  let slow = 0; const stopFill = () => { clearTimeout(slow); if (filling) { filling = ''; player.clear(); } drawFill(); };
  const fillBox = h('p', { class: 'kr-fill', role: 'status', hidden: true }), drawFill = () => { fillBox.hidden = !filling; if (filling) set(fillBox, raw(tr('노래 목록을 새로 받고 있어요 ({0}/{1})').replace('{0}', String(fillAll - need.length)).replace('{1}', String(fillAll)))); };
  async function grew(ids: string[]) {
    const id = filling; if (!id) return; clearTimeout(slow);
    for (let i = 0; i < ids.length && filling === id && !gone; i += 20) if (!await api.raw('POST', '/v1/karaoke/book', { list: id, ids: ids.slice(i, i + 20), last: i + 20 >= ids.length }).then(() => true, () => false)) break;
    if (gone) return; const left = need; await loadBook(); if (filling !== id) return; need = left; fillNext();
  }
  const row = (t: Track) => h('li', {}, h('span', {}, h('b', {}, raw(t.title)), h('small', {}, raw([t.singer, `${tr(COS[t.co]!)}${t.ky ? ` ${t.ky}` : ''}`, t.how].filter(Boolean).join(' · ')))), mrOf(t) ? h('a', { class: 'btn btn--sm btn--line', href: `#/sing?k=mr&id=${mrOf(t)!.id}` }, '악보') : null, t.id ? action('예약', async () => add(t.id, `${t.title} - ${t.singer}`), 'btn--sm') : action('찾기', async () => { // 막힌 회사의 곡은 다른 회사에서 먼저 찾아본다
    input.value = t.title.replace(/\s*\(.*$/, ''); co = 'all'; singer = ''; shown = 30; label(); drawBook(); if (findTracks(ofCo(tracks, co), input.value).some((x) => x.id)) { findBox.scrollIntoView({ block: 'start' }); return; } input.value = `${t.title} ${t.singer}`; await find(); }, 'btn--sm btn--line'));
  /** 악보 화면으로도 부를 수 있는 곡 */
  const mrOf = (t: Track) => MR_SONGS.find((s) => t.title.replace(/[\s,!'’]/g, '').toLowerCase() === s.title.replace(/[\s,!'’]/g, '').toLowerCase());
  const pick = (name: string, on: boolean, go: () => void) => h('button', { type: 'button', class: 'kr-fair', 'aria-pressed': String(on), onclick: () => { go(); shown = 30; drawBook(); } }, name);
  function drawBook() {
    const pool = ofCo(tracks, co), kinds = [0, 1, 2, 3].filter((k) => pool.some((t) => t.kind === k)); if (tab < KINDS.length && kinds.length && !kinds.includes(tab)) tab = kinds[0]!;
    const q = ytId(input.value) ? '' : input.value.trim(), group = singer ? singers(pool).find((g) => g.name === singer)?.tracks ?? [] : [], list = q ? findTracks(pool, q) : singer ? group : tab < KINDS.length ? pool.filter((t) => t.kind === tab) : [], who = !q && !singer && tab === KINDS.length ? singers(pool) : [];
    list.sort((a, b) => Number(!a.id) - Number(!b.id)); const n = list.length || who.length;
    set(bookBox, h('div', { class: 'kr-tabs kr-cos', role: 'group', 'aria-label': '노래방 회사' }, ...['all', ...Object.keys(COS)].filter((c) => c === 'all' || c === co || c === 'ky' || tracks.some((t) => t.co === c)).map((c) => pick(c === 'all' ? '전체' : COS[c]!, co === c, () => { co = c; singer = ''; }))),
      co === SHUT ? h('p', { class: 'kr-note' }, '태진은 유튜브 영상을 다른 앱에서 틀지 못하게 막아 두었어요. 찾기를 누르면 같은 노래를 금영·아싸·은성에서 찾아 드려요.') : null, q ? h('h2', {}, raw(tr('노래 목록에서 {0}곡').replace('{0}', String(list.length)))) : singer ? h('div', { class: 'kr-head' }, h('h2', {}, raw(singer)), h('button', { type: 'button', class: 'kr-fair', onclick: () => { singer = ''; shown = 30; drawBook(); } }, '가수 목록')) : h('div', { class: 'kr-tabs', role: 'group', 'aria-label': '노래 갈래' }, ...[...kinds, KINDS.length].map((i) => pick(KINDS[i] ?? '가수', tab === i, () => { tab = i; }))),
      who.length ? h('ul', { class: 'kr-who' }, ...who.slice(0, shown).map((g) => h('li', {}, h('button', { type: 'button', onclick: () => { singer = g.name; shown = 30; drawBook(); bookBox.scrollIntoView({ block: 'nearest' }); } }, h('b', {}, raw(g.name)), h('small', {}, raw(tr('{0}곡').replace('{0}', String(g.tracks.length)))))))) : h('ul', {}, ...list.slice(0, shown).map(row)),
      !room() && isHost() ? h('div', { class: 'kr-dare' }, action('아무 노래나 연속 도전', dare, 'btn--line'), h('small', {}, raw(tr('80점을 넘으면 다음 노래가 이어져요. 내 기록 {0}곡').replace('{0}', String(chainBest()))))) : null,
      n > shown ? action('더 보기', async () => { shown += 30; drawBook(); }, 'btn--line') : null,
      at ? h('p', { class: 'muted kr-src' }, raw(tr('{0}에 새 곡을 찾아봤어요. 출처: 금영·아싸·은성·태진 노래방 공식 유튜브 채널').replace('{0}', new Date(at * 1000).toLocaleDateString()))) : null);
  }

  function draw(c: MatrixClient): HTMLElement[] {
    c0 = c; const me = c.session.userId, r = room(), host = isHost();
    if (code && !r) {
      if (!CODE.test(code)) return [h('div', { class: 'club' }, h('p', { class: 'bd-empty' }, '노래방 주소가 맞지 않아요.'), h('a', { class: 'btn', href: '#/sing' }, '내 노래방 열기'))];
      if (joinedFor !== code) { joinedFor = code; void c.join(aliasOf(code, me)).then(() => paint(), () => { failed = code; paint(); }); }
      return [h('div', { class: 'club' }, failed === code || [...c.rooms.values()].some((x) => kindOf(x) === KARAOKE && codeOf(x) === code) ? h('p', { class: 'bd-empty' }, '끝났거나 없는 노래방이에요.') : h('p', { class: 'bd-empty', role: 'status' }, '노래방에 들어가고 있어요'), h('a', { class: 'btn btn--line', href: '#/sing' }, '내 노래방 열기'))];
    }
    if (r?.prev && older !== r.id) { older = r.id; void c.older(r).then(() => paint(), () => {}); }
    const s = cur(), rest1 = line(), nm = (u: string) => u === me ? tr('나') : r ? nameOf(r, u) : u;
    if (host && s && playingKey !== s.key) start(s);
    if (host && !s && rest1.length && !busy) queueMicrotask(() => void next()); // 쉬고 있을 때 예약이 들어오면 바로 튼다
    if (host && player.el.parentElement !== stage) stage.append(player.el);
    if (host && !s && !filling && !asked && need.length && !rest1.length) { asked = true; fillAll = need.length; queueMicrotask(fillNext); }
    stage.hidden = !host || !result.hidden; player.el.hidden = !s && !filling; stage.classList.toggle('is-idle', !s && !filling);
    if (nowBox.dataset.k !== `${s?.key}|${rest1[0]?.key}`) { nowBox.dataset.k = `${s?.key}|${rest1[0]?.key}`; set(nowBox, h('div', {}, h('small', {}, s ? tr('{0} 차례').replace('{0}', nm(s.who)) : '지금 부르는 노래 없음'), h('b', {}, s ? raw(s.title) : '첫 노래를 예약해 주세요')), rest1[0] ? h('p', {}, h('small', {}, '다음 곡'), h('span', {}, raw(rest1[0].title))) : null); }
    set(listBox, h('div', { class: 'kr-head' }, h('h2', {}, raw(tr('예약 {0}곡').replace('{0}', String(rest1.length))))),
      rest1.length ? h('ol', {}, ...rest1.map((x) => h('li', {}, h('span', {}, h('b', {}, raw(x.title)), h('small', {}, raw(nm(x.who)))), ...(x.who === me || host ? [h('button', { type: 'button', class: 'kr-x', 'aria-label': tr('{0} 예약 지우기').replace('{0}', x.title), onclick: () => void (async () => { if (r) await c.remove(r.id, x.key, txnId()); else solo = solo.filter((y) => y !== x); paint(); })().catch((e: unknown) => toast(message(e), 'err')) }, '×')] : [])))) : h('p', { class: 'muted' }, '예약한 노래가 없어요.'));
    const past = r ? events(r).filter((e) => e.type === DONE && e.sender === hostOf(r) && Number.isInteger(e.content.score) && Number(e.content.score) >= 0 && Number(e.content.score) <= 100 && new Date(e.origin_server_ts).toDateString() === new Date().toDateString()).map((e) => ({ s: all().find((x) => x.key === e.content.ref), v: Number(e.content.score) })) : [...soloScore].map(([k, v]) => ({ s: all().find((x) => x.key === k), v })), best = past.filter((x) => x.s).sort((a, b) => b.v - a.v).slice(0, 5);
    pastBox.hidden = !best.length; if (best.length) set(pastBox, h('h2', {}, '오늘의 점수'), h('ol', {}, ...best.map((x) => h('li', {}, h('span', {}, h('b', {}, raw(x.s!.title)), h('small', {}, raw(nm(x.s!.who)))), h('b', { class: 'kr-v num' }, raw(tr('{0}점').replace('{0}', String(x.v))))))));
    drawWith(r); drawSing(s); drawKeys(s, rest1.length);
    return [root];
  }
  drawFind(); drawBook();
  root.append(modeBar(false), h('div', { class: 'kr-main' }, h('div', { class: 'kr-deck' }, stage, result, nowBox, keys, dials), fillBox, why, singBox, listBox, pastBox), h('div', { class: 'kr-side' }, findBox, bookBox, withBox, h('a', { class: 'kr-game', href: '#/sing?k=score' }, h('b', {}, '노래 점수 놀이'), h('small', {}, '반주 없이 내 음 높이만 재 봐요')),
    h('p', { class: 'muted kr-law' }, '반주는 유튜브 공식 플레이어로 나와요. 보는 것으로 포인트를 주지 않아요. ', h('a', { href: 'https://www.youtube.com/t/terms', target: '_blank', rel: 'noopener' }, '유튜브 이용약관'), ' ', h('a', { href: 'https://policies.google.com/privacy', target: '_blank', rel: 'noopener' }, 'Google 개인정보처리방침'))));
  const page = talkPage('노래방', draw); void loadBook().then(() => { if (!gone && c0) paint(); });
  return { ...page, dispose: () => { gone = true; gate.cancel(); offMic(); clearTimeout(rest); clearTimeout(slow); player.dispose(); page.dispose?.(); } };
}
