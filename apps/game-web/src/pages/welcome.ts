/** 첫 로그인: 까까바톡 안내와 약관 동의 → 프로필 → 내 정보 → 선호도 조사. 앞 단계를 마쳐야 다음이 열리고, 넷을 마쳐야 앱이 열린다. 나중에는 '개인정보와 약관'에서 고친다 */
import { nameKind } from '../talk/name-kind.ts';
import { datePick } from '../ui/date-pick.ts';
import { findAddress } from '../ui/address.ts';
import '../talk.css';
import '../welcome.css';
import { acts, h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { adCheckDue, agreedTo, CONSENT, markNamed, noName, opted, social, TERMS_V, type OptKey } from '../ui/access-gate.ts';
import { facePicker } from '../talk/face-pick.ts';
import { KitError } from '../talk/kit/errors.ts';
import { emptyProfile, PROFILE2, setBirthday } from '../talk/kit/profile2.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { PUBLIC_PROFILE, readProfileExtra, savePublicProfile } from '../talk/profile-extra-data.ts';
import { claimPerson, idField } from '../talk/nick.ts';
import { openModal } from '../ui/modal.ts';
import { push } from '../ui/turn.ts';
import { actBtn, client, end, message, talkPage } from '../talk/session.ts';
import { likePicker } from '../talk/likes-ui.ts';
import { agreeCtx, ctxPrefs, likes, saveLikes } from '../talk/room-tools.ts';
import { CTX_CONSENT_TEXT, ctxActive } from '../talk/app/context-ads.ts';
import '../talk/pick-ad.css';
import { CO, TITLES, type DocKind } from '../talk/legal.ts';
import { SIGN, type SignKey } from '../company.ts';
import { openDoc } from '../talk/legal-view.ts';
import { checkInfo, INFO, readInfo, under14 } from '../talk/terms.ts';
import { celebrate } from '../ui/alive.ts';

const check = (label: string, kind?: DocKind) => {
  const box = h('input', { type: 'checkbox' });
  return { box, row: h('div', { class: 'wel-check' }, h('label', {}, box, h('span', {}, label)), kind ? h('button', { class: 'btn btn--ghost btn--sm', type: 'button', 'aria-label': `${tr(TITLES[kind])} ${tr('내용 보기')}`, onclick: () => openDoc(kind) }, '내용 보기') : null) };
};
/** 선택 동의 네 칸. 밤 광고를 켜면 광고도, 광고를 켜면 마케팅 이용도 켜지고, 끌 때는 거꾸로 함께 꺼진다 */
function optChecks(c: MatrixClient, changed: () => void) {
  const was = c.account.get(CONSENT), rows: [OptKey, ReturnType<typeof check>][] = [['loc', check('위치기반서비스 이용약관에 동의해요 (선택)', 'location')], ['mkt', check('마케팅에 개인정보를 쓰는 데 동의해요 (선택)', 'marketing')], ['ads', check('광고성 정보를 받는 데 동의해요 (선택)')], ['night', check('밤 9시부터 아침 8시에도 광고를 받아요 (선택)')]];
  const chain = rows.slice(1).map(([, x]) => x.box);
  rows.forEach(([k, x]) => { x.box.checked = opted(was, k); });
  chain.forEach((b, i) => { b.onchange = () => { (b.checked ? chain.slice(0, i) : chain.slice(i)).forEach((y) => { y.checked = b.checked; }); changed(); }; }); rows[0]![1].box.onchange = changed;
  /** 저장할 값: 그대로인 동의는 처음 동의한 시각을 지킨다 */
  const value = () => Object.fromEntries(rows.map(([k, x]) => [k, x.box.checked ? opted(was, k) ? Number(was![k]) : Date.now() : 0]));
  return { boxes: rows.map(([, x]) => x.box), rows: rows.map(([, x]) => x.row), value };
}
/** 정보통신망법 제50조제7항: 광고 받기를 켜거나 끈 결과를 보낸 회사, 날짜와 함께 알린다 */
const adResult = (on: boolean) => toast(tr(on ? '{0}: {1}에 광고 받기를 켰어요.' : '{0}: {1}에 광고 받기를 껐어요.').replace('{0}', CO.name).replace('{1}', day(Date.now())));
const day = (at: number) => new Date(at).toLocaleDateString(locale(), { dateStyle: 'long' });

/** 2년마다: 동의한 날과 그만 받는 방법을 알린다. 답하지 않으면 동의가 이어진다. 확인한 날은 창을 닫을 때 적어, 못 보고 꺼진 창은 다음에 다시 뜬다 */
export async function confirmAds(c: MatrixClient) {
  const was = await c.call<Record<string, unknown>>('GET', `/user/${encodeURIComponent(c.session.userId)}/account_data/${CONSENT}`); if (!adCheckDue(was, Date.now())) return; // 막 열었을 때는 예전 기록이 먼저 올 수 있어 서버에 묻는다
  let stopped = false;
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '광고를 계속 받을까요?'), h('p', {}, tr('{0}: {1}에 광고 받기에 동의하셨어요.').replace('{0}', CO.name).replace('{1}', day(Number(was.ads)))),
    h('p', { class: 'muted' }, '답하지 않으면 지금처럼 이어져요. [마이]의 [개인정보와 약관]에서 언제든 끌 수 있어요.'), acts(actBtn('계속 받기', 'btn--block', async () => { m.close(); }),
    actBtn('그만 받기', 'btn--ghost btn--block', async () => { await c.setAccount(CONSENT, { ...was, ads: 0, night: 0 }); stopped = true; m.close(); adResult(false); }))),
  { label: '광고를 계속 받을까요?', onClose: () => { if (!stopped) void c.setAccount(CONSENT, { ...was, adsAsked: Date.now() }).catch(() => {}); } });
}

