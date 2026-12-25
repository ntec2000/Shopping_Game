/** 운세 결과 카드 그림(1080×1350). 기기 안에서 그리고, 보내기를 눌러야 밖으로 나간다 */
import { APP_FONT } from '../ui/font.ts';
import { acts, h, locale, toast, tr } from '../ui/dom.ts';
import { saveFile } from '../ui/app-shell.ts';
import { openModal } from '../ui/modal.ts';
import { wrap } from '../ui/card-draw.ts';
import { actBtn, client } from '../talk/session.ts';

export interface CardPic { src: string; name: string; text: string; /** 뒤집힌 타로 */ rev?: boolean; /** 검정 한 색 그림이라 연두 칸 가운데에 작게 놓는다 */ mark?: boolean; /** 색이 있는 그림이라 연두 대신 옅은 회색 칸에 크게 놓는다 */ plate?: boolean }
export interface ResultCard { kind: string; title: string; cards: CardPic[]; tip?: string }
const W = 1080, H = 1350, PAD = 72, IN = W - PAD * 2, INK = 'rgb(16 16 16)', SOFT = 'rgb(75 75 75)';

export async function drawResult(r: ResultCard): Promise<Blob> {
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!; cv.width = W; cv.height = H;
  const css = getComputedStyle(document.documentElement), lime = css.getPropertyValue('--lime').trim();
  const say = [r.kind, r.title, r.tip ?? '', ...r.cards.flatMap((c) => [c.name, c.text])].map(tr).join('');
  const [pics] = await Promise.all([Promise.all(r.cards.map(async (c) => { const i = new Image(); i.src = c.src; await i.decode(); return i; })),
    ...[400, 600, 700].map((w) => document.fonts.load(`${w} 40px ${APP_FONT}`, say).catch(() => []))]);
  const put = (text: string, x: number, y: number, size: number, weight: number, color: string, lines: number, max: number) => {
    g.font = `${weight} ${size}px ${APP_FONT}`; g.fillStyle = color;
    const all = wrap((t) => g.measureText(t).width, tr(text), max), rows = all.slice(0, lines); if (all.length > lines) rows[lines - 1] = `${rows[lines - 1]!.trimEnd()}…`;
    rows.forEach((t, i) => g.fillText(t.trim(), x, y + i * size * 1.4)); return y + rows.length * size * 1.4;
  };
  g.fillStyle = 'white'; g.fillRect(0, 0, W, H);
  put(r.kind, PAD, 104, 34, 600, SOFT, 1, 600);
  g.textAlign = 'right'; put(new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' }).format(new Date()), W - PAD, 104, 34, 400, SOFT, 1, 320); g.textAlign = 'left';
  let y = put(r.title, PAD, 196, 68, 700, INK, 2, IN) - 40;
  const n = r.cards.length, gap = 28, mark = r.cards.every((c) => c.mark), w = n === 1 ? 300 : (IN - gap * (n - 1)) / n, tall = r.cards.every((c) => c.plate) ? 520 : mark ? Math.min(w, 300) : Math.min(w * 1.7, 500), cw = mark ? w : tall / 1.7;
  const left = (i: number) => n === 1 ? PAD : PAD + i * (w + gap) + (w - cw) / 2;
  r.cards.forEach((c, i) => {
    const x = left(i), im = pics[i]!; g.save(); g.beginPath(); g.roundRect(x, y, cw, tall, 28); g.clip();
    if (c.mark) { const s = c.plate ? cw * .8 : tall * .56; g.fillStyle = c.plate ? 'rgb(243 243 243)' : lime; g.fillRect(x, y, cw, tall); g.drawImage(im, x + (cw - s) / 2, y + (tall - s) / 2, s, s); }
    else { const k = Math.max(cw / im.width, tall / im.height); g.translate(x + cw / 2, y + tall / 2); if (c.rev) g.rotate(Math.PI); g.drawImage(im, -im.width * k / 2, -im.height * k / 2, im.width * k, im.height * k); }
    g.restore();
  });
  y += tall + 74;
  for (const c of r.cards) { y = put(c.name, PAD, y, 36, 700, INK, 1, IN); y = put(c.text, PAD, y - 2, 32, 400, SOFT, 2, IN) + 26; }
  if (r.tip && y < H - 190) { g.fillStyle = 'rgb(224 224 224)'; g.fillRect(PAD, y - 30, IN, 2); put(r.tip, PAD, y + 26, 32, 600, INK, 2, IN); }
  put('재미로 보는 풀이예요', PAD, H - 60, 28, 400, SOFT, 1, 600); g.textAlign = 'right'; put('까까바톡', W - PAD, H - 60, 28, 700, INK, 1, 300);
  return new Promise((ok, no) => cv.toBlob((b) => b ? ok(b) : no(new Error('그림을 만들지 못했어요.')), 'image/png'));
}

/** 결과 카드를 크게 보여 주고 톡·다른 앱·저장 가운데 고르게 한다 */
export async function openResult(r: ResultCard) {
  const f = new File([await drawResult(r)], 'kkakkaba-fortune.png', { type: 'image/png' }), see = h('canvas', { class: 'rc-pic', role: 'img', 'aria-label': `${tr(r.kind)}: ${tr(r.title)}` }), c = client;
  const b = await createImageBitmap(f); see.width = b.width; see.height = b.height; see.getContext('2d')!.drawImage(b, 0, 0); b.close();
  const box = openModal(h('div', { class: 'sheet' }, h('h2', {}, '결과 카드 그림'), see,
    actBtn('그림 저장', 'btn--block', async () => { await saveFile(f.name, f); toast('카드를 기기에 저장했어요.'); }),
    acts(c ? actBtn('톡으로 보내기', 'btn--line', async () => (await import('../talk/room-tools.ts')).openSendPicture(c, f, () => box.close())) : null,
      navigator.canShare?.({ files: [f] }) ? actBtn('다른 앱으로 공유', 'btn--line', async () => { try { await navigator.share({ files: [f] }); } catch { /* 닫음 */ } }) : null)),
  { label: '결과 카드 그림' });
}
