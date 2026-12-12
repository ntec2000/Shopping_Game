# v8 서버 반영 순서 (v7 서버 기준)

1. **화면**: zip의 `www/reward/` 안의 것 → 서버 `/www/reward/` 에 덮어쓰기 (uploads 폴더는 그대로 둠)
2. **API 코드**: zip의 `kg-api/` **안의 것**(bin·data·src·sql·.htaccess) → 서버 **`/kg-api/` 안으로**
   - ⚠️ 맨 위 `/` 에 올리면 사이트 전체가 403이 됩니다. 꼭 `/kg-api/` 폴더 안에!
3. **DB**: phpMyAdmin → path2027 → 가져오기 → `sql/0017_quiz_extra.sql` (약 70KB, 603문제)
   - 또는 `kg-quiz-import.php` 로 넣어도 됩니다 (0013을 이미 넣었다면 0017만 실행됨을 확인)
   - 몇 번 실행해도 같은 결과 (id 800001~ 지우고 다시 넣음)
4. 확인
   - `https://www.kkakkaba.com/api/v1/features` → `{"auction":true,...}` 가 보이면 성공
   - PC 브라우저로 `/reward/` 홈 맨 아래 "관리자" 링크 → 로그인 → 왼쪽 "게임·콘텐츠 > 기능 켜기·끄기"
   - 앱(WebView)에서는 관리자 링크가 안 보여야 정상
5. config.php 바꿀 것 없음. 새 표 없음 (기능 설정은 기존 kg_app_config 'policy' 에 저장)
