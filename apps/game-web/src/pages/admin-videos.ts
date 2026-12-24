/** 관리자 '영상 광고'(쇼핑 서버): 영상 올리기·공개·누르면 갈 곳·톡 팝업 자리, 공식 SNS 영상 목록. 보기는 관리자, 바꾸기는 총관리자만이고 서버가 다시 확인한다 */
import { api } from '../api/index.ts';
import { actBtn } from '../talk/session.ts';
import { fmtNum, h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import './admin-videos.css';

interface Vid { id: string; title: string; store_name: string; duration_ms: number | string; hls_url: string | null; ad: number | string; status: string; viewers: number; paid: number; href: string; spot: string }
interface Sns { url: string; title: string; text?: string; on: boolean }
interface View { videos: Vid[]; files: string[]; sns: Sns[] }
const PATH = '/v1/mall/review/videos', CHUNK = 900_000, MAX = 100 * 1024 * 1024;
const SPOTS: [string, string][] = [['', '팝업에 넣지 않기'], ['guest', '손님용 팝업'], ['owner', '가게 사장님용 팝업'], ['partner', '프리랜서용 팝업']];
const post = <T,>(b: object) => api.raw<T>('POST', PATH, b);
const b64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => no(new Error('파일을 읽지 못했어요.')); r.readAsDataURL(b); });

/** 조각으로 나눠 올린다. 끊기면 서버가 받은 곳부터 세 번까지 다시 */
async function send(file: File, step: (k: number) => void): Promise<string> {
  let st = await post<{ id: string; offset: number }>({ do: 'upload', op: 'start', size: file.size });
  for (let bad = 0; st.offset < file.size;) {
    try { st = await post({ do: 'upload', op: 'append', id: st.id, offset: st.offset, data: await b64(file.slice(st.offset, st.offset + CHUNK)) }); bad = 0; step(st.offset / file.size); }
    catch (e) { if (++bad > 3) throw e; st = await post({ do: 'upload', op: 'status', id: st.id }); }
  }
  return (await post<{ file: string }>({ do: 'upload', op: 'finish', id: st.id })).file;
}
const field = (name: string, el: HTMLElement, help = '') => h('label', { class: 'field' }, h('b', {}, name), help ? h('small', { class: 'muted' }, help) : null, el);

/** 새로 올리기와 고치기를 한 창에서 */
function edit(v: Vid | null, done: (x: View) => void) {
  const pick = h('input', { type: 'file', accept: 'video/mp4,video/webm', class: 'inp' }), see = h('video', { controls: true, playsinline: true, preload: 'metadata', class: 'av-see', hidden: true }), bar = h('progress', { max: 1, value: 0, hidden: true });
  const title = h('input', { class: 'inp', maxlength: 100, value: v?.title ?? '' }), store = h('input', { class: 'inp', maxlength: 60, value: v?.store_name ?? '까까바' }), href = h('input', { class: 'inp', maxlength: 300, value: v?.href ?? '', placeholder: 'https://' });
  const spot = h('select', { class: 'inp' }, ...SPOTS.map(([k, n]) => h('option', { value: k, selected: k === (v?.spot ?? '') }, n))), rights = h('input', { type: 'checkbox' }); let url = '';
  pick.onchange = () => { const f = pick.files?.[0]; if (url) URL.revokeObjectURL(url); url = f ? URL.createObjectURL(f) : ''; see.hidden = !f; if (f) see.src = url; else see.removeAttribute('src'); };
  const m = openModal(h('section', { class: 'av-edit' }, h('h2', {}, v ? '영상 고치기' : '영상 올리기'), v ? null : field('영상 파일', pick, 'MP4나 WEBM, 100MB까지, 5초에서 10분'), v ? null : see, bar,
    field('제목', title), field('광고주 이름', store), field('누르면 갈 곳', href, '비워 두면 단추가 없어요. 앱 안 주소(#/)나 https 주소'), field('톡 팝업 광고 자리', spot, '한 자리에 영상 하나. 새로 고르면 먼저 있던 영상은 빠져요'),
    h('label', { class: 'av-check' }, rights, h('span', {}, '이 영상과 음악을 써도 되는 권리를 확인했어요')),
    actBtn(v ? '저장' : '올리고 공개', 'btn--block', async () => {
      if (!title.value.trim() || !store.value.trim()) throw new Error('제목과 광고주 이름을 적어 주세요.');
      if (!rights.checked) throw new Error('영상을 써도 되는 권리를 확인해 주세요.');
      let file = v?.hls_url?.split('/').pop() ?? '', ms = Number(v?.duration_ms ?? 0);
      if (!v) {
        const f = pick.files?.[0]; if (!f) throw new Error('영상 파일을 골라 주세요.');
        if (f.size > MAX) throw new Error('영상은 100MB까지 올릴 수 있어요.'); if (!Number.isFinite(see.duration)) throw new Error('영상 길이를 읽지 못했어요. 미리 보기가 나오는지 확인해 주세요.');
        ms = Math.round(see.duration * 1000); if (ms < 5000 || ms > 600_000) throw new Error('영상 길이는 5초에서 10분 사이여야 해요.');
        bar.hidden = false; file = await send(f, (k) => { bar.value = k; });
      }
      done(await post<View>({ do: 'save', file, title: title.value, store: store.value, durationMs: ms, rights: true, href: href.value.trim(), spot: spot.value })); toast(tr('저장했어요.')); m.close();
    })), { label: v ? '영상 고치기' : '영상 올리기', onClose: () => { if (url) URL.revokeObjectURL(url); } });
}

