# 까까바톡 1대1 음성·영상 통화 준비

**운영 미적용 · 설치와 포트 개방은 별도 승인 후 진행**

기존 앱이 Synapse의 /voip/turnServer를 사용하므로 Windows의 기존 WSL2 Docker에서 coturn 하나를 전용 컨테이너로 운영하는 방식을 권한다. [기존 LiveKit 방송 실험](LIVE-LAB.md)은 별도다.

| 읽기 전용 점검 | 결과 |
|---|---|
| turn_uris / TURN 비밀값 | 없음 / 없음 |
| Windows·WSL 프로세스와 실행 컨테이너 | coturn 없음, LiveKit 없음 |
| 아래 포트와 7880·7881 TCP, 7882 UDP | 점검 시 수신 점유 없음. 외부 연결·공유기 상태는 미확인 |

### 승인 후 필요한 경로

| 공유기와 Windows 방화벽 | 용도 |
|---|---|
| 3478 UDP와 TCP | 기본 연결과 UDP 제한망의 TCP 연결 |
| 49160–49200 UDP | 41개 중계 포트. 공유기부터 컨테이너까지 번호 유지 |
| 5349 TCP | 유효한 인증서를 설정한 경우에만 TURN TLS 사용 |

1. 공인 IPv4와 이중 NAT, Windows 동적 포트 예약, WSL2 UDP 전달 여부를 먼저 확인한다. 공인 주소와 실제 중계 주소를 external-ip로 매핑한다. CGNAT이거나 UDP 전달을 검증하지 못하면 개방을 보류한다. LiveKit·관리 포트는 열지 않는다.
2. Synapse와 coturn 설정을 각각 백업한다. 지원 중인 패치 버전을 고정하고 전용 최소권한 계정으로 실행한다. turnserver.example.conf를 그대로 배포하지 않는다. 인증서 경로는 읽기 전용 Linux 마운트로 바꾼다. 내부망·루프백·링크 로컬·CGNAT·멀티캐스트와 서버 자신의 공인 경로로의 중계를 차단한다. 사용하지 않는 IPv6 중계도 차단하고 호스트 송신 방화벽으로 재확인한다. no-cli, no-tcp-relay를 적용한다. 시험용 allowed-peer-ip 예외는 복사하지 않는다.
3. 공유 비밀은 웹 밖 접근 제한 파일로 양쪽에 공급한다. Synapse에 turn_uris, turn_allow_guests=false, turn_user_lifetime=1h를 적용하고 coturn은 use-auth-secret을 사용한다. 익명 발급을 금지하고 가입 승인 전 계정에 Matrix 세션이 발급되는지 확인한다. 미승인 계정이 발급받을 수 있으면 공개하지 않는다. 임시 자격 유출과 트래픽 남용에 대비해 동시 할당·대역폭을 제한하고 시간을 동기화한다.
4. 승인된 점검 시간에 Synapse 설정을 다시 읽힌다. Wi-Fi와 이동통신에서 강제 중계로 양방향 음성·영상과 장시간 갱신, 비회원 거절, 내부망 차단을 확인한다. **중지** 시 공유기와 방화벽의 추가 규칙을 닫고 coturn만 중지한다. Synapse 설정 백업을 복원해 점검 시간에 반영한다. 기존 중계 통화는 끊길 수 있다.

### 용량과 검증

두 단말이 각 1개씩 할당하면 41포트로 이론상 20통이다. 재연결과 추가 할당 여유를 두고 **초기 10통 이하**를 권한다. 업로드 10Mbps, 가용 70%, 양방향 각 0.08Mbps 음성 또는 1Mbps 영상 가정 시 음성 10통, 영상 3통 수준이다. 실제 회선과 CPU는 미측정이다.

격리 Docker 2망에서 tests/turn_isolated.py로 임시 인증 후 UDP·TCP 각각 10/10 수신, 미허용 사설 목적지 403을 확인했다. 실제 단말 통화와 TLS는 미시험이다.

[Synapse TURN 안내](https://element-hq.github.io/synapse/latest/turn-howto.html) · [coturn 설정](https://github.com/coturn/coturn/blob/master/examples/etc/turnserver.conf)
