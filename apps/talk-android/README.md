# 까까바톡 안드로이드 앱

`https://kkakkabatalk.com` 화면을 그대로 담고, 웹이 못 하는 일만 더합니다. 화면을 고치면 앱을 다시 설치하지 않아도 바뀝니다.

- 연락처 전체 읽기(동의와 권한을 받은 뒤), 파일 저장, 카메라·마이크·위치 권한, 사진 고르기, 문자·전화·바깥 주소를 휴대폰의 다른 앱으로 열기
- 휴대폰 알림(앱이 살아 있는 동안), 걸음 센서(걷기 단추를 누른 동안, 화면을 꺼도), 회원 신상 화면의 캡처 막기, 초대 링크로 앱 열기
- 웹과의 약속: `apps/game-web/src/ui/app-shell.ts`. 우리 주소의 화면에만 `KkbApp`을 열어 줍니다.
- 연락처는 앱에서 서버로 직접 보내지 않습니다. 화면이 번호를 바꿔서(해시) `talk-api/my-id.php`에 묻습니다.

저장소에서 만들기: 이 폴더가 바뀌면 GitHub Actions의 `apk`가 시험판을 만듭니다. Actions → apk → Artifacts에서 받습니다.

만들기: JDK 17 이상, Android SDK 36, Gradle 9.4.1에서 `gradle assembleRelease`. 시험 서버에 붙일 때는 `gradle assembleDebug -Psite=http://localhost:18090`과 `adb reverse tcp:18090 tcp:18090`.

아직 없는 것: 앱을 닫았을 때의 알림(구글 Firebase 필요), 구글 로그인(구글이 앱 안 화면에서 막음), 초대 링크를 묻지 않고 바로 앱으로 열기(정식 서명 열쇠의 지문을 서버에 올려야 함), 정식 서명 열쇠와 스토어 등록.
