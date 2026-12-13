# 까까바 DB(path2027) 구조 메모

2026-12-10 · 사용자가 올린 phpMyAdmin "구조만" 내보내기 기준 (데이터 없음). 이 파일 자체는 저장소에 넣지 않았습니다.

## 확인한 것
| 테이블 | 쓰임 (추정) | 쇼핑 게임과의 관계 |
|---|---|---|
| `kova_stage_wallet_profiles` | 회원 (`user_id` CHAR(36) UUID, login_id, status, withdrawn_at) | **회원 키.** `kg_*`의 user_id를 같은 형식으로 맞춤 |
| `kova_stage_wallet_ledger` | 지갑 원장. `amount` BIGINT, `entry_type`, `request_id` CHAR(36), 해시 체인(`chain_seq`, `prev_hash`, `entry_hash`) | 할인권이 여기 entry_type인지 확인 필요 |
| `kova_stage_purged_members` | 파기된 회원 | 게임 기록 파기 연동 대상 |
| `kova_stage_member_media_consent` | 영상(미디어) 동의 | 영상 시청 기록 보관 동의와 연결 검토 |
| `kova_stage_login_attempts` | 로그인 시도 제한 | 세션 저장 테이블은 없음 → PHP 세션(파일) 또는 토큰 방식으로 추정 |
| `kova_stage_audit`, `kova_stage_admins` | 감사·관리자 | 관리자 기능은 범위 밖 |

할인권·쿠폰 전용 테이블은 없습니다.

## 반영한 설계
- `kg_*` 테이블의 `user_id`를 `CHAR(36) CHARACTER SET ascii COLLATE ascii_bin`으로 변경 (기존 회원 키와 같음).
- 기존 `kova_*` 테이블은 **수정하지 않고**, FK도 걸지 않습니다.
- 리워드 포인트는 `kg_reward_ledger`(별도 자산)에 둡니다. `kova_stage_wallet_ledger`에는 쓰지 않습니다 (ADR 0005).
- 할인권 사용(hold/settle/release)은 지금 mock. 실제로 연결할 때는 `kova_stage_wallet_ledger`에 직접 INSERT 하지 않고, 해시 체인을 계산하는 **기존 PHP 함수**를 호출하는 어댑터로 만듭니다 (체인 무결성 보호).

## 확인 필요
1. 게임 아이템에 쓰는 "할인권"이 `kova_stage_wallet_ledger`의 어떤 `entry_type`인지, `amount` 단위(원·장·포인트)
2. 원장에 기록하는 기존 PHP 함수 이름과 파일 (해시 계산 방식 포함)
3. `kova_stage_` 접두사가 스테이징 전용인지, 운영 테이블은 따로 있는지
4. 로그인 후 `$_SESSION`에 회원 UUID를 넣는 키 이름 (또는 앱이 쓰는 토큰 방식)

## 참고
- `kova_stage_wallet_ledger.request_id`에 unique 인덱스가 없습니다. 같은 요청이 두 번 기록되는 것을 막으려면 `(user_id, request_id)` unique를 검토해 보세요 (기존 시스템 소유자 판단).
