# 앱 업데이트 파일 제공 — 설치 초안

운영에 설치하지 않은 초안이다. PHP/API/DB 변경은 없다. 기존
`apps/talk-android/README.md`, `release.py`의 direct 앱 규약을 그대로 쓴다.
설정은 기본 꺼짐이며, 담당자가 검증 후 켠다. play 앱에는 적용하지 않는다.

## 설정

1. 기존 HTTPS VirtualHost 설정과 기존 `version.json`이 있으면 백업한다.
2. 웹 DocumentRoot 밖에 전용 폴더를 만든다(예: `C:/xampp/kkb-app-updates`).
   Apache 계정은 읽기만, 배포 담당 계정만 쓰기 권한을 갖게 한다.
   서명 열쇠·비밀번호·회원 자료는 넣지 않는다.
3. `apache-app-update.example.conf`를 설정 폴더에 복사하고 **기존
   `kkakkabatalk.com` HTTPS VirtualHost 안**에서 Include한다. 인증서와
   DocumentRoot는 유지한다. `mod_alias`, `mod_authz_core`, `mod_dir`,
   `mod_headers`가 필요하다. 모듈이 없으면 설치 성공으로 처리하지 않는다.

```apache
# 처음에는 아래 두 Define 줄을 주석 상태로 둔다.
# Define KKB_APP_UPDATES
# Define KKB_APP_UPDATE_DIR "C:/xampp/kkb-app-updates"
Include "C:/xampp/apache/conf/extra/apache-app-update.example.conf"
```

`KKB_APP_UPDATES`를 정의하지 않으면 Include 내용이 적용되지 않아 기존 동작을
유지한다. 켤 때 두 Define 줄의 주석을 푼다. 이 이름은 다른 설정에서 정의하지
않는다. Linux에서도 같은 설정을 쓰되 경로를 실제 절대 경로로 바꾼다.

기존 `/app/` Alias, Redirect, 로그인 이동, 전체 경로 ProxyPass, SPA RewriteRule,
캐시·압축 규칙이 있으면 담당자가 충돌을 먼저 해결한다. 특히 Redirect는 Alias보다
먼저 적용되므로 `/app/`을 다른 주소로 넘기면 안 된다. 전체 경로 프록시가 있다면
`ProxyPass /app/ !`를 그 규칙보다 먼저, **같은 IfDefine 안**에 넣는다.
VirtualHost의 전체 경로 rewrite가 있다면 `RewriteRule ^/?app/ - [END]`를 해당
rewrite보다 먼저, **같은 IfDefine 안**에 넣는다. Apache가 파일을 그대로 보내도록
`/app/`은 압축·내용 변환·상위 캐시에서도 제외한다. 외부 폴더의 `.htaccess`와
FallbackResource는 예시 설정이 사용하지 않도록 막는다.

설정 검사 `C:/xampp/apache/bin/httpd.exe -t`(Linux는 설치된 httpd 경로)가
성공한 뒤에만 담당자가 반영한다. AI는 운영 재시작·접속·설치를 하지 않는다.

## 파일을 올리는 순서

1. 정식 서명한 direct APK에 대해 기존 `release.py`를 실행한다.
2. 생성된 `kkakkabatalk-<versionCode>.apk`를 전용 폴더에 **먼저** 올린다.
   업로드 중에는 공개 이름을 쓰지 않고 `.upload` 이름으로 둔 다음 같은
   파일시스템에서 최종 이름으로 바꾼다. 이미 공개한 번호의 APK를 덮어쓰지 않는다.
3. APK의 공개 HTTPS 주소가 이동 없이 200인지, 크기와 SHA-256이 생성된
   JSON 값과 같은지 확인한다. APK Content-Type도 확인한다.
4. **마지막에** `version.json.upload`를 올려 `version.json`으로 원자적으로 교체한다.
   기존 파일을 지운 다음 올리는 방식은 피한다. 사용 중인 FTP/파일 도구가 원자적
   교체를 지원하는지 확인한다. 임시 파일은 공개 허용 이름이 아니므로 내려주지 않는다.
