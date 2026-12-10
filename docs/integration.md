# 까까바 앱 연동 가이드 (초안)

상태: 2026-12-10 · 화면은 mock API로 동작. PHP API(`apps/api-php`)는 준비됐지만 kkakkaba.com에 배포 전. 배포 절차는 [deploy-php.md](deploy-php.md).

## 1. 어떻게 붙이나
`apps/game-web`은 의존성 없는 정적 웹 화면(빌드 결과 약 60KB gzip)입니다. 까까바 앱은 WebView로 이 화면을 엽니다.

| 단계 | 할 일 | 누가 |
|---|---|---|
| 1 | `pnpm --filter @shopping-game/game-web build` 결과 `dist/`를 kkakkaba.com 아래 경로(예: `/reward/`)에 올림 | 배포 |
| 2 | 앱의 리워드 진입 버튼에서 WebView로 `https://kkakkaba.com/reward/#/` 열기 | 앱 |
| 3 | WebView에 `KakkabaBridge` 주입 (아래 2장) | 앱 |
| 4 | 서버에 `docs/openapi.yaml` 계약 구현, `db/mariadb/0001_game_rewards.sql` 적용 | 서버 |
| 5 | `VITE_API_MODE=http`로 다시 빌드 | 배포 |

같은 도메인(kkakkaba.com)에서 화면과 API를 함께 서비스하면 CORS 설정이 필요 없습니다.

## 2. 네이티브 브리지 계약
```ts
window.KakkabaBridge = {
  getAccessToken(): Promise<string>,   // 까까바 로그인 access token (짧은 만료). 웹은 메모리에만 보관
  close(): void,                        // 리워드 화면 닫기 (첫 화면에서 뒤로)
  openUrl(url: string): void,           // 상품 상세·구매로 이동 (앱이 허용 목록 검사)
  haptic(kind: 'light' | 'success' | 'error'): void,
}
```
- 토큰을 URL 쿼리, localStorage, 쿠키에 넣지 않습니다.
- 사용자 ID는 서버가 토큰에서 정합니다. 화면은 사용자 ID를 보내지 않습니다.

## 3. 서버 응답 헤더 (kkakkaba.com/reward/)
`index.html`에 CSP meta가 있지만, 아래는 HTTP 헤더로만 동작하므로 Apache 설정에 추가합니다.
```apache
<Location "/reward/">
  Header always set Content-Security-Policy "frame-ancestors 'none'"
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "no-referrer"
  Header always set Cache-Control "no-cache" "expr=%{REQUEST_URI} =~ m#/reward/(index\.html)?$#"
</Location>
```
`assets/`는 파일명에 해시가 있어 1년 캐시해도 됩니다.

## 4. DB (확인된 환경)
- kkakkaba.com: Apache, PHP 8.4, MariaDB 10.6.17, DB `path2027`, localhost 소켓 접속.
- 스키마 초안: `db/mariadb/0001_game_rewards.sql` (테이블 접두사 `kg_`로 기존 테이블과 충돌 방지). **실제 DB에서 아직 실행해 보지 않았습니다.**
- 필요한 정보: 기존 회원 테이블의 키 형식, 기존 할인권 테이블·발급 함수, 앱 로그인 토큰 검증 방법.
- DB 비밀번호는 채팅·저장소에 두지 말고 서버 환경변수로만 설정합니다.

## 5. 영상
현재 영상은 그라디언트 자리표시(mock)입니다. 원본 위치는 `kkakkaba.com/video_clips/` (사용자 확인). 실제 영상은 업로드 → 검사 → HLS 변환 → 저장소/CDN → 서명 URL 순서가 필요합니다 (명세 4장). kkakkaba.com에 영상 저장 위치(디스크, 객체 저장소)와 변환 도구(ffmpeg 가능 여부)를 확인해야 합니다.