/** 이름과 사진 */
function profileForm(c: MatrixClient, label: string, done: () => void) {
  const name = h('input', { class: 'inp', maxlength: 30, autocomplete: 'nickname', value: noName(c.session.userId, c.me.name) ? '' : c.me.name }), id = idField(c);
  return [...facePicker(c), nameKind(c, name), h('label', { class: 'field' }, '톡에서 쓸 이름', name), id.el, actBtn(label, 'btn--block', async () => {
    const v = name.value.trim(); if (!v) throw new KitError('invalid', '이름을 적어 주세요.');
    if (v !== c.me.name || noName(c.session.userId, v)) await c.setName(v);
    await id.save(); markNamed(c.session.userId); done();
  })];
}
const infoDone = (c: MatrixClient) => { const v = readInfo(c.account.get(INFO)); return !!c.account.get(INFO)?.agreed && (SIGN.name !== 'need' || !!v.name) && (SIGN.phone !== 'need' || !!v.phone); }; // 약관 판이 바뀌어도 넣은 정보는 그대로 둔다
/** 같은 이름과 전화번호로 만든 계정이 있을 때. 처음 가입하는 중이면 전에 만든 계정으로 돌아가게 한다 */
function twice(c: MatrixClient) {
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '이미 가입했어요'), h('p', {}, '같은 이름과 전화번호로 가입한 계정이 이미 있어요.'),
    h('p', {}, '한 사람은 계정을 하나만 쓸 수 있어요. 전에 만든 계정으로 로그인해 주세요. 카카오, 네이버, 구글로 가입했다면 그때 쓴 단추를 눌러 주세요.'),
    h('p', { class: 'muted' }, tr('가입한 적이 없다면 다른 사람이 내 번호를 적은 것일 수 있어요. {0}로 알려 주세요.').replace('{0}', CO.email)),
    acts(infoDone(c) ? null : actBtn('로그아웃하고 전에 만든 계정으로 로그인', 'btn--block', async () => { await c.logout().catch(() => {}); m.close(); end(); }),
    actBtn('다시 적기', 'btn--ghost btn--block', async () => m.close()))), { label: '이미 가입했어요' });
}
/** 프로필에 생일의 월과 일만 올리거나(빈 값이면) 내린다. 상태, 링크, 배지는 그대로 둔다 */
async function shareBirthday(c: MatrixClient, date: string) {
  const now = await c.profile(c.session.userId), p = readProfileExtra(now.extra), [, m, d] = date.split('-').map(Number);
  await savePublicProfile(c, { links: p.links, status: p.status ?? (now.status ? { text: now.status } : undefined), showcase: p.showcase.map((x) => ({ id: x.id, lv: Number(x.value) })), birthday: date ? { m, d } : undefined });
}
/** 이름, 전화번호, 생년월일, 주소. 무엇을 꼭 받을지는 총괄 관리자가 정한다(company.ts의 SIGN). 받지 않기로 한 칸은 묻지 않고, 전에 적은 것은 그대로 둔다 */
function infoForm(c: MatrixClient, label: string, done: () => void) {
  const old = readInfo(c.account.get(INFO)), prof = (c.account.get(PROFILE2) ?? {}) as { birthday?: { y?: number; m: number; d: number } }, b = prof.birthday;
  const was = b?.y ? `${b.y}-${String(b.m).padStart(2, '0')}-${String(b.d).padStart(2, '0')}` : '';
  const inp = (value: string, maxlength: number, autocomplete: string, more = {}) => h('input', { class: 'inp', value, maxlength, autocomplete, ...more });
  const name = inp(old.name, 40, 'name'), phone = inp(old.phone, 20, 'tel', { type: 'tel' }), zip = inp(old.zip, 10, 'postal-code'), addr = inp(old.addr, 120, 'street-address'), addr2 = inp(old.addr2, 80, 'off');
  const birth = datePick('생년월일', was), bday = () => birth.value();
  const shown = !!readProfileExtra(c.account.get(PUBLIC_PROFILE)).birthday, show = check('친구에게 내 생일을 알릴게요 (선택). 나와 같은 대화방에 있는 사람만 월과 일을 볼 수 있고, 태어난 해는 보이지 않아요.'); show.box.checked = shown;
  const all = label === '저장' ? null : check('가입한 회원의 추천 친구에 나를 보이기 (선택). 사진과 이름만 보이고 전화번호는 보이지 않아요. 언제든 끌 수 있어요.');
  const find = label === '저장' ? null : check('내 번호로 친구가 나를 찾게 하기 (선택). 내 번호를 저장한 사람의 추천 친구에 내가 나와요. 언제든 끌 수 있어요.'); // 가입할 때만 묻는다. 고치는 곳은 연락처로 친구 찾기
  const ok = check('위 정보를 모으고 쓰는 데 동의해요 (필수)', 'privacy'); ok.box.checked = infoDone(c);
  const row = (label2: string, el: HTMLElement) => h('label', { class: 'field' }, label2, el), on = (k: SignKey) => SIGN[k] !== 'off', mark = (k: SignKey, need: string, ask: string) => SIGN[k] === 'need' ? need : ask;
  return [on('name') ? row(mark('name', '이름 (실명, 필수)', '이름 (실명, 선택)'), name) : null, on('phone') ? row(mark('phone', '전화번호 (필수)', '전화번호 (선택)'), phone) : null, on('phone') ? find?.row ?? null : null, all?.row ?? null,
    ...(on('birth') ? [h('div', { class: 'field' }, mark('birth', '생년월일 (필수)', '생년월일 (선택)'), birth.el), show.row] : []), ...(on('addr') ? [row('우편번호 (선택)', zip), findAddress((a) => { zip.value = a.zip; addr.value = `${a.road}${a.extra}`; addr2.focus(); }), row('주소 (선택)', addr), row('상세 주소 (선택)', addr2)] : []),
    h('p', { class: 'wel-why' }, '쓰는 곳: 회원과 만 14세 이상 확인, 중복 가입 확인, 고객 문의 때 본인 확인, 내 명함 미리 채우기. 보관: 탈퇴할 때까지. 연락처와 주소는 다른 이용자에게 보이지 않아요. 동의하지 않을 수 있지만 그러면 까까바톡을 쓸 수 없어요. (선택)이라고 적힌 칸은 비워 두어도 돼요.'), ok.row,
    actBtn(label, 'btn--block', async () => {
      const v = checkInfo({ name: name.value, phone: phone.value, zip: zip.value, addr: addr.value, addr2: addr2.value });
      if (SIGN.name === 'need' && !v.name || SIGN.phone === 'need' && !v.phone || SIGN.birth === 'need' && !bday()) throw new KitError('invalid', '(필수)라고 적힌 칸을 모두 적어 주세요.');
      if (bday() && under14(bday())) throw new KitError('invalid', '만 14세 이상만 쓸 수 있어요. 생년월일을 확인해 주세요.');
      if (!ok.box.checked) throw new KitError('invalid', '저장하려면 동의해 주세요.');
      try { await claimPerson(c, v.name, v.phone, false, bday()); } catch (e) { if ((e as { code?: unknown }).code === 'DUPLICATE') { twice(c); return; } throw e; }
      if (bday() !== was) { const [y, m, d] = bday().split('-').map(Number); await c.setAccount(PROFILE2, { ...prof, birthday: bday() ? setBirthday(emptyProfile(), m!, d!, y).birthday : undefined }); }
      const open = show.box.checked && !!bday(); if (open !== shown || shown && bday() !== was) try { await shareBirthday(c, open ? bday() : ''); } catch { toast('생일 공개는 저장하지 못했어요. 나중에 개인정보와 약관에서 다시 해 주세요.', 'err'); } // 선택 항목이라 가입을 막지 않는다
      await c.setAccount(INFO, { ...v, agreed: TERMS_V, at: Date.now() }); // 마지막에 저장한다: 이 기록이 있으면 다 넣은 것으로 본다
      if (all) await (await import('../talk/suggest.ts')).setShowAll(c, all.box.checked).catch(() => toast('추천 친구에 보이기는 저장하지 못했어요. 친구 탭 > 추천 친구에서 다시 골라 주세요.', 'err')); // 고른 대로 저장해 두면 친구 탭에서 다시 묻지 않는다
      if (find?.box.checked && v.phone) await (await import('../talk/phonebook.ts')).setFindable(c, true).catch(() => toast('번호로 찾기는 켜지 못했어요. 나중에 연락처로 친구 찾기에서 켜 주세요.', 'err')); // 선택 항목이라 가입을 막지 않는다. 저장한 이름·번호를 쓰므로 뒤에 한다
      done();
    })];
}

