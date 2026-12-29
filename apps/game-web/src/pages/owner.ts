/** 사장님 화면 (#/owner): 관리자가 준 매장 코드로 들어와 팝업 광고·경품·타임세일을 신청하고 후기에 답글 */
import { ownerTop } from './tops-talk.ts';
import { TALK } from '../talk/flag.ts';
import { api } from '../api/index.ts';
import { fmtWon, h, set, toast, withBusy, tr } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { openModal } from '../ui/modal.ts';
import { qrImg } from '../ui/qr.ts';
import { loading, retryView } from './common.ts';
import { ownerOrders } from './orders.ts';
import { POPUP_PRICE } from '../market/rules.ts';
import { couponCodeFromQr } from '../market/coupon-qr.ts';

const KEY = 'kkb-owner'; // 탭을 닫으면 지워지는 sessionStorage (공용 기기 대비)
const getCode = () => { try { return sessionStorage.getItem(KEY) ?? ''; } catch { return ''; } };
const setCode = (c: string) => { try { if (c) sessionStorage.setItem(KEY, c); else sessionStorage.removeItem(KEY); } catch { /* 무시 */ } };

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const base = new URL(import.meta.env.VITE_API_BASE ?? '/api', location.href).toString().replace(/\/$/, '');
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Kg-Store': getCode() };
  if (method === 'POST') { headers['Content-Type'] = 'application/json'; headers['Idempotency-Key'] = crypto.randomUUID(); }
  const res = await fetch(`${base}${path}`, { method, headers, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined, credentials: 'omit', cache: 'no-store' });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(j.message ?? '요청을 처리하지 못했어요'), { status: res.status });
  return j as T;
}
const fail = (e: unknown) => toast(e instanceof Error ? e.message : '연결이 불안정해요', 'err');

interface Dash {
  store: { id: string; name: string; bizNo: string | null }; adBalance: number; popupPrice: number; stampQr?: boolean;
  popups: { id: number; week_start: string; title: string; status: string; views: number; clicks: number }[];
  prizes: { id: number; title: string; qty: number; mode: string; status: string; valid_until: string; claims: number }[];
  timesales: { id: number; title: string; sale_price: number; status: string }[];
  reviews: { list: { id: number; name: string; keywords: string[]; body: string | null; reply: string | null }[] };
}
const ST: Record<string, string> = { PENDING_PAY: '입금 대기', PENDING_REVIEW: '검토 중', SCHEDULED: '예약됨', REJECTED: '반려', CANCELLED: '취소', PENDING: '검토 중', OPEN: '진행 중', DRAWN: '추첨 끝', CLOSED: '끝', SOLD: '판매됨', ENDED: '마감', HIDDEN: '가려짐', ACCEPTED: '수락', DECLINED: '거절', COUNTERED: '역제안', EXPIRED: '시간 지남' };
const tag = (s: string) => h('span', { class: 'tag' }, ST[s] ?? s);
const field = (label: string, attrs: Record<string, string>) => { const i = h('input', { class: 'inp', ...attrs, 'aria-label': label, placeholder: attrs.placeholder ?? label }); return i; };
const nextMonday = () => { const d = new Date(Date.now() + 9 * 3_600_000); d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7 || 7)); return d.toISOString().slice(0, 10); };
const nowLocal = (h = 0) => new Date(Date.now() + (9 + h) * 3_600_000 + 10 * 60_000).toISOString().slice(0, 16);

function form(title: string, note: string, inputs: HTMLElement[], submit: string, fn: () => Promise<void>) {
  const b = h('button', { type: 'button', class: 'btn btn--block' }, submit);
  b.addEventListener('click', () => void withBusy(b, async () => { try { await fn(); } catch (e) { fail(e); } }));
  return h('details', { class: 'own-form' }, h('summary', {}, title), h('p', { class: 'muted small' }, note), ...inputs, b);
}

