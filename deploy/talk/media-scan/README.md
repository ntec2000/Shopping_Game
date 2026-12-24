# 서버 파일 검사 (선택)

앱은 이미 보내기 전과 저장하기 전에 기기 안에서 파일을 검사합니다. 이 도구는 톡 서버에 올라온 파일을 한 번 더 봅니다. 설치하지 않아도 앱은 그대로 돕니다.

- 검사기: [ClamAV](https://www.clamav.net/) (GPL 2.0). 우리 코드에 넣지 않고 서버에 따로 설치해 명령만 부릅니다.
- 서버에 새 프로그램과 예약 작업이 생기므로 사용자 허락이 있을 때만 설치합니다. clamd는 메모리를 약 1.5GB 씁니다.
- 비밀 대화의 파일과 기기끼리 바로 보내는 파일은 서버가 볼 수 없어 검사하지 않습니다.
- 새 파일은 올라온 뒤 1분 안에 검사합니다. 그 사이에 받은 파일은 받는 기기의 검사가 봅니다.

## 순서
1. 톡 서버가 도는 리눅스에 `clamav-daemon`과 `clamav-freshclam`을 설치하고 바이러스 목록이 받아졌는지 봅니다.
2. `media_scan.py`를 `/opt/kkb-media-scan/`에 둡니다. 관리자 토큰은 파일 하나에 넣고 `chmod 600` 합니다. 토큰을 채팅, 문서, 저장소에 적지 않습니다.
3. 처음에는 `DRY_RUN=1`로 하루 돌려 기록만 봅니다.
4. 아래 두 파일을 만들고 `systemctl enable --now kkb-media-scan.timer`를 합니다.

```ini
# /etc/systemd/system/kkb-media-scan.service
[Service]
Type=oneshot
User=matrix-synapse
Environment=MEDIA_DIR=/var/lib/matrix-synapse/media SERVER_NAME=서버이름 TOKEN_FILE=/etc/kkb-media-scan/token
StateDirectory=kkb-media-scan
ExecStart=/usr/bin/python3 /opt/kkb-media-scan/media_scan.py
```

```ini
# /etc/systemd/system/kkb-media-scan.timer
[Timer]
OnBootSec=2min
OnUnitActiveSec=1min
[Install]
WantedBy=timers.target
```

되돌리기: `systemctl disable --now kkb-media-scan.timer`. 막은 파일을 풀려면 톡 서버 관리 기능의 격리 풀기(`/_synapse/admin/v1/media/unquarantine/서버이름/파일번호`)를 씁니다.