export function welcomePage(): Page {
  const c = client!, el = h('div', { class: 'talk wel' }); let at = 0;
  const show = (n: number, title: string, ...body: (HTMLElement | null)[]) => {
    const by = at && n - at; at = n; const head = h('h1', { tabindex: -1 }, title);
    push(el, () => { set(el, h('section', { class: 'sheet wel-step' }, h('p', { class: 'wel-at num', 'aria-label': tr('{0}단계, 모두 4단계').replace('{0}', String(n)) }, raw(`${n} / 4`)), head, ...body.filter((x) => x !== null)));
    scrollTo(0, 0); head.focus(); }, by);
  };
  const survey = () => {
    const fit = ctxActive(ctxPrefs()) ? null : check('고른 관심사에 맞는 광고와 소식을 볼게요 (선택)'); // 관심사를 고른 것과 광고에 쓰는 동의는 따로 받는다. 미리 켜 두지 않는다
    const go = actBtn('까까바톡 시작하기', 'btn--block', async () => { if (fit?.box.checked) agreeCtx(); saveLikes({ ...likes(), asked: true }); celebrate(go); await c.setAccount(CONSENT, { ...c.account.get(CONSENT), done: true }); }); // main.ts가 이 소식을 받아 원래 가려던 화면을 연다
    const sync = () => { go.disabled = !likes().picked.length; };
    sync(); show(4, '무엇을 좋아하세요?', h('p', { class: 'muted' }, '하나 이상 골라 주세요. 고른 것은 이 기기에만 저장하고 언제든 바꿀 수 있어요.'), likePicker(sync), fit && h('div', { class: 'wel-fit' }, fit.row, h('small', { class: 'muted' }, CTX_CONSENT_TEXT)), acts(go, actBtn('내 연락처에서 친구 찾기 (선택)', 'btn--ghost btn--block', async () => (await import('../talk/phonebook.ts')).openPhonebook(c, true))));
  };
  const info = () => show(3, '내 정보 입력', h('p', { class: 'muted' }, '여기까지 마치면 선호도 조사로 넘어가요. [마이]의 [개인정보와 약관]에서 언제든 고칠 수 있어요.'), ...infoForm(c, '다음', () => { if (at < 4) survey(); }));
  const profile = () => show(2, '내 프로필', h('p', { class: 'muted' }, '친구에게 보이는 사진과 이름이에요.'), social(c.session.userId) ? h('p', {}, '간편 로그인이 자동으로 붙인 아이디와 이름은 쓸 수 없어요. 친구가 알아볼 수 있게 직접 정해 주세요.') : null, ...profileForm(c, '다음', info));
  const terms = () => {
    const all = check('전체 동의해요 (선택 항목 포함)'), need = [check('만 14세 이상이에요 (필수)'), check('이용약관에 동의해요 (필수)', 'terms'), check('개인정보 수집과 이용에 동의해요 (필수)', 'privacy')];
    const opt = optChecks(c, () => sync()), boxes = [...need.map((x) => x.box), ...opt.boxes];
    const go = actBtn('동의하고 시작하기', 'btn--block', async () => { const back = c.account.get(CONSENT)?.done === true; // 약관 판만 바뀐 회원은 다시 동의만 하고 바로 돌아간다
      await c.setAccount(CONSENT, { v: TERMS_V, age14: true, at: Date.now(), ...opt.value(), ...(back ? { done: true } : {}) }); if (opt.boxes[2]!.checked) adResult(true); if (!back && at < 2) profile(); }); // done이 있으면 문지기가 바로 앱으로 보낸다
    const sync = () => { all.box.checked = boxes.every((x) => x.checked); go.disabled = !need.every((x) => x.box.checked); };
    all.box.onchange = () => { boxes.forEach((x) => { x.checked = all.box.checked; }); sync(); }; need.forEach((x) => { x.box.onchange = sync; });
    all.row.classList.add('is-all'); sync();
    const fact = (k: string, v: string | Node) => h('div', {}, h('dt', {}, k), h('dd', {}, v));
    show(1, '까까바톡에 오신 것을 환영해요', h('img', { class: 'wel-logo', src: './kkakkaba-login-v2.svg', alt: '까까바톡' }), h('p', {}, '톡, 쇼핑, 게임을 한 계정으로 쓰는 까까바의 메신저예요.'),
      h('dl', { class: 'wel-facts' }, fact('운영하는 곳', raw(CO.name)), fact('대화 보관', '까까바톡이 직접 운영하는 서버에 보관해요. 비밀 대화는 참여한 사람의 기기에서만 열려요.'),
        fact('로그인', '한 계정은 한 기기에서만 써요. 새 기기에서 로그인하면 전에 쓰던 기기는 로그아웃돼요.'), fact('포인트', '활동하면 무료로 쌓여요. 현금으로는 바꿀 수 없어요.')),
      h('h2', {}, '약관 동의'), all.row, ...need.map((x) => x.row), ...opt.rows,
        h('p', { class: 'wel-why' }, '선택 항목은 동의하지 않아도 까까바톡을 그대로 쓸 수 있고, 나중에 [개인정보와 약관]에서 바꿀 수 있어요.'),
      h('p', { class: 'wel-why' }, '모으는 것: 아이디, 이름, 프로필 사진, 로그인 기록, 대화와 파일. 쓰는 곳: 로그인과 대화 전달. 보관: 탈퇴할 때까지, 접속 기록은 3개월 이상. 동의하지 않을 수 있지만 그러면 까까바톡을 쓸 수 없어요.'),
      acts(go, actBtn('동의하지 않고 로그아웃', 'btn--ghost btn--block', async () => { await c.logout().catch(() => {}); end(); })));
  };
  // 새로고침 직후에는 톡 서버가 조금 전 기록을 먼저 줄 수 있다. 최신 기록이 오면 마친 단계를 건너뛴다
  let ok = agreedTo(c.account.get(CONSENT)), busy = false; // 초대 확인이 약관보다 먼저다. 확인하기 전에는 아무 정보도 받지 않는다
  const gateFirst = async () => {
    if (busy || at) return; busy = true;
    set(el, h('section', { class: 'sheet wel-step' }, h('p', { role: 'status' }, '가입할 수 있는지 확인하고 있어요')));
    try {
      const x = await import('../talk/invite.ts'); ok = await x.entered(c);
      if (ok) { resume(); return; }
      set(el, h('section', { class: 'sheet wel-step' }, h('img', { class: 'wel-logo', src: './kkakkaba-symbol.svg', alt: '' }), h('h1', {}, '초대 코드 확인'), ...x.codeStep(c, () => { ok = true; resume(); }, async () => { await c.logout().catch(() => {}); end(); })));
    } catch (e) { busy = false; set(el, h('section', { class: 'sheet wel-step' }, h('p', { role: 'alert' }, message(e)), actBtn('다시 하기', 'btn--block', gateFirst))); }
  };
  const resume = () => { if (!ok) { ok = agreedTo(c.account.get(CONSENT)); if (!ok) { void gateFirst(); return; } } const n = !agreedTo(c.account.get(CONSENT)) ? 1 : infoDone(c) ? 4 : 2; if (n > at) [terms, profile, info, survey][n - 1]!(); };
  resume(); window.addEventListener('kkb-talk', resume);
  return { el, title: '환영해요', dispose: () => window.removeEventListener('kkb-talk', resume) };
}