function remove(v: Vid, done: (x: View) => void) {
  const m = openModal(h('section', { class: 'sheet av-edit' }, h('h2', {}, '영상을 삭제할까요?'), h('p', {}, raw(v.title)), h('p', { class: 'muted' }, '서버의 영상 파일도 지워져서 되돌릴 수 없어요. 회원이 이미 받은 포인트는 그대로예요. 잠깐 내리려면 숨기기를 쓰세요.'),
    h('div', { class: 'av-two' }, h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => m.close() }, '취소'), actBtn('삭제', '', async () => { done(await post<View>({ do: 'delete', id: v.id })); toast(tr('영상을 삭제했어요.')); m.close(); }))), { label: '영상을 삭제할까요?' });
}
function snsBox(list: Sns[], owner: boolean, done: (x: View) => void): HTMLElement {
  const rows = h('ul', { class: 'av-list' }), row = (x: Sns) => {
    const url = h('input', { class: 'inp', maxlength: 300, value: x.url, 'aria-label': '영상 주소', placeholder: 'https://', disabled: !owner }), title = h('input', { class: 'inp', maxlength: 60, value: x.title, 'aria-label': '영상 제목', placeholder: '제목', disabled: !owner }), text = h('textarea', { class: 'inp', maxlength: 120, rows: 2, 'aria-label': '광고 문구', placeholder: '광고 문구 (10초 보면 포인트, 비우면 포인트 없음)', disabled: !owner }), on = h('input', { type: 'checkbox', checked: x.on, disabled: !owner }); text.value = x.text ?? '';
    const del = owner ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm' }, '빼기') : null, li = h('li', { class: 'av-sns' }, title, url, text, h('div', { class: 'av-two' }, h('label', { class: 'av-check' }, on, h('span', {}, '보이기')), del)); if (del) del.onclick = () => li.remove();
    return Object.assign(li, { value: () => ({ url: url.value.trim(), title: title.value.trim(), text: text.value.trim(), on: on.checked }) });
  };
  rows.append(...list.map(row));
  return h('details', { class: 'av-more' }, h('summary', {}, tr('SNS 영상 링크 {0}개').replace('{0}', String(list.length))), h('p', { class: 'muted' }, '유튜브와 틱톡은 앱 안에서 재생되고, 인스타그램·스레드·네이버 블로그는 링크로 열려요. 포인트는 광고 문구를 10초 본 사람에게 한 번 줘요. 유튜브가 시청 보상을 금지해서 영상을 본 것에는 주지 않아요.'), rows,
    owner ? h('div', { class: 'av-two' }, h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => rows.prepend(row({ url: '', title: '', on: true })) }, '링크 더하기'), actBtn('링크 저장', '', async () => { done(await post<View>({ do: 'sns', list: [...rows.children].map((x) => (x as unknown as { value: () => Sns }).value()) })); toast(tr('저장했어요.')); })) : null);
}

export function videosSheet(owner: boolean): HTMLElement {
  const box = h('section', { class: 'sheet' }, h('h2', {}, '영상 광고'), h('p', { class: 'muted' }, '불러오는 중'));
  const paint = (x: View) => {
    const one = (v: Vid) => { const on = v.status === 'PUBLISHED', spot = SPOTS.find(([k]) => k && k === v.spot)?.[1];
      return h('li', { class: 'av-row' }, h('div', {}, h('b', {}, raw(v.title)), h('small', { class: 'muted num' }, raw([v.store_name, `${Math.round(Number(v.duration_ms) / 1000)}${tr('초')}`, tr(on ? '공개' : '숨김'), spot ? tr(spot) : ''].filter(Boolean).join(', '))), h('small', { class: 'muted num' }, tr('포인트 받은 사람 {0}명, 나간 포인트 {1}P').replace('{0}', fmtNum(v.viewers)).replace('{1}', fmtNum(v.paid)))),
        owner ? h('div', { class: 'av-two' }, h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => edit(v, paint) }, '고치기'), actBtn(on ? '숨기기' : '공개하기', 'btn--ghost btn--sm', async () => paint(await post<View>({ do: 'toggle', id: v.id, on: !on }))), h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => remove(v, paint) }, '삭제')) : null); };
    set(box, h('h2', {}, '영상 광고'), h('p', { class: 'muted' }, '끝까지 본 사람에게 한 번만 포인트를 줘요. 포인트와 하루 편수는 위의 포인트 설정에서 바꿔요.'), owner ? h('button', { type: 'button', class: 'btn btn--block', onclick: () => edit(null, paint) }, '영상 올리기') : h('p', { class: 'muted' }, '영상은 총관리자만 바꿀 수 있어요.'),
      x.videos.length ? h('ul', { class: 'av-list' }, ...x.videos.map(one)) : h('p', { class: 'muted' }, '아직 올린 영상이 없어요.'), snsBox(x.sns, owner, paint));
  };
  void api.raw<View>('GET', PATH).then(paint, () => set(box, h('h2', {}, '영상 광고'), h('p', { class: 'muted' }, '쇼핑 서버에 아직 영상 광고 기능이 없어요. 서버를 올린 뒤에 보여요.')));
  return box;
}
