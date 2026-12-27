# Windows 내부 시험용 라이브

[공식 LiveKit v1.14.1 Windows amd64](https://github.com/livekit/livekit/releases/download/v1.14.1/livekit_1.14.1_windows_amd64.zip) 배포 목록의 SHA-256은 `e97e314cde8907ed0a99aebca43f569f9e1ddb0a04e995c37bd04c4acf202734`이다. Get-FileHash로 받은 파일과 대조한 뒤에만 사용한다.

1. 웹 밖에 실행 파일과 livekit.example.yaml 사본을 놓는다. keys에 서버에서 생성한 임의 키와 32바이트 이상 비밀값을 넣고 서비스 계정만 읽게 한다. 톡 설정의 live 배열에 key, secret, url(wss + 같은 출처의 /live-ws), origin은 톡 설정 최상위에 둔다. 공개 주소와 비밀값은 커밋하지 않는다.
2. 같은 PC에서 livekit-server.exe --config 설정파일경로 로 시험한다. 작업 스케줄러에서 부팅 시 같은 실행 파일과 인수로 실행하는 작업을 등록한다. 공유기와 외부 방화벽은 열지 않는다. TCP 7881, UDP 7882 외부 사용은 별도 승인 대상이다.
3. Apache 설정을 백업하고 live-check.php를 웹 밖에 둔다. live-apache.example.conf의 경로를 맞추고 rewrite, proxy_http와 WebSocket 지원을 확인한다. 접근 기록은 %r와 %q 대신 %m %U %H를 써야 한다. 직접 포트 접근을 차단한다. httpd -t 후 내부 시험에서 입장권이 없거나 만료·추방된 연결이 거절되고 정상 연결만 101인지 확인하기 전 공개하지 않는다. 진행자는 list를 주기적으로 갱신해 방을 나간 계정을 끊는다. role/share 변경 후 join으로 다시 입장한다. 종료 시 반드시 end한다.
4. 중지하려면 예약 작업을 사용 안 함으로 바꾸고 해당 작업만 종료한다. 되돌릴 때는 live 설정을 빼고 이전 Apache 설정과 웹 파일을 복구한다. 설정 검사 후 승인된 점검 시간에만 다시 시작한다.

업로드 실측은 운영 장비 변경 금지로 미실시. 승인 후 외부 수신 시험 장비로 30초씩 세 번 재고 가장 낮은 Mbps의 70%를 사용한다. 영상 하나만 1Mbps일 때 예상 상한이며 여러 송출이 있으면 합산한다.

|업로드 Mbps|예상 시청 인원 (진행자 제외)|
|---|---|
|10|7|
|30|21|
|50|35|
|100|49|

[권한과 입장권](https://docs.livekit.io/frontends/reference/tokens-grants/) · [관리 API](https://docs.livekit.io/reference/server/server-apis/)
