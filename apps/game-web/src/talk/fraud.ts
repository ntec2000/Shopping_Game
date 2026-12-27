/** 사기·거짓 판매 신고(talk-api/fraud.php): 사유 → 증거(고른 대화 줄·사진) → 접수 번호. 내 신고 진행 상태와, 나를 신고한 것에 해명.
 *  계좌번호는 받지 않는다(서버도 긴 숫자를 가린다). 대화는 고른 줄만 보낸다 */
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn, talkPage } from './session.ts';
import type { MatrixClient, Msg } from './matrix.ts';

export interface FraudTarget { kind: 'listing' | 'user' | 'chat' | 'shop' | 'quote'; user: string; room?: string; event?: string; title?: string }
type Row = Record<string, unknown>;
const REASONS: [string, string][] = [['nogoods', '돈을 보냈는데 물건이 안 와요'], ['wrong', '설명과 다른 물건이 왔어요'], ['fake', '가짜·짝퉁이에요'], ['offsite', '앱 밖 결제·링크로 유도해요'], ['privacy', '개인정보를 요구해요'], ['other', '그 밖의 사기 의심']];
const STATUS: Record<string, string> = { received: '접수됨', checking: '확인 중', action: '조치함', closed: '처리 끝', false: '사실과 달라 닫음' };
const HELP = '돈을 보냈다면 바로 112(경찰)나 1332(금융감독원)에 지급정지를 요청하고, 경찰청 사이버범죄 신고시스템(ecrm.police.go.kr)에 신고하세요. 번호와 주소는 바뀔 수 있어요.';

