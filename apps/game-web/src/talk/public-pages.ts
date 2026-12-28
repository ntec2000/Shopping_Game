/**
 * 로그인하지 않아도 열리는 글: /privacy.html(개인정보처리방침), /delete-account.html(계정 지우는 법).
 * 앱 스토어가 두 주소를 꼭 요구한다. 앱 묶음을 만들 때 legal.ts의 글로 만든다(vite.config.ts). 방침 글을 고치면 다음 묶음에서 함께 바뀐다.
 * 총괄 관리자가 화면에서 바꾼 회사 정보와 가입 항목은 들어가지 않는다: 그럴 때는 company.ts의 처음 값도 고친다.
 */
import { CO, DOCS, TITLES } from './legal.ts';

const safe = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** '# '는 제목, '- '는 목록 (legal.ts와 같은 약속). 스위치가 꺼진 기능의 줄([f:…])은 뺀다 */
function body(text: string): string {
  const out: string[] = []; let list = false;
  for (const s of text.split('\n')) {
    if (s.startsWith('- [f:')) continue;
    const li = s.startsWith('- ');
    if (li !== list) { out.push(li ? '<ul>' : '</ul>'); list = li; }
    out.push(li ? `<li>${safe(s.slice(2))}</li>` : s.startsWith('# ') ? `<h2>${safe(s.slice(2))}</h2>` : `<p>${safe(s)}</p>`);
  }
  return out.join('\n') + (list ? '\n</ul>' : '');
}
const LOOK = 'body{margin:0;background:#fff;color:#111;font:16px/1.7 Pretendard,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;word-break:keep-all;overflow-wrap:anywhere}main{max-width:680px;margin:0 auto;padding:32px 20px 64px}h1{font-size:28px;line-height:1.3;margin:0 0 24px}h2{font-size:20px;line-height:1.4;margin:32px 0 8px;padding-top:24px;border-top:1px solid #e4e4e0}p{margin:0 0 12px}ul{margin:0 0 12px;padding-left:20px}li{margin:0 0 6px}a{color:#111;text-underline-offset:3px}nav{display:flex;flex-wrap:wrap;gap:8px 20px;margin:40px 0 0}nav a{padding:10px 0}';
const page = (title: string, text: string) => `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | 까까바톡</title><link rel="icon" href="./favicon-32.png"><style>${LOOK}</style></head>
<body><main><h1>${title}</h1>
${body(text)}
<nav aria-label="다른 글"><a href="./">까까바톡 열기</a><a href="./privacy.html">개인정보처리방침</a><a href="./delete-account.html">계정 지우기</a></nav></main></body></html>
`;

const leave = () => `까까바톡(운영: ${CO.name}) 계정과 그 안의 정보를 지우는 방법입니다.
# 앱이나 웹에서 바로 지우기
- 까까바톡에 로그인하고 오른쪽 위의 메뉴(≡)에서 [앱 설정]을 엽니다.
- 내 이름 옆의 [관리]를 누르고 [탈퇴하기]를 고릅니다.
- 안내를 읽고, 비밀번호나 가입할 때 쓴 간편 로그인으로 본인인지 확인하면 바로 지워집니다.
- 앱을 지웠어도 휴대폰이나 PC의 브라우저로 https://kkakkabatalk.com 에 들어가서 똑같이 할 수 있습니다.
# 로그인할 수 없을 때
- ${CO.email}로 톡 아이디와 함께 "계정 삭제"라고 보내 주세요. 본인인지 확인한 뒤 10일 안에 처리하고 답합니다. 비밀번호와 주민등록번호는 적지 마세요.
# 일부 정보만 지우기
- 계정을 두고 이름, 전화번호, 주소, 생일, 선택 동의만 지우거나 고치려면 앱의 "개인정보와 약관"에서 합니다. 메시지, 사진, 스토리는 하나씩 지울 수 있습니다.
# 지워지는 것
- 톡 계정, 이름과 전화번호, 프로필, 포인트, 할인권, 게임 기록, 후기. 되돌릴 수 없고 같은 아이디는 다시 쓸 수 없습니다.
# 남는 것과 기간
- 이미 보낸 메시지는 상대방의 대화방에 남을 수 있습니다. 지우고 싶은 메시지는 탈퇴하기 전에 먼저 지워 주세요.
- 거래 기록: 계약, 결제, 공급 기록은 5년, 소비자 불만과 분쟁 기록은 3년(전자상거래법)
- 접속 기록: 3개월 이상(통신비밀보호법, 부정 이용 방지)
- 신고와 이용 제한 기록: 처리한 날부터 1년. 도움 요청: 보낸 날부터 180일
- 톡 아이디를 알아볼 수 없게 바꾼 값: 1년(혜택을 거듭 받는 것을 막기 위함)
- 백업에 남은 정보: 30일 안에 지움`;

export const publicPages = (): Record<string, string> => ({ 'privacy.html': page(TITLES.privacy, DOCS.privacy), 'delete-account.html': page('계정 지우기', leave()) });
