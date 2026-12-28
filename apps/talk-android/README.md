# 까까바톡 안드로이드 앱

`https://kkakkabatalk.com` 화면을 그대로 담고, 웹이 못 하는 일만 더합니다. 화면을 고치면 앱을 다시 설치하지 않아도 바뀝니다.

- 연락처 전체 읽기(동의와 권한을 받은 뒤), 파일 저장, 카메라·마이크·위치 권한, 사진 고르기, 문자·전화·바깥 주소를 휴대폰의 다른 앱으로 열기
- 휴대폰 알림(앱을 닫아도 새 메시지, 앱이 살아 있으면 전화도), 걸음 센서(걷기 단추를 누른 동안, 화면을 꺼도), 회원 신상 화면의 캡처 막기, 초대 링크로 앱 열기
- 웹과의 약속: `apps/game-web/src/ui/app-shell.ts`. 우리 주소의 화면에만 `KkbApp`을 열어 줍니다.
- 연락처는 앱에서 서버로 직접 보내지 않습니다. 화면이 번호를 바꿔서(해시) `talk-api/my-id.php`에 묻습니다.

## 앱을 닫아도 오는 알림

웹 브라우저와 같은 웹 푸시로 받습니다. 서버는 `talk-api/push.php` 그대로이고, 구글 Firebase 프로젝트를 따로 만들지 않습니다(UnifiedPush의 내장 부품, Apache-2.0).

- 구글 알림 서버에는 잠긴 내용만 지나가고, 풀어도 방 번호와 안내 글뿐입니다. 대화 내용과 보낸 사람은 없습니다.
- 구글 플레이 서비스가 없는 휴대폰, 설정에서 '강제 종료'한 앱에는 오지 않습니다. 앱이 완전히 닫힌 동안의 전화는 울리지 않습니다.
- 방해 금지 시간에는 소리 없이 쌓입니다.
- **실제 휴대폰에서 아직 확인하지 않았습니다**(자동 시험의 가상 휴대폰에는 구글 서비스가 없음).

## 구글 로그인

구글이 앱 안 화면을 막으므로 휴대폰의 브라우저를 앱 위에 열고, 끝나면 `https://kkakkabatalk.com` 주소로 앱에 돌아옵니다. 그 주소를 우리 앱만 받는다고 안드로이드가 확인한 때에만 엽니다. 확인되려면 정식 서명 열쇠의 지문을 서버의 `/.well-known/assetlinks.json`에 올려야 합니다. 그 전에는 카카오, 네이버, 아이디 로그인을 안내합니다.

## 두 가지 판

| 판 | 나눠 주는 곳 | 업데이트 |
| --- | --- | --- |
| `direct` | 우리 홈페이지 | 앱이 스스로 새 버전을 찾아 묻고 설치 창을 연다 |
| `play` | 구글 플레이스토어 | 스토어가 한다. 스토어 정책이 스스로 업데이트하는 앱을 막으므로 그 코드와 권한이 아예 없다 |

## 스스로 업데이트 (`direct`)

앱을 열 때, 여섯 시간에 한 번 `https://kkakkabatalk.com/app/version.json`을 본다. 버전 번호가 더 크면 묻고, '업데이트'를 누른 뒤에만 받는다. '나중에'를 누르면 그 버전은 하루 뒤에 다시 묻는다.

- 받는 곳은 앱에 박힌 우리 주소뿐이다. `version.json`은 주소를 정하지 못하고, 다른 곳으로 넘기는 답은 따르지 않는다.
- 크기와 SHA-256이 맞고, 앱 이름과 버전 번호가 맞고, **서명 열쇠가 지금 앱과 같을 때만** 설치 창을 연다. 하나라도 다르면 지운다.
- 처음 한 번은 휴대폰 설정에서 '이 출처 허용'을 켜야 하고, 설치할 때마다 안드로이드가 한 번 더 확인한다.

새 판 내기: `versionCode`를 1 올린다 → 정식 열쇠로 빌드 → `python release.py app/build/outputs/apk/direct/release <폴더> "바뀐 점"` → 서버의 `/app/`에 APK를 먼저, `version.json`을 나중에 올린다. 되돌리려면 `version.json`만 옛것으로 바꾼다(이미 올린 휴대폰은 내려가지 않으므로 고친 더 높은 번호를 낸다).

## 정식 서명 열쇠

한 번 정하면 바꿀 수 없다. 잃어버리면 이미 설치한 사람에게 업데이트를 보낼 수 없고, 새어 나가면 남이 가짜 업데이트를 만들 수 있다. 저장소나 채팅에 올리지 않고 두 곳에 따로 보관한다.

만들기: `keytool -genkeypair -keystore kkakkabatalk.jks -alias kkakkabatalk -keyalg RSA -keysize 4096 -validity 10000`

GitHub에서 빌드하려면 Settings → Environments → `release`(승인할 사람 지정)에 `KKB_KEYSTORE_B64`(열쇠 파일의 base64)와 `KKB_KEY_PASS`를 넣고 Actions → apk → Run workflow. PC에서 빌드하려면 환경 변수 `KKB_KEYSTORE`(파일 자리)와 `KKB_KEY_PASS`를 준다. 둘 다 없으면 시험용 열쇠로 서명한다.

## 만들기

저장소에서: 이 폴더가 바뀌면 GitHub Actions의 `apk`가 시험판을 만들고 가상 휴대폰에서 업데이트를 끝까지 해 본다(`update-test.sh`). Actions → apk → Artifacts에서 받는다.

PC에서: JDK 17 이상, Android SDK 36, Gradle 9.4.1에서 `gradle assembleDirectRelease`. 시험 서버에 붙일 때는 `gradle assembleDirectDebug -Psite=http://localhost:18090`과 `adb reverse tcp:18090 tcp:18090`.

아직 없는 것: 정식 서명 열쇠, 그 지문을 적은 `assetlinks.json`(구글 로그인과 초대 링크 바로 열기에 필요), 스토어 등록, 구글의 안드로이드 개발자 확인.
