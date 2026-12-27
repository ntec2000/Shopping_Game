# Codex 인수인계: 까까바톡 통합 (2026-12-16)

> **먼저 읽기:** 지금 맡은 일과 규칙은 [코덱스_클로드_작업분담.md](코덱스_클로드_작업분담.md)에 있습니다.

사용자가 지금까지의 작업을 Codex에 넘기기로 했습니다. 규칙은 `AGENTS.md`, 작업 나누기는 `TASKS.md`를 먼저 봅니다.

## 어디서 이어서 하나
- 작업 폴더: 이 문서가 있는 저장소(`까까바톡 쇼핑게임\Shopping_Game`), 브랜치 `claude/kkakkabatalk-integration`.
- **이 브랜치는 이 PC에만 있습니다.** GitHub에 올리지 않았고 PR도 없습니다. 올리기 전에 사용자 확인을 받습니다.
- Codex 원본 폴더(`Documents\Codex\2026-12-14\new-chat\shopping-game`, `7a65630`)의 커밋 안 된 변경 7개는 건드리지 않았습니다. 같은 내용이 `b412465`에 들어 있으니 원본 폴더에서 따로 이어 가지 않습니다.
- 서버 주소, 점검 기록, 사용자 결정은 저장소 밖 상위 폴더의 `docs\개발기록.md`와 `docs\통합개발문서.md`에 있습니다. 주소와 비밀값은 저장소에 적지 않습니다.

## 지금 상태
| 커밋 | 내용 |
|---|---|
| `b412465` | Codex 미커밋 변경 보존 (쿠폰 QR 스캔, `LiveFeed.php` 등) |
| `25af3c8` | `AGENTS.md`, `TASKS.md` |
| `1a6e592` | 친구·채팅 화면 |
| `7925f05` | 같은 친구와의 방 두 개를 하나로 보이기 |
| `c1148be` | 읽음 수, 단체방, 사진, 나가기 |
| `9c1ab06` | 답장, 삭제, 이전 대화, 프로필, 알림, 파일, 검색 |

`VITE_TALK=1`로 빌드할 때만 친구·채팅 탭이 나옵니다. 끄면 기존 쇼핑게임 메뉴입니다.

| 파일 (`apps/game-web/`) | 역할 |
|---|---|
| `src/talk/matrix.ts` | Matrix 통신과 방 상태. 외부 라이브러리 없음 |
| `src/talk/session.ts` | 로그인, 알림, 공통 화면 부품 |
| `src/pages/talk.ts`, `talk-room.ts` | 채팅 목록·친구, 대화방 |
| `vite.config.ts` | `/_matrix/client`와 사진 올리기만 채팅 서버로 넘김. 관리 주소 `/_synapse`는 넘기지 않음 |
| `test/fake-matrix.ts`, `talk.test.ts` | 모의 채팅 서버(시험 계정 포함), 채팅 테스트 |

## 실행
`apps/game-web`에서 PowerShell 창 두 개로 실행하고 `http://127.0.0.1:5176/#/talk`를 엽니다.
5174는 사용자가 실제 시험 서버를 확인하는 화면이므로 끄지 않습니다.

```powershell
node test/fake-matrix.ts 18009
```
```powershell
$env:VITE_TALK='1'; $env:VITE_API_MODE='mock'; $env:MATRIX_TARGET='http://127.0.0.1:18009'; node node_modules/vite/bin/vite.js build --outDir ../../out/talk-dev --emptyOutDir; node node_modules/vite/bin/vite.js preview --outDir ../../out/talk-dev --host 127.0.0.1 --port 5176 --strictPort --bypass-lock
```

이 PC에서는 `npx tsc`가 안 됩니다. 타입 검사는 `node ../../node_modules/typescript/bin/tsc --noEmit`, pnpm은 `npx --yes pnpm@10`을 씁니다.

## 테스트 결과 (`9c1ab06`)
- 통과: 타입 검사, 화면 테스트 57개, `pnpm test` 전체, 첫 화면 JS 58.7KB(한도 70KB).
- 모의 서버 화면(375×812): 주요 채팅 기능 확인.
- 실제 시험 서버: 사용자가 로그인과 글 송수신만 확인. `c1148be`와 `9c1ab06`의 새 기능은 **미확인**.
- 미실시: 실제 휴대폰, PHP 테스트(이 PC에 PHP 없음), 브라우저 알림 창, 단체방 추가 초대 버튼, 파일 저장 창.

## 남은 일
1. 사용자가 실제 시험 서버에서 답장과 사진 보내기를 해 본 결과를 받아 고치기.
2. `POST /v1/auth/matrix`: 채팅 계정으로 쇼핑 로그인. `docs/openapi.yaml`부터. 설계는 `docs/plan-kkakkaba-talk.md` 3장.
3. 휴대폰 시험. Tailscale에 휴대폰이 아직 없고, 이 PC 방화벽 때문에 여는 방법도 사용자와 정해야 합니다.
4. 이후 후보: 이모티콘(직접 그린 것만), 통화. 카카오톡은 기능만 참고하고 이름·디자인은 쓰지 않습니다.

### 공개 전 필수
- 종단간 암호화. 지금은 없고, 암호화된 방에는 보내지 않습니다.
- 앱을 닫아도 오는 알림(푸시 서버).
- 지운 메시지의 사진·파일 원본이 서버에 남는 문제(보관 기간).
- 차단과 신고.
- 로그인 유지 방식. 지금은 시험용이라 `sessionStorage`에 두고 탭을 닫으면 로그아웃됩니다.

## 서버와 사용자 결정
- 시험 채팅 서버는 기존 Synapse와 따로 만든 컨테이너이고 Tailscale 안에서만 열립니다. 공개 가입은 막혀 있습니다.
- 기존 Synapse, PostgreSQL, Apache는 건드리지 않습니다. Apache는 설정 확인과 되돌리기 준비 없이 재시작하지 않습니다.
- Cafe24 DNS, HTTPS, 포트포워딩은 사용자가 미뤘습니다. 다시 요구하지 않습니다.
- 실제 계정의 비밀번호는 사용자만 입력합니다. 문서·저장소·대화에 적지 않습니다.
- 확인할 것은 사용자에게 하나씩 묻습니다.
- 로그인 정책은 아직 확정 전입니다. 지금은 구경은 로그인 없이, 채팅만 로그인합니다.
