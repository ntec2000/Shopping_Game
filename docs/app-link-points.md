# 앱 로그인 연동 → 포인트 → 할인권 교환 구조

> 서명 방식과 톡 계정 연결은 `docs/까까바_포인트_연동.md`(서명 v1)가 맞습니다. 아래의 "시각.본문" 서명은 더 이상 받지 않습니다.


현재 상태(v4): **게임 쪽 API는 구현됨** (`/v1/link/code`, `/v1/link/claim`). 까까바 앱 쪽 화면·서버 호출만 남았습니다. 지금은 게스트 계정(서명 쿠키)으로 포인트가 쌓이고, 코바지갑(`kova_*`)은 건드리지 않습니다 (D-2, D-9).

## 1. 흐름

```
까까바 앱 (로그인한 회원)
   │ WebView로 https://kkakkaba.com/reward/ 열기
   │ 같은 도메인 PHP 세션 쿠키가 함께 감 (또는 앱 브리지 토큰)
   ▼
/www/api  ──  KakkabaSessionAuth: 세션의 회원 UUID 확인
   │           kg_accounts(kind=KAKKABA, linked_member_id=회원 UUID) 찾기/만들기
   ▼
kg_reward_wallets / kg_reward_ledger   ← 게임·영상·출석 포인트가 쌓이는 곳 (해시 없이 source_key로 중복 방지)
   │ 회원이 "할인권 교환" 누름
   ▼
kg_coupon_exchanges (PENDING → SETTLED)  → 까까바 할인권 발급 (앱의 쿠폰함에 표시)
```

## 2. 계정 연결 규칙

| 상황 | 처리 |
|---|---|
| 앱에서 처음 열림 | 회원 UUID로 `kg_accounts`(KAKKABA) 생성, 지갑 0P |
| 게스트로 먼저 놀다가 앱 로그인 | 게스트 지갑을 회원 지갑으로 **한 번만** 합침 (원장에 `merge:<guestId>` 기록, 게스트 `token_version` 올려 쿠키 무효) |
| 다른 기기에서 같은 회원 | 같은 `linked_member_id` → 같은 지갑 |
| 회원 탈퇴 | 포인트 소멸 기록 후 계정 잠금 (정책 확정 필요) |

## 3. 서버에서 필요한 것 (까까바 개발 쪽에서 받아야 함)

1. 로그인 세션에서 회원 UUID를 읽는 방법: `$_SESSION`의 키 이름, 또는 앱 토큰 검증 방법. `kova_stage_wallet_profiles.user_id`(CHAR(36))와 같은 값인지 확인.
2. 할인권 발급 방법: 기존 쿠폰 테이블/API. 지금은 `KgCouponClient`가 자체 표에 기록하는 자리 표시입니다.
3. 교환 비율·하루 교환 한도: 현재 설정 1,000P → 1,000원 할인권 (`config.ts` exchange).

## 4. 코드에서 바꿀 곳

- `apps/api-php/src/Auth/KakkabaSessionAuth.php`: 지금은 401만 돌려줌. 1번 정보를 받으면 세션 → 회원 UUID → `kg_accounts` 연결을 구현.
- `/kg-api/config.php`: `KG_AUTH=kakkaba`로 바꾸면 게스트 로그인 대신 회원 로그인 사용.
- `apps/api-php/src/Coupons/KgCouponClient.php`: 2번 정보를 받으면 실제 할인권 발급으로 교체.
- 화면(`apps/game-web`)은 바꿀 것이 없습니다. API가 401을 주면 지금처럼 게스트로 다시 시도하는데, 회원 모드에서는 앱 로그인 화면으로 보내도록 `bridge.ts`의 `closeOrBack` 옆에 로그인 요청을 추가합니다.

## 5. 지키는 것

- 포인트는 서버 원장에만 있고, 화면은 표시만 합니다. 모든 적립은 `source_key` 유일 키로 두 번 들어가지 않습니다.
- 비밀값(세션 키·DB 비밀번호)은 저장소에 넣지 않고 `/kg-api/config.php`에만 둡니다.

## 6. 연결 API (v4 구현)

**게임앱 → 코드 받기** `POST /v1/link/code` (게임 계정 쿠키) → `{ linked, code: "WVKZ-5XD6", expiresAt }` (10분, 1회용, 새로 받으면 이전 코드 무효)

**까까바 서버 → 연결** `POST https://kkakkaba.com/api/v1/link/claim`
```
X-KG-Timestamp: 1765420000            (유닉스 초, ±5분)
X-KG-Signature: hex(HMAC-SHA256(KG_LINK_SECRET, timestamp + "." + 본문))
{ "code": "WVKZ-5XD6", "memberId": "<회원 UUID>" }
```
응답 `{ ok, memberId, points, mergedPoints, newlyIssued, coupons: [{code, faceValueWon}] }`
- 이 회원에 이미 연결된 기기가 있으면 새 기기 포인트를 그쪽으로 합칩니다(원장 `merge:` 기록, 옛 기기 쿠키 무효).
- 보관(HELD) 할인권은 ISSUED로 바뀌고 응답의 `coupons`로 돌려줍니다. 까까바 쪽은 이 코드를 회원 쿠폰함에 넣으면 됩니다.
- 비밀키 `KG_LINK_SECRET`(32자 이상)은 `/kg-api/config.php`와 까까바 서버에만 둡니다.

PHP 예 (까까바 서버):
```php
$body = json_encode(['code' => $code, 'memberId' => $memberUuid]);
$ts = (string) time();
$sig = hash_hmac('sha256', "$ts.$body", KG_LINK_SECRET);
// POST $body, 헤더 Content-Type: application/json, X-KG-Timestamp: $ts, X-KG-Signature: $sig
```
