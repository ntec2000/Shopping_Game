/** 카드 능력을 쉬운 말로 풀어 쓴다. 글을 따로 적지 않고 cards.json의 능력에서 만든다 */
import { tr } from '../../ui/dom.ts';
import { CARD, type CardDef, type Fx } from './engine.ts';

export const KIND = ['떠돌이', '햇살 왕국', '붉은달 마을', '눈꽃 고원'] as const;
export const KEYWORD: Record<string, [string, string]> = {
  rush: ['돌진', '낸 차례에 바로 움직이고 공격해요'], guard: ['지킴이', '옆에 온 상대는 움직일 수 없고 지킴이부터 공격해야 해요'], range: ['원거리', '떨어진 상대도 공격해요'],
  fly: ['비행', '빈칸 어디로든 움직여요'], drain: ['흡혈', '준 피해만큼 내 대장이 회복해요'], shield: ['보호막', '처음 받는 피해를 한 번 막아요'], first: ['선제', '먼저 때려 쓰러뜨리면 반격을 받지 않아요'],
};
const WHO: Record<string, string> = { allies: '내 부하 모두', foes: '상대 부하 모두', near: '옆에 있는 상대 모두', myG: '내 대장' };
const PICK: Record<string, string> = { foe: '상대 하나', foeu: '상대 부하 하나', ally: '내 편 하나', allyu: '내 부하 하나' };

/** '대상: 하는 일' 모양이라 다른 언어로도 조각마다 옮길 수 있다 */
function line([op, who, n = 0, m = 0]: Fx, tg: string, i: number, all: Fx[]): string {
  const to = WHO[who] ?? (who === 't' ? PICK[tg] : undefined), N = Number(m);
  const what = op === 'dmg' ? tr(`피해 ${n}`) : op === 'heal' ? tr(`체력 ${n} 회복`) : op === 'buff' ? tr(N ? `공격 +${n}, 체력 +${N}` : `공격 +${n}`)
    : op === 'draw' ? tr(`카드 ${n}장 뽑기`) : op === 'stun' ? tr('다음 차례 쉬기') : op === 'key' ? tr(KEYWORD[String(n)]![0])
    : op === 'token' ? `${tr('옆 빈칸에 부르기')} (${tr(CARD.get(String(m))!.n)} ×${n})` : tr('주인 손으로 돌려보내기');
  return to && all[i - 1]?.[1] !== who ? `${tr(to)}: ${what}` : what;
}
/** 한 카드의 능력 글 */
export function cardText(c: CardDef): string {
  const fx = (l: Fx[] | undefined, head: string) => (l?.length ? [`${head ? `${tr(head)}: ` : ''}${l.map((f, i) => line(f, c.tg ?? '', i, l)).join(', ')}`] : []);
  const out = [...(c.w ?? []).map((w) => `${tr(KEYWORD[w]![0])} — ${tr(KEYWORD[w]![1])}`), ...fx(c.in, '낼 때'), ...fx(c.out, '쓰러질 때'), ...fx(c.fx, '')];
  return out.join('. ') || tr('특별한 능력은 없지만 튼튼해요');
}
