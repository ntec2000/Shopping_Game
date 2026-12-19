/** 비밀 대화 안내, 안전 번호, 열쇠 보관 */
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { FullCrypt } from './crypt.ts';
import type { MatrixClient, Room } from './matrix.ts';
import { actBtn, paint } from './session.ts';

const full = async (c: MatrixClient) => await c.ensureCrypt() as FullCrypt;
const secretInput = (label: string) => h('input', { class: 'inp', type: 'password', autocomplete: 'off', maxlength: 200, 'aria-label': label, placeholder: label });

/** 열쇠 보관 켜기, 되살리기, 새로 시작 */
export function keybox(c: MatrixClient): HTMLElement {
  const box = h('div', {}, h('p', { class: 'muted' }, '확인하고 있어요'));
  const fresh = (text: string) => {
    const a = secretInput('새 비밀번호 (열 글자 이상)'), b = secretInput('비밀번호 한 번 더');
    return [h('p', {}, text), a, b, actBtn('열쇠 보관 켜기', 'btn--block', async () => {
      if (a.value !== b.value) { toast('두 번 넣은 비밀번호가 달라요.', 'err'); return; }
      await (await full(c)).backupNew(a.value); a.value = b.value = ''; toast('열쇠 보관을 켰어요.'); await draw();
    })];
  };
  const draw = async () => {
    const state = await (await full(c)).backup();
    if (state === 'on') { set(box, h('p', {}, '✓ 이 기기가 열쇠를 보관하고 있어요. 휴대폰을 바꿔도 비밀번호를 넣으면 지난 비밀 대화를 볼 수 있어요.')); return; }
    if (state === 'off') { set(box, ...fresh('로그아웃하거나 휴대폰을 바꾸면 지난 비밀 대화를 볼 수 없어요. 비밀번호를 정해 두면 잠근 열쇠를 서버에 보관했다가 되살려요. 이 비밀번호는 까까바톡도 모르니 잊으면 되찾을 수 없어요.')); return; }
    const pw = secretInput('열쇠 보관 비밀번호');
    set(box, h('p', {}, '전에 보관한 열쇠가 있어요. 그때 정한 비밀번호를 넣으면 지난 비밀 대화를 볼 수 있어요.'), pw,
      actBtn('지난 대화 열기', 'btn--block', async () => {
        const x = await full(c), n = await x.backupOpen(pw.value).finally(() => { pw.value = ''; });
        for (const r of c.rooms.values()) if (r.encrypted) await c.unlock(r);
        toast(tr(`열쇠 ${n}개를 되살렸어요.`)); paint(); await draw();
      }),
      actBtn('비밀번호를 잊었어요', 'btn--ghost btn--block', async () => set(box, ...fresh('새로 시작하면 전에 보관한 열쇠는 더 쓸 수 없어요. 이 기기에 있는 열쇠부터 다시 보관해요.'))));
  };
  void draw().catch(() => set(box, h('p', {}, c.cryptFail || '확인하지 못했어요. 잠시 후 다시 열어 주세요.')));
  return box;
}
export const openKeybox = (c: MatrixClient) => openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '비밀 대화 열쇠 보관'), keybox(c)), { label: '비밀 대화 열쇠 보관' });

export function openSecretInfo(c: MatrixClient, r: Room) {
  const num = h('p', { class: 'talk-safety', role: 'status' }, '확인하고 있어요');
  openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '비밀 대화 안내'),
    h('p', {}, '이 방의 글, 사진, 파일은 참여한 사람의 기기에서만 열려요. 서버도 내용을 볼 수 없어요. 누가 언제 보냈는지와 방 이름은 서버가 알 수 있어요.'),
    h('p', { class: 'muted' }, '번역, AI 요약, 투표, 일정처럼 서버나 방에 내용을 남기는 기능은 이 방에서 쓸 수 없어요.'),
    h('h3', {}, '안전 번호'), num, h('p', { class: 'muted' }, '만나거나 전화로 상대 화면의 번호와 같은지 확인하세요. 같으면 중간에 끼어든 사람이 없어요. 누가 다시 로그인하면 번호가 바뀔 수 있어요.'),
    h('h3', {}, '열쇠 보관'), keybox(c)), { label: '비밀 대화 안내' });
  void full(c).then((x) => x.safety(r)).then((v) => set(num, raw(v)), () => { num.textContent = tr('확인하지 못했어요. 잠시 후 다시 열어 주세요.'); });
}
