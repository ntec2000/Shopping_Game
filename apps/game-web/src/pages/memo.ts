/** 회의·녹음 정리 (#/memo): 말을 받아 적고, 핵심을 뽑고, 글·파워포인트·엑셀로 저장한다. 적던 글은 앱을 새로 열면 사라진다 */
import '../club.css';
import '../ai.css';
import { saveFile } from '../ui/app-shell.ts';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import type { Page } from '../ui/shell.ts';
import { canHearFile, canListen, dictate } from '../ui/voice.ts';
import { askAi, outBox } from '../talk/ai.ts';
import { recKind, REC_MAX, tape, type Tape } from '../talk/call-rec.ts';
import { summaryLines } from '../talk/kit/together.ts';
import { fileName, linesOf, memo, partsOf, TEXT_MAX, toSheet, toSlides, toText, type Names } from '../talk/memo-data.ts';
import { KitError } from '../talk/kit/errors.ts';
import { client, message, talkPage } from '../talk/session.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { action, confirmAction, field, link } from './club.ts';

const lang = () => document.documentElement.lang || 'ko', names = (): Names => ({ sum: tr('핵심 정리'), all: tr('전체 내용'), no: tr('번호'), text: tr('내용') });
const today = () => new Date().toLocaleDateString(locale(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });

