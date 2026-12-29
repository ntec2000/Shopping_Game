/** 가게 QR 홍보물: 계산대나 전단에 붙이는 그림. 손님이 찍으면 가게 화면이 열린다 */
import { APP_FONT } from '../ui/font.ts';
import { h, raw, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';

const W = 1080, H = 1440;
/** 정해진 너비에 맞게 글자를 줄인다 */
const line = (g: CanvasRenderingContext2D, text: string, y: number, size: number, weight = 700) => { let s = size; do { g.font = `${weight} ${s}px ${APP_FONT}`; s -= 4; } while (g.measureText(text).width > W - 160 && s > 28); g.fillText(text, W / 2, y); };

export async function shopQr(name: string, url: string) {
  const { default: qrcode } = await import('qrcode-generator'), q = qrcode(0, 'M'); q.addData(url); q.make();
  const el = h('canvas', { width: W, height: H, class: 'sh-poster', role: 'img', 'aria-label': tr('가게 QR 홍보물') }), g = el.getContext('2d')!, n = q.getModuleCount(), cell = Math.floor(720 / (n + 8)), at = (W - cell * n) / 2, top = 440;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); g.fillStyle = '#c6f135'; g.fillRect(0, 0, W, 28); g.fillRect(0, H - 28, W, 28);
  g.fillStyle = '#111111'; g.textAlign = 'center'; line(g, name, 220, 96); line(g, tr('휴대폰 카메라로 찍으면 가게가 열려요'), 330, 44, 500);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect(at + x * cell, top + y * cell, cell, cell);
  line(g, tr('단골이 되면 특가를 먼저 알려 드려요'), 1290, 44, 500); line(g, '까까바톡', 1370, 40);
  const save = h('button', { type: 'button', class: 'btn btn--block', onclick: () => el.toBlob((b) => { if (b) void import('../ui/app-shell.ts').then((x) => x.saveFile('shop-qr.png', b)).catch(() => toast('저장하지 못했어요. 다시 눌러 주세요.', 'err')); }) }, '그림으로 저장');
  const share = h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => void import('./open-poll.ts').then((x) => x.shareLink(name, url)) }, '가게 주소 보내기');
  openModal(h('section', { class: 'sheet sh' }, h('h2', {}, '가게 QR 홍보물'), h('p', { class: 'muted' }, '계산대, 테이블, 전단에 붙여 두세요. 손님은 까까바톡에 로그인하면 가게를 볼 수 있어요.'), el, h('code', { class: 'sh-link' }, raw(url)), save, share), { label: '가게 QR 홍보물' });
}