export function myInfoPage(): Page {
  let box: HTMLElement | null = null;
  const build = (c: MatrixClient) => {
    const form = h('section', { class: 'sheet talk-ask' }), at = Number(c.account.get(CONSENT)?.at);
    const draw = () => set(form, h('h2', {}, '연락처와 주소'), ...infoForm(c, '저장', () => { toast('저장했어요.'); draw(); }));
    draw();
    const choice = h('section', { class: 'sheet talk-ask' });
    const drawChoice = () => {
      const opt = optChecks(c, () => { save.disabled = false; });
      const save = actBtn('선택 동의 저장', 'btn--block', async () => {
        const was = opted(c.account.get(CONSENT), 'ads'), next = opt.value(); await c.setAccount(CONSENT, { ...c.account.get(CONSENT), ...next });
        if (was !== next.ads! > 0) adResult(next.ads! > 0); else toast('저장했어요.');
        drawChoice();
      });
      save.disabled = true; set(choice, h('h2', {}, '선택 동의'), h('p', { class: 'muted' }, '동의하지 않아도 까까바톡을 그대로 쓸 수 있어요.'), ...opt.rows, save);
    };
    drawChoice();
    const about = h('div', { hidden: true }); void import('../stats/about.ts').then((x) => x.aboutSheet()).then((el) => { if (el) about.replaceWith(el); }).catch(() => {});
    return h('div', { class: 'wel-page' }, h('section', { class: 'sheet talk-ask' }, h('h2', {}, '내 프로필'), ...profileForm(c, '저장', () => toast('프로필을 저장했어요'))), form, choice, about,
      h('section', { class: 'sheet talk-ask' }, h('h2', {}, '약관과 개인정보처리방침'), at ? h('p', { class: 'muted' }, tr('{0}에 동의했어요.').replace('{0}', day(at))) : h('span', { hidden: true }),
        h('div', { class: 'wel-docs' }, ...(Object.keys(TITLES) as DocKind[]).map((k) => h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => openDoc(k) }, TITLES[k]))),
        actBtn('개인정보 요청', 'btn--ghost btn--block', async () => (await import('../talk/data-ask.ts')).openDataAsk()),
        h('p', { class: 'muted' }, '필수 동의를 거두려면 탈퇴해 주세요. 탈퇴하면 계정과 정보가 지워지고 되돌릴 수 없어요.'), actBtn('탈퇴하기', 'btn--ghost btn--block', async () => (await import('../ui/withdraw.ts')).openWithdraw())));
  };
  return talkPage('개인정보와 약관', (c) => [box ??= build(c)]);
}