export function memoPage(): Page {
  let root: HTMLElement | null = null, off: (() => void) | null = null, reel: Tape | null = null, mic: MediaStream | null = null, cap = 0, gone = false;
  let far: ReturnType<typeof outBox> | null = null, voice: ReturnType<typeof outBox> | null = null;
  const v = memo.v, title = field('제목 (예: 주간 회의)', 60), text = field('나눈 이야기를 적거나 붙여 넣으세요', TEXT_MAX, true), sum = field('핵심 정리', 4000, true), said = h('input', { type: 'checkbox' }), state = h('p', { class: 'bd-note', role: 'status' });
  text.rows = 10; sum.rows = 5; title.value = v.title; text.value = v.text; sum.value = v.sum;
  title.oninput = () => { v.title = title.value; }; text.oninput = () => { v.text = text.value; }; sum.oninput = () => { v.sum = sum.value; };
  const add = (t: string) => { text.value = v.text = `${v.text}${v.text && !v.text.endsWith('\n') ? '\n' : ''}${t}`.slice(0, TEXT_MAX); text.scrollTop = text.scrollHeight; };
  const told = () => { if (!said.checked) throw new KitError('required', '함께 있는 사람에게 알리고 동의를 받은 뒤 위 칸에 표시해 주세요.'); };
  const ear = action('말로 받아 적기', async () => {
    if (off) { off(); return; } told();
    off = dictate(lang(), add, (e) => { off = null; ear.textContent = tr('말로 받아 적기'); state.textContent = ''; if (e && !gone) toast(e.message, 'err'); });
    if (off) { ear.textContent = tr('받아 적기 멈추기'); state.textContent = tr('듣고 있어요. 말이 끝날 때마다 아래에 적어요.'); }
  }, '');
  const stopTape = async () => { const t = reel; reel = null; clearTimeout(cap); tapeBtn.textContent = tr('소리 녹음'); if (!t) return; try { const f = await t.stop(); await saveFile(f.name, f); memo.file = f; if (!gone) { state.textContent = ''; draw(); toast('녹음을 이 기기에 저장했어요.'); } } finally { mic?.getTracks().forEach((x) => x.stop()); mic = null; } };
  const tapeBtn = action('소리 녹음', async () => {
    if (reel) { await stopTape(); return; } told();
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { throw new KitError('invalid', '마이크를 쓸 수 있게 허락해 주세요.'); }
    if (gone) { mic.getTracks().forEach((x) => x.stop()); return; }
    reel = tape(mic.getAudioTracks(), fileName(v.title || tr('회의 녹음'))); cap = setTimeout(() => void stopTape().catch((e) => toast(message(e), 'err')), REC_MAX) as unknown as number;
    tapeBtn.textContent = tr('녹음 끝내고 저장'); state.textContent = tr('녹음하고 있어요. 이 화면을 나가면 거기까지 저장해요. 3시간까지 돼요.');
  });
  // 녹음 파일을 처음부터 들려주며 받아 적는다
  let play: HTMLAudioElement | null = null, cx: AudioContext | null = null;
  const hush = () => { if (play) { play.pause(); URL.revokeObjectURL(play.src); play = null; } void cx?.close(); cx = null; };
  const hear = async (f: File) => {
    if (off) throw new KitError('wait', '받아 적기를 먼저 멈춰 주세요.');
    const a = play = new Audio(URL.createObjectURL(f)); cx = new AudioContext(); const out = cx.createMediaStreamDestination(), src = cx.createMediaElementSource(a); src.connect(out); src.connect(cx.destination);
    const track = out.stream.getAudioTracks()[0]!; a.onended = () => { setTimeout(() => off?.(), 2000); }; a.onerror = () => { off?.(); toast('이 소리 파일은 열 수 없어요.', 'err'); };
    off = dictate(lang(), add, (e) => { off = null; hush(); ear.textContent = tr('말로 받아 적기'); state.textContent = ''; if (e && !gone) toast(e.message, 'err'); }, track);
    if (!off) { hush(); return; } ear.textContent = tr('받아 적기 멈추기'); state.textContent = tr('녹음을 들으며 적고 있어요. 녹음한 시간만큼 걸려요.'); await a.play();
  };
  /** 녹음을 바깥 회사로 보내 글로 받는다. 들려주며 적는 것보다 빠르다 */
  const send = async (f: File) => {
    told(); const type = ({ 'video/webm': 'audio/webm', 'video/mp4': 'audio/mp4', 'audio/x-m4a': 'audio/mp4', 'audio/m4a': 'audio/mp4', 'audio/x-wav': 'audio/wav', 'audio/mp3': 'audio/mpeg' } as Record<string, string>)[f.type.split(';')[0]!] ?? f.type.split(';')[0]!;
    if (f.size > 20_000_000) throw new KitError('limit', '녹음 파일이 너무 커요. 20MB까지 보낼 수 있어요.');
    state.textContent = tr('녹음을 글로 바꾸고 있어요. 길면 5분쯤 걸려요.'); try { const { text: t } = await askAi<{ text: string }>(client!, new Blob([f], { type }), true); if (!t.trim()) throw new KitError('invalid', '말소리를 찾지 못했어요.'); add(t); if (!gone) toast('녹음을 글로 바꿨어요.'); } finally { state.textContent = ''; }
  };
  const files = h('div', { class: 'club-row' }), picked = h('input', { type: 'file', accept: 'audio/*,video/webm', hidden: true }); picked.onchange = () => { memo.file = picked.files?.[0] ?? null; picked.value = ''; draw(); };
  const draw = () => set(files, action('녹음 파일 고르기', async () => picked.click()), picked, memo.file ? h('span', {}, raw(memo.file.name)) : null, memo.file ? action('이 녹음을 글로', async () => { if (voice?.on()) { await send(memo.file!); return; } if (!canHearFile()) throw new KitError('invalid', '이 브라우저는 녹음 파일을 글로 바꾸지 못해요. PC의 최신 크롬에서 열어 주세요.'); await hear(memo.file!); }) : null);
  const need = () => { if (!v.text.trim() && !v.sum.trim()) throw new KitError('required', '내용을 적어 주세요.'); return { ...v, title: v.title.trim() || tr('회의 정리') }; };
  const brief = (c: MatrixClient) => action('핵심 정리', async () => {
    const { parts, cut } = partsOf(v.text); if (!parts.length || linesOf(v.text).join('').length < 20) throw new KitError('required', '정리할 내용을 조금 더 적어 주세요.');
    const got: string[] = []; try { for (const [i, lines] of parts.entries()) { state.textContent = `${tr('AI가 정리하고 있어요. 길면 1분쯤 걸려요.')} ${i + 1}/${parts.length}`; got.push(...summaryLines((await askAi<{ text: string }>(c, { kind: 'note', lines, lang: 'ko' }, far?.on())).text, far?.on() ? 8 : 3)); } } finally { state.textContent = ''; }
    sum.value = v.sum = got.join('\n'); if (cut) toast('내용이 길어 앞부분만 정리했어요. 나눠서 정리해 주세요.', 'err');
  }, 'btn--primary');
  const save = (label: string, ext: string, type: string, make: (n: Names) => BlobPart) => action(label, async () => { const m = need(); await saveFile(`${fileName(m.title)}.${ext}`, new Blob([make(names())], { type })); });
  const page = talkPage('회의·녹음 정리', (c) => {
    if (root) return [root]; draw(); far = outBox(c, 'chat'); voice = outBox(c, 'stt'); const OX = 'application/vnd.openxmlformats-officedocument.';
    root = h('div', { class: 'club ai' }, title,
      h('section', { class: 'ai-box' }, h('h2', {}, '말을 글로'), h('label', {}, said, ' ', '함께 있는 사람에게 녹음과 받아 적기를 알리고 동의를 받았어요'), h('div', { class: 'club-row' }, canListen() ? ear : null, recKind() ? tapeBtn : null), voice.el, files, state, canListen() ? null : h('p', { class: 'bd-note' }, '이 브라우저는 말을 받아 적지 못해요. 크롬이나 삼성 인터넷에서 열거나 자판의 마이크를 써 주세요.'), h('p', { class: 'bd-note' }, '휴대폰은 받아 적기와 녹음을 한꺼번에 못 할 수 있어요. 통화는 통화 화면의 녹음 단추로 녹음해요.')),
      text, far.el, featureOn('aichat') ? brief(c) : null, sum,
      h('section', { class: 'ai-box' }, h('h2', {}, '파일로 저장'), h('div', { class: 'club-row' }, save('글 파일', 'txt', 'text/plain', (n) => toText(need(), today(), n)), save('파워포인트', 'pptx', `${OX}presentationml.presentation`, (n) => toSlides(need(), today(), n)), save('엑셀', 'xlsx', `${OX}spreadsheetml.sheet`, (n) => toSheet(need(), today(), n)))),
      h('div', { class: 'club-row' }, link('업무 회의록에 남기기', '#/work'), action('모두 지우기', async () => confirmAction('적은 내용을 모두 지울까요?', async () => { Object.assign(v, { title: '', text: '', sum: '' }); memo.file = null; title.value = text.value = sum.value = ''; draw(); }))),
      h('p', { class: 'bd-note' }, '바깥 회사 AI를 켜지 않으면 핵심 정리는 우리 톡 서버의 AI가 해요. 빠지거나 틀린 내용이 있을 수 있으니 꼭 확인하세요. 적은 글은 저장하기 전에 앱을 새로 열면 사라져요.'));
    return [root];
  });
  return { ...page, dispose: () => { gone = true; off?.(); hush(); void stopTape().catch(() => {}); page.dispose?.(); } };
}