/** 계산대에 띄워 두는 도장 QR. 5분마다 새로 받고, 못 받으면 지난 QR을 지운다 */
async function openStampQr() {
  let timer = 0, shut = false;
  const box = h('div', { class: 'wl-qr' });
  const draw = async () => {
    let next = 15_000;
    try {
      const r = await call<{ code: string; nextMs: number }>('GET', '/v1/owner/stamp');
      set(box, qrImg(`${location.origin}${location.pathname}#/stamp?c=${r.code}`, '방문 도장 QR 코드', 220), h('p', {}, '손님이 휴대폰 카메라로 찍으면 하루 1개 받아요. QR은 5분마다 바뀌어요.'));
      next = r.nextMs + 500;
    } catch (e) { set(box, h('p', { role: 'alert' }, e instanceof Error ? e.message : '연결이 불안정해요')); }
    if (!shut) timer = window.setTimeout(() => void draw(), next);
  };
  openModal(h('div', { class: 'sheet' }, h('h2', {}, '방문 도장 QR'), box), { label: '방문 도장 QR', onClose: () => { shut = true; clearTimeout(timer); } });
  await draw();
}

export function ownerPage(): Page {
  const el = h('div', {}), all = TALK ? h('div', { class: 'ly-stack' }, ownerTop(), el) : el;
  let stopScanner: (() => void) | undefined;
  let scannerGeneration = 0;
  let orders: ReturnType<typeof ownerOrders> | undefined;
  const pg: Page = { el: all, title: '사장님', dispose: () => { scannerGeneration++; stopScanner?.(); orders?.stop(); } };
  const login = () => {
    const code = field('매장 코드', { placeholder: '예: s21:ABCD2345EF', autocomplete: 'off', spellcheck: 'false' });
    const b = h('button', { type: 'button', class: 'btn btn--block btn--lg' }, '들어가기');
    b.addEventListener('click', () => { setCode(code.value.trim()); void load(); });
    set(el, h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '사장님 화면')),
      h('p', {}, '관리자에게 받은 매장 코드를 넣어 주세요. 이 창을 닫으면 코드는 지워져요.'), code, b),
      h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '여기서 할 수 있는 일')),
        h('ul', { class: 'how' }, h('li', {}, `팝업 광고: 1주 ${fmtWon(POPUP_PRICE)}, 계좌이체 후 관리자 확인`), h('li', {}, '경품: 무료 시식권 등을 선착순·무료 응모로'),
          h('li', {}, '픽업 주문 받기'), h('li', {}, '타임세일·후기 답글'))));
  };
  async function load() {
    orders?.stop();
    scannerGeneration++;
    stopScanner?.();
    if (api.mode === 'mock') { set(el, h('p', { class: 'notice' }, '미리보기에서는 사장님 화면을 쓸 수 없어요. 서버에 올린 뒤 매장 코드로 들어와 주세요.')); login(); return; }
    if (!/^[\w-]{1,16}:[A-Z2-9]{10}$/.test(getCode())) { login(); return; }
    set(el, loading(4));
    let d: Dash;
    try { d = await call<Dash>('GET', '/v1/owner'); } catch (e) { if ((e as { status?: number }).status === 401) { setCode(''); toast('매장 코드가 맞지 않아요', 'err'); login(); } else set(el, retryView(load)); return; }
    const done = (msg: string) => { toast(msg); void load(); };
    const pop = [field('시작 주(월요일)', { type: 'date', value: nextMonday() }), field('광고 문구 (40자)', { maxlength: '40' }), field('설명 (80자, 선택)', { maxlength: '80' }), field('입금자 이름', { maxlength: '20' })];
    const prize = [field('경품 이름 (예: 아메리카노 무료 시식권)', { maxlength: '40' }), field('경품 가격(원, 3만원까지)', { type: 'number', inputmode: 'numeric' }), field('수량 (100개까지)', { type: 'number', inputmode: 'numeric' }),
      field('유효기간', { type: 'date' }), field('사용 조건 (선택)', { maxlength: '120' })];
    const mode = h('select', { class: 'inp', 'aria-label': '받는 방식' }, h('option', { value: 'FIRST_COME' }, '선착순'), h('option', { value: 'RAFFLE' }, '무료 응모 (관리자 추첨)'));
    const sale = [field('타임세일 이름', { maxlength: '40' }), field('정상가(원)', { type: 'number' }), field('할인가(원)', { type: 'number' }), field('시작', { type: 'datetime-local', value: nowLocal() }), field('끝 (6시간 안)', { type: 'datetime-local', value: nowLocal(2) })];
    const redeem = field('손님 쿠폰 코드 10자리', { maxlength: '12', autocomplete: 'off', value: new URLSearchParams(location.hash.split('?')[1] ?? '').get('redeem') ?? '' }); // 손님 QR을 카메라로 찍으면 채워짐
    const scan = h('button', { type: 'button', class: 'btn btn--line btn--block' }, '카메라로 쿠폰 QR 읽기');
    const video = h('video', { playsinline: '', muted: '', 'aria-label': '쿠폰 QR 카메라' }) as HTMLVideoElement;
    video.hidden = true;
    scan.addEventListener('click', async () => {
      if (stopScanner) { stopScanner(); return; }
      type Detector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
      const Barcode = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => Detector }).BarcodeDetector;
      if (!Barcode || !navigator.mediaDevices?.getUserMedia) { toast('이 브라우저에서는 카메라 스캔을 지원하지 않아요. 쿠폰 코드를 직접 입력해 주세요.', 'err'); return; }
      scan.disabled = true;
      const generation = scannerGeneration;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (generation !== scannerGeneration) { stream.getTracks().forEach((track) => track.stop()); return; }
        let active = true;
        video.srcObject = stream; video.hidden = false;
        stopScanner = () => { active = false; stream.getTracks().forEach((track) => track.stop()); video.srcObject = null; video.hidden = true; scan.textContent = tr('카메라로 쿠폰 QR 읽기'); stopScanner = undefined; };
        await video.play();
        const detector = new Barcode({ formats: ['qr_code'] });
        scan.textContent = tr('카메라 닫기'); scan.disabled = false;
        const read = async () => {
          if (!active) return;
          try {
            const codes = await detector.detect(video);
            const code = codes.map((entry) => couponCodeFromQr(entry.rawValue, location.origin, location.pathname)).find(Boolean);
            if (code) { redeem.value = code; stopScanner?.(); toast('쿠폰 코드를 읽었어요. 확인 후 사용 처리해 주세요.'); return; }
          } catch { /* A frame may not be ready yet. */ }
          if (active) window.setTimeout(() => void read(), 250);
        };
        void read();
      } catch { stopScanner?.(); toast('카메라를 열 수 없어요. 권한을 확인하거나 코드를 직접 입력해 주세요.', 'err'); }
      finally { scan.disabled = false; }
    });
    const plan = [field('시작 월', { type: 'month' }), field('입금자 이름', { maxlength: '20' }), field('돌림판 경품 (예: 비빔밥 무료 시식권 10장, 1천원 할인권 30장)', { maxlength: '120' })];
    const v = (i: HTMLElement) => (i as HTMLInputElement).value;
    const n = (i: HTMLElement) => Number(v(i));
    const replyRow = (r: Dash['reviews']['list'][number]) => {
      if (r.reply) return h('li', {}, h('b', {}, r.name), ' ', r.keywords.join(' · '), h('p', { class: 'rv-reply' }, '답글: ', r.reply));
      const t = field('답글 (100자)', { maxlength: '100' });
      const b = h('button', { type: 'button', class: 'btn btn--sm' }, '답글');
      b.addEventListener('click', () => void withBusy(b, async () => { try { await call('POST', `/v1/owner/reviews/${r.id}/reply`, { text: v(t) }); done('답글을 달았어요'); } catch (e) { fail(e); } }));
      return h('li', {}, h('b', {}, r.name), ' ', r.keywords.join(' · '), r.body ? h('p', {}, r.body) : null, t, b);
    };
    const logout = h('button', { type: 'button', class: 'btn btn--ghost btn--sm' }, '나가기');
    logout.addEventListener('click', () => { scannerGeneration++; stopScanner?.(); orders?.stop(); setCode(''); login(); });
    set(el,
      h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, d.store.name), logout),
        h('p', { class: 'num' }, `광고 포인트 ${d.adBalance.toLocaleString('ko-KR')}P`), d.store.bizNo ? null : h('p', { class: 'notice' }, '사업자 정보가 없어요. 관리자에게 사업자등록번호를 알려 주세요 (손님에게 판매자 정보로 보여요).')),
      (orders = ownerOrders(call, fail)).el,
      d.stampQr ? h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '단골 도장')), h('p', { class: 'muted' }, '계산대 화면에 QR을 띄워 두면 방문한 손님만 도장을 받아요.'),
        (() => { const b = h('button', { type: 'button', class: 'btn btn--block' }, '도장 QR 보이기'); b.addEventListener('click', () => void withBusy(b, openStampQr)); return b; })()) : null,
      h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '쿠폰 사용 처리')), redeem, scan, video,
        (() => { const b = h('button', { type: 'button', class: 'btn btn--block' }, '사용 완료로 바꾸기'); b.addEventListener('click', () => void withBusy(b, async () => { try { const r = await call<{ title: string }>('POST', '/v1/owner/prizes/redeem', { code: v(redeem) }); done(`「${r.title}」 사용 완료`); } catch (e) { fail(e); } })); return b; })()),
      h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '월정액 광고'), h('span', { class: 'pill' }, '월 50,000원')),
        h('ul', { class: 'own-list' }, h('li', {}, '앱 첫 화면·게임 화면 광고 (15분마다 바뀜)'), h('li', {}, '우리 매장 경품 돌림판 (시식권·상품교환권·할인권, 손님 무료 응모)'), h('li', {}, '손님 지갑 쿠폰 QR 사용 처리')),
        ...plan, (() => { const b = h('button', { type: 'button', class: 'btn btn--block' }, '월정액 신청 (계좌 입금 후 관리자 확인)'); b.addEventListener('click', () => void withBusy(b, async () => { try { const r = await call<{ note: string }>('POST', '/v1/owner/plan', { month: v(plan[0]!), depositor: v(plan[1]!), prizes: v(plan[2]!) }); done(r.note || '신청했어요'); } catch (e) { fail(e); } })); return b; })(),
        h('p', { class: 'lx-fine' }, '경품은 매장이 직접 내는 판촉 쿠폰이에요. 손님은 돈·포인트 없이 하루 한 번 무료로 응모해요.')),
      h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '신청하기')),
        form(`📢 팝업 광고 (1주 ${fmtWon(d.popupPrice)})`, '월요일부터 1주 노출. 계좌이체 후 관리자가 확인하면 시작돼요. 시작한 뒤에는 취소·환불이 안 돼요.', pop, '광고 신청',
          async () => { const r = await call<{ note: string }>('POST', '/v1/owner/popups', { weekStart: v(pop[0]!), title: v(pop[1]!), body: v(pop[2]!), depositor: v(pop[3]!) }); done(r.note); }),
        form('🎁 경품 걸기', '게임 결과와 상관없이 선착순 또는 무료 응모로만 나눠 줘요. 가격 3만원·수량 100개·기간 90일까지.', [...prize, mode], '경품 신청',
          async () => { await call('POST', '/v1/owner/prizes', { title: v(prize[0]!), valueWon: n(prize[1]!), qty: n(prize[2]!), validUntil: v(prize[3]!), terms: v(prize[4]!), mode: mode.value }); done('신청했어요. 관리자 확인 뒤 열려요'); }),
        form('⏱ 타임세일', '최대 6시간, 1주에 2번까지.', sale, '타임세일 신청',
          async () => { await call('POST', '/v1/owner/timesales', { title: v(sale[0]!), normalPrice: n(sale[1]!), salePrice: n(sale[2]!), startsAt: v(sale[3]!), endsAt: v(sale[4]!) }); done('신청했어요'); })),
      h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '신청 현황')),
        h('h3', {}, '팝업 광고'), h('ul', { class: 'own-list' }, ...d.popups.map((p) => h('li', {}, `${p.week_start} 「${p.title}」 `, tag(p.status), h('small', { class: 'muted num' }, ` 노출 ${p.views} · 눌림 ${p.clicks}`)))),
        h('h3', {}, '경품'), h('ul', { class: 'own-list' }, ...d.prizes.map((p) => h('li', {}, `「${p.title}」 ${p.mode === 'RAFFLE' ? '응모' : '선착순'} ${p.claims}/${p.qty} `, tag(p.status)))),
        h('h3', {}, '타임세일'), h('ul', { class: 'own-list' }, ...d.timesales.map((t) => h('li', {}, `「${t.title}」 ${fmtWon(t.sale_price)} `, tag(t.status))))),
      d.reviews.list.length ? h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '후기')), h('ul', { class: 'own-list' }, ...d.reviews.list.map(replyRow))) : null,
      h('p', { class: 'notice' }, '까까바톡 게임쇼핑은 거래 당사자가 아니에요. 광고·경품·타임세일 내용과 상품·서비스의 책임은 매장에 있어요.'));
  }
  void load();
  return pg;
}
