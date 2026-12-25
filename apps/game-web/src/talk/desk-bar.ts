/** 상담 톡 방의 입력 칸 위 한 줄: 운영자의 '자주 쓰는 답', 상담 끝내기 */
import '../shops.css';
import { h, tr } from '../ui/dom.ts';
import { asker, DESKCHAT, deskSeen, deskState } from './desk-chat.ts';
import type { Support } from './desk.ts';
import type { MatrixClient, Room } from './matrix.ts';
import { actBtn } from './session.ts';

export interface DeskBar { key: string; el: HTMLElement | null }
/** 입력 칸 위 한 줄. quick: 자주 쓰는 답을 고르는 창 열기(운영자만) */
export function deskBar(c: MatrixClient, r: Room, s: Support | null | undefined, old: DeskBar | null, quick: () => void): DeskBar {
  const me = c.session.userId, st = deskState(r), mine = asker(r) === me, ok = deskSeen(r, me, s) === 'ok', key = `desk|${r.id}|${ok}|${mine}|${st}|${s?.days}|${s?.hours}`;
  if (old?.key === key) return old; // 같은 내용이면 누르던 단추를 그대로 둔다
  const say = !ok ? '' : st === 'done' ? (mine ? '상담이 끝났어요. 더 궁금하면 이어서 적어 주세요.' : '끝난 상담이에요. 회원이 다시 쓰면 열려요.') : mine ? [s!.hours && `${tr('답하는 시간')}: ${s!.hours}`, tr('글은 {0}일 뒤 지워져요').replace('{0}', String(s!.days))].filter(Boolean).join(' · ') : '';
  const end = ok && (st === 'said' || st === 'wait' && !mine) ? actBtn(mine ? '해결됐어요' : '상담 끝내기', 'btn--ghost btn--sm', async () => { await c.setState(r.id, DESKCHAT, { done: true }); }) : null;
  const pick = ok && !mine ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: quick }, '자주 쓰는 답') : null;
  return { key, el: say || end || pick ? h('div', { class: 'sh-now' }, say ? h('p', { class: 'muted', style: 'flex:1;margin:0' }, say) : null, pick, end) : null };
}
