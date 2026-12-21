/** QR 그림 (qrcode-generator, MIT). 까까바 앱에는 QR 읽기가 없어서, PC 화면을 휴대폰 카메라로 찍어 열거나 코드를 복사하는 용도로만 쓴다. */
import { h } from './dom.ts';

export function qrImg(text: string, label: string, size = 160) {
  const img = h('img', { class: 'qr', width: size, height: size, alt: label });
  void import('qrcode-generator').then(({ default: qrcode }) => {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    img.src = q.createDataURL(Math.max(2, Math.floor(size / (q.getModuleCount() + 8))), 4 * 1);
  }).catch(() => img.remove());
  return img;
}

/** 사진 속 QR의 글. 읽지 못하는 기기나 사진이면 빈 글 */
export async function readQr(f: Blob): Promise<string> {
  const K = (window as unknown as { BarcodeDetector?: new (o: object) => { detect(x: ImageBitmap): Promise<{ rawValue: string }[]> } }).BarcodeDetector, pic = K && await createImageBitmap(f).catch(() => null);
  const got = pic ? await new K!({ formats: ['qr_code'] }).detect(pic).catch(() => []) : []; pic?.close(); return got[0]?.rawValue ?? '';
}

/** 넓은 화면(PC)에서만 보이는 "휴대폰으로 열기" */
export function openOnPhone() {
  const url = `${location.origin}${location.pathname}`;
  return h('section', { class: 'sheet qr-phone', 'aria-labelledby': 'qrp' },
    qrImg(url, '휴대폰으로 열기 QR 코드'),
    h('div', {}, h('h2', { id: 'qrp' }, '휴대폰으로 열기'), h('p', { class: 'muted' }, '휴대폰 카메라로 찍으면 이 화면이 휴대폰에서 열려요.'), h('code', {}, url)));
}