5. JSON과 APK의 공개 주소를 아래 기준으로 확인하고 direct 앱에서 사용자가 시험한다.
   공개 주소·실제 서명 APK·휴대폰 시험은 이 초안의 로컬 시험과 별개다.

되돌릴 때는 백업한 `version.json`만 원자적으로 복원한다. 이전 APK는 유지한다.
이미 설치된 앱은 낮은 버전으로 내려가지 않으므로 수정한 더 높은 번호를 낸다.
설정 자체를 되돌릴 때는 두 Define 줄을 제거하고 문법 검사 후 담당자가 반영한다.

## 주소와 응답

요청은 본문 없는 GET 또는 HEAD이며, 앱에 고정된 HTTPS 호스트를 그대로 사용한다.
설치 파일 확인을 위한 정적 주소이며 로그인 페이지로 보내지 않는다.

| 주소 | 정상 응답 |
| --- | --- |
| `/app/version.json` | 200, `Content-Type: application/json`, `Cache-Control: no-store` |
| `/app/kkakkabatalk-123.apk` | 200, `Content-Type: application/vnd.android.package-archive`, 원본 크기의 `Content-Length` |

JSON 모양(값은 예시이며 실제 값은 `release.py`가 생성):

```json
{"versionCode":123,"versionName":"1.2.3","size":123456,"sha256":"<APK의 SHA-256 64자리>","notes":"바뀐 점"}
```

JSON에 다운로드 URL을 추가하지 않는다. HEAD는 같은 헤더와 빈 본문을 보낸다.
두 주소 모두 `Location` 헤더 없이 응답한다. 없는 JSON/APK는 404,
`/app/`은 403(파일 목록 비공개), 다른 이름의 파일은 403이다.

## 시험

기존 PHP 실행형 tests 방식이며 새 의존성은 없다. 설치된 Apache만 사용하고
설정·시험 파일은 복제본의 tests 아래 임시 폴더에 만든 뒤 지운다. 운영 설정은
읽지 않으며 DB나 실제 APK를 사용하지 않는다. 생성한 바이트로 전송만 검증하므로
서명·앱 설치 가능 여부를 검증하는 시험은 아니다.

PowerShell에서 개별 실행:

```powershell
$env:KG_TEST_APACHE = 'C:/xampp/apache/bin/httpd.exe'
$env:KG_TEST_APACHE_ROOT = 'C:/xampp/apache'
& C:/xampp/php/php.exe -l apps/api-php/tests/AppUpdateApacheTest.php
& C:/xampp/php/php.exe apps/api-php/tests/AppUpdateApacheTest.php
```

`KG_TEST_APACHE_ROOT`는 `modules/`가 있는 Apache 설치 루트다. Unix 시험은
해당 폴더의 `mod_mpm_event.so`, `mod_unixd.so`도 사용한다. 설치 구조가 다르면
담당자가 시험 환경을 준비해야 하며 다운로드하지 않는다.
`tests/run-api.sh` 앞부분에도 연결했다. 두 환경 변수가 없으면 건너뛰었다고 알린다. 전체 run-api는
기존대로 `kg_test_`로 시작하는 임시 DB가 필요하다.

로컬 확인 결과: PHP 8.2.12 문법 검사 및 Windows 임시 Apache 시험 통과.
기본 꺼짐, 기존 파일 유지, GET/HEAD 200·본문·크기·MIME·nosniff·no-store,
없는 JSON/APK 404, 목록·다른 파일 차단, APK 뒤 추가 경로 404를 확인했다.
전체 DB 시험, Linux Apache, 운영 HTTPS 설정 및 휴대폰 설치는 **미확인**이다.
`run-api.sh`의 Bash 문법 검사도 이 환경의 Git Bash 실행 권한 오류
(`CreateFileMapping`, Win32 error 5)로 **미확인**이다. `git diff --check`는 통과했다.

화면 변경: `apps/game-web` 수정 없음. 기존 direct 앱 업데이트 주소·JSON 규약도
그대로이므로 화면 변경은 필요 없다.