async function call(c: MatrixClient, q: Row): Promise<Row> {
  const r = await fetch('/talk-api/fraud.php', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.session.token}` }, body: JSON.stringify(q), signal: AbortSignal.timeout(20_000) });
  const j = await r.json().catch(() => ({})) as Row;
  if (!r.ok) throw new Error(typeof j.message === 'string' ? j.message : tr('잠시 후 다시 시도해 주세요.'));
  return j;
}

/** 여러 사람이 신고해 잠시 가린 판매 글(장터 목록에서 뺀다). 못 받으면 아무것도 가리지 않는다. 5분마다 새로 */
let hiddenAt = 0, hiddenSet: ReadonlySet<string> = new Set();
export async function fraudHidden(c: MatrixClient): Promise<ReadonlySet<string>> {
  if (Date.now() - hiddenAt < 300_000) return hiddenSet;
  hiddenAt = Date.now();
  const got = await call(c, { do: 'hidden' }).catch(() => ({ events: [] }) as Row);
  hiddenSet = new Set((Array.isArray(got.events) ? got.events : []).filter((x): x is string => typeof x === 'string'));
  return hiddenSet;
}

export function openFraud(c: MatrixClient, target: FraudTarget, lines: readonly Msg[] = []) {
  const reason = h('div', { class: 'fr-reasons', role: 'radiogroup', 'aria-label': '신고 사유' }, ...REASONS.map(([v, t], i) => h('label', { class: 'ml-check' }, h('input', { type: 'radio', name: 'fr-reason', value: v, checked: !i }), t)));
  const amount = h('input', { class: 'inp', type: 'number', min: 0, step: 1000, inputmode: 'numeric', placeholder: '피해 금액 (원, 없으면 비워 두기)', 'aria-label': '피해 금액' }) as HTMLInputElement;
  const text = h('textarea', { class: 'inp', rows: 4, maxlength: 1000, placeholder: '있었던 일을 적어 주세요. 계좌번호는 적지 마세요.', 'aria-label': '있었던 일' }) as HTMLTextAreaElement;
  const picks = lines.filter((m) => m.body).slice(-30).map((m) => ({ m, el: h('input', { type: 'checkbox' }) as HTMLInputElement }));
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true }) as HTMLInputElement;
  const box = openModal(h('div', { class: 'sheet fr' }, h('h2', {}, '사기·거짓 판매 신고'), target.title ? h('p', { class: 'muted' }, raw(target.title)) : null,
    h('h3', {}, '무슨 일이 있었나요?'), reason, amount, text,
    picks.length ? h('details', { class: 'fr-lines' }, h('summary', {}, '증거로 보낼 대화 고르기 (고른 줄만 보내요)'), ...picks.map((x) => h('label', { class: 'ml-check' }, x.el, raw(x.m.body.slice(0, 120))))) : null,
    h('label', { class: 'field' }, '증거 사진 (이체 확인 화면 등, 5장까지)', file),
    h('p', { class: 'fr-help' }, HELP),
    actBtn('신고 접수', 'btn--block btn--lg', async () => {
      const r = (reason.querySelector('input:checked') as HTMLInputElement | null)?.value ?? 'other';
      const won = Math.max(0, Math.min(1_000_000_000, Math.floor(Number(amount.value) || 0)));
      const photos: string[] = [];
      for (const f of [...(file.files ?? [])].slice(0, 5)) { if (f.size > 10_000_000) throw new Error(tr('사진은 한 장에 10MB까지예요.')); photos.push(await c.upload(f, 'evidence.jpg')); }
      const got = await call(c, { do: 'open', target: { kind: target.kind, user: target.user, room: target.room ?? '', event: target.event ?? '', title: target.title ?? '' }, reason: r, amount: won, money: won > 0, text: text.value.trim(),
        lines: picks.filter((x) => x.el.checked).slice(-20).map((x) => ({ who: x.m.sender, body: x.m.body.slice(0, 300), ts: x.m.ts })), photos });
      mineCache = null;
      set(box.box, h('div', { class: 'sheet fr' }, h('h2', {}, got.again ? '이미 접수한 신고예요' : '신고를 접수했어요'), h('p', {}, tr('접수 번호'), ' ', h('b', { class: 'num' }, raw(String(got.no)))),
        h('p', {}, '관리자가 확인한 뒤 결과를 알려 드려요. 진행 상태는 마이 → 내 신고에서 볼 수 있어요.'), h('p', { class: 'fr-help' }, HELP),
        h('a', { class: 'btn btn--block', href: '#/fraud', onclick: () => box.close() }, '내 신고 보기')));
    })), { label: '사기·거짓 판매 신고' });
}

/** #/fraud: 내가 한 신고와 나에 대한 신고(해명 한 번) */
let mineCache: { mine: Row[]; against: Row[] } | null = null;
export function fraudPage() {
  const day = (s: unknown) => new Date(Number(s) * 1000).toLocaleDateString();
  const row = (x: Row, extra: HTMLElement | null) => h('li', { class: 'fr-row' }, h('div', {}, h('b', { class: 'num' }, raw(String(x.no))), h('small', {}, ` · ${day(x.at)}`)),
    h('p', {}, raw(String(x.title || '')), ' ', h('span', { class: 'fr-st', 'data-s': String(x.status) }, STATUS[String(x.status)] ?? '')), x.answer ? h('p', { class: 'muted' }, raw(String(x.answer))) : null, extra);
  const fill = (c: MatrixClient, host: HTMLElement, got: { mine: Row[]; against: Row[] }) => set(host,
    h('section', {}, h('h2', {}, '내가 한 신고'), got.mine.length ? h('ul', { class: 'fr-list' }, ...got.mine.map((x) => row(x, null))) : h('p', { class: 'muted' }, '아직 없어요.')),
    got.against.length ? h('section', {}, h('h2', {}, '나에 대한 신고'), h('p', { class: 'muted' }, '누가 신고했는지는 보이지 않아요. 사실과 다르면 해명을 한 번 보낼 수 있어요.'),
      h('ul', { class: 'fr-list' }, ...got.against.map((x) => row(x, x.appealed ? h('small', {}, '해명을 보냈어요') : actBtn('해명 보내기', 'btn--line btn--sm', async () => {
        const t = h('textarea', { class: 'inp', rows: 4, maxlength: 1000, 'aria-label': '해명' }) as HTMLTextAreaElement;
        const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '해명 보내기'), t, actBtn('보내기', 'btn--block', async () => {
          await call(c, { do: 'appeal', no: x.no, text: t.value }); m.close(); toast('해명을 보냈어요.'); x.appealed = true; fill(c, host, got);
        })), { label: '해명 보내기' });
      }))))) : null,
    h('p', { class: 'fr-help' }, HELP));
  return talkPage('내 신고', (c) => {
    const host = h('div', { class: 'fr-page' }, h('p', { class: 'bd-empty' }, '불러오는 중이에요…'));
    if (mineCache) fill(c, host, mineCache);
    else void Promise.all([call(c, { do: 'mine' }), call(c, { do: 'against' })])
      .then(([a, b]) => { mineCache = { mine: (a.cases ?? []) as Row[], against: (b.cases ?? []) as Row[] }; fill(c, host, mineCache); }, (e: Error) => set(host, h('p', { class: 'bd-empty' }, raw(e.message))));
    return [host];
  });
}
