# 톡 서버 변경 안내 · 운영 미적용

| 변경 대상 | 승인 후 적용 | 다시 시작 |
|---|---|---|
| talk-api/Handle.php, Phonebook.php | 기존 파일 백업 후 두 파일만 교체. config.php 유지. 번호 공개 동의, 양방향 차단, 하루 3000건 검사 | 일반 PHP는 불필요. 캐시가 고정된 경우 재적재 |
| Apache 전역 설정 | deploy/talk/version-hide.example.conf의 두 지시어로 기존 값 교체. Server에는 제품명만 남김 | httpd -t 성공 뒤 다시 읽기 |
| Apache가 읽는 php.ini | version-hide.example.ini대로 기존 항목 수정 | Apache 모듈은 위와 함께 재시작 |
| Synapse 공개방 | 기존 공개 정책 점검. 공개 승인이 별도로 있을 때만 homeserver-public.example.yaml 대조. 내보내기는 ban, 복구는 unban | 설정 변경 시에만 필요 |

적용 전 웹 밖에 원본과 설정을 보관한다. 적용 후 정상·404 응답의 Server 버전과 서명, X-Powered-By 노출이 없는지 확인한다. 내보낸 회원의 입장과 초대는 거절되고 해제 시 허용되어야 한다. 실패하면 위 파일을 백업에서 복원하고 설정 검사 후 바뀐 서비스만 다시 읽힌다. 방 권한 시험은 격리 Synapse의 권한 판정 단계에서 수행했다.
