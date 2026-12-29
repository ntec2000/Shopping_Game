// kkb-relay: 서로 다른 인터넷에 있는 두 사람의 통화를 이어 주는 작은 TURN 서버.
//
//	kkb-relay.exe <비밀값 파일> [듣는 주소, 기본 :3478]
//
// 비밀값은 톡 서버 설정의 turnSecret과 같아야 한다. talk-api/call-relay.php가 로그인한 회원에게만 1시간짜리 열쇠를 만들어 준다.
// 통화 내용은 두 사람의 기기 사이에서 암호화(DTLS-SRTP)되어 이 프로그램은 볼 수 없고, 아무것도 저장하지 않는다.
package main

import (
	"log"
	"net"
	"os"
	"os/signal"
	"strings"
	"sync"

	"github.com/pion/logging"
	"github.com/pion/turn/v5"
)

const (
	maxSeats = 400 // 모두 합쳐. 영상 네 명 통화 하나가 열두 자리를 쓴다
	perUser  = 24  // 한 사람. 다시 연결할 때 옛 자리가 잠깐 남는 것까지
	maxConns = 800 // TCP 접속
)

// quota는 회원마다 쓰는 자리 수를 센다.
type quota struct {
	mu sync.Mutex
	n  map[string]int
}

func (q *quota) ok(user, _ string, _ net.Addr) bool {
	q.mu.Lock()
	defer q.mu.Unlock()
	return q.n[user] < perUser
}

func (q *quota) add(user string, d int) {
	q.mu.Lock()
	defer q.mu.Unlock()
	if q.n[user] += d; q.n[user] <= 0 {
		delete(q.n, user)
	}
}

func start(addr, secret string) (*turn.Server, error) {
	udp, err := net.ListenPacket("udp4", addr)
	if err != nil {
		return nil, err
	}
	tcp, err := net.Listen("tcp4", addr)
	if err != nil {
		udp.Close()
		return nil, err
	}
	h, q := newHub(maxSeats), &quota{n: map[string]int{}}
	only := func(_ net.Addr, ip net.IP) bool { return ip.Equal(relayIP) }
	quiet := logging.NewDefaultLoggerFactory()
	quiet.DefaultLogLevel = logging.LogLevelDisabled // 회원의 인터넷 주소를 기록에 남기지 않는다
	return turn.NewServer(turn.ServerConfig{
		Realm:         "kkakkabatalk",
		LoggerFactory: quiet,
		AuthHandler:   turn.LongTermTURNRESTAuthHandler(secret, quiet.NewLogger("auth")),
		QuotaHandler:  q.ok,
		EventHandler: turn.EventHandler{
			OnAllocationCreated: func(_, _ net.Addr, _, user, _ string, _ net.Addr, _ int) { q.add(user, 1) },
			OnAllocationDeleted: func(_, _ net.Addr, _, user, _ string) { q.add(user, -1) },
		},
		PacketConnConfigs: []turn.PacketConnConfig{{PacketConn: steady{udp}, RelayAddressGenerator: h, PermissionHandler: only}},
		ListenerConfigs:   []turn.ListenerConfig{{Listener: limit(tcp, maxConns), RelayAddressGenerator: h, PermissionHandler: only}},
	})
}

func main() {
	if len(os.Args) < 2 {
		log.Fatal("쓰는 법: kkb-relay <비밀값 파일> [듣는 주소]")
	}
	b, err := os.ReadFile(os.Args[1])
	secret := strings.TrimSpace(string(b))
	if err != nil || len(secret) < 32 {
		log.Fatal("비밀값 파일을 읽지 못했거나 32자보다 짧습니다.")
	}
	addr := ":3478"
	if len(os.Args) > 2 {
		addr = os.Args[2]
	}
	s, err := start(addr, secret)
	if err != nil {
		log.Fatal(err)
	}
	log.Print("통화 중계를 시작했습니다: ", addr)
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt)
	<-stop
	s.Close()
}
