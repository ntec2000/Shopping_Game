/** 배경 효과(bg.css)를 켤 기기인지. 켤 수 없으면 아무것도 붙이지 않아 지금처럼 흰 바탕만 남는다. 고르는 법은 docs/배경_효과.md */
type Nav = { deviceMemory?: number; hardwareConcurrency?: number; connection?: { saveData?: boolean } };
/** 메모리 2GB 이하, 코어 3개 이하, 데이터 절약을 켠 기기에서는 끈다. 값을 알려 주지 않는 기기(아이폰의 메모리)는 켠다 */
export const bgOk = (n: Nav) => (n.deviceMemory ?? 8) > 2 && (n.hardwareConcurrency ?? 8) > 3 && !n.connection?.saveData;
export const startBg = () => { document.documentElement.classList.toggle('bgfx', bgOk(navigator as Nav)); };
