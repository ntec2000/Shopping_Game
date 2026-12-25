# 상담 톡: 서버에서 할 일

화면은 완성돼 있고, 아래 1번이 들어가기 전에는 회원에게 보이지 않습니다(지금처럼 도움 요청만 보임).
상담 글은 톡 서버의 방에만 있습니다. PHP나 MariaDB에 따로 저장하지 않고, **SQL 변경도 없습니다.**

## 1. talk-api (만들어 둠, `tests/DeskTest.php`)
| 파일 | 바꿀 것 |
|---|---|
| `Desk.php` | `EMPTY`에 `'support' => null`. `open()` 결과에 `'support' => $x['support']` (app-info.php로 나감) |
| `Admins.php` 할 일 목록 | 받는 일 목록과 `desk()`로 보내는 목록에 `'support'` 더하기 |
| `Admins.php` `desk()` | 아래 '설정 바꾸기' |
| `Admins.php` `status` | `policy`에 `'support' => $x['support']`. **꺼져 있어도 `null`로 꼭 넣기**(칸이 없으면 화면이 옛 서버로 보고 설정을 숨김) |
| `Admins.php` `remove` | 해제한 관리자가 상담 계정이면 `support`를 `null`로 |

### 설정 바꾸기 `POST my-admin.php`
```json
{"do":"support","user":"@help:kkakkabatalk.com","hours":"평일 10:00~18:00","days":180}
{"do":"support","user":""}
```
- 총관리자만(아니면 403 `OWNER_ONLY`). 2단계 인증은 다른 일과 같이 확인.
- `user`: 관리자 명단에 있는 아이디만(아니면 422). 빈 값이면 끄기(`support = null`).
- `hours`: 0~40자, `LocalHttp::clean`. `days`: 1~365 정수.
- 저장 모양: `{"user":…,"days":…,"hours":…}`. 성공은 200 `{}`. 관리 기록에 `support`로 남김.

## 2. 톡 서버 (Synapse)
- `homeserver.yaml`의 `retention:` 묶음이 켜져 있어야 화면에 적은 날수대로 글이 지워집니다(`deploy/talk/homeserver-public.example.yaml` 72줄, `allowed_lifetime_max: 1y`).
- **상담 톡을 켜기 전에 운영 설정에 이 묶음이 있는지 먼저 확인합니다.** 없으면 "180일 뒤 지워져요"가 사실이 아니게 됩니다.
- `m.room.retention`은 글만 지웁니다. 올린 사진·파일은 따로 남으니 필요하면 첨부 정리 작업에 넣습니다.

## 3. 켜는 순서
1. talk-api 파일 교체, `retention` 확인
2. 상담용 계정 만들기 → 관리자로 지정
3. 앱: 총괄 관리자 → 상담 톡 → 아이디·시간·지우는 때 → 켜기

## 화면이 지키는 것
- 운영자 표시는 `app-info.php`가 준 계정과 회원, 둘만 있는 방에만 나옵니다. 셋째 사람이 들어오거나 남이 만든 방은 '운영자 확인 안 됨'.
- 상담은 늘 회원이 엽니다. 회원에게 온 '상담' 초대에는 수락 단추가 없습니다.
- 이용이 멈춘 사람은 톡을 보낼 수 없어 '이용 정지 이의 신청'은 도움 요청 글로만 받습니다.
- 상담 톡과 매장 톡에는 광고줄을 넣지 않습니다.
