package main

import (
	"errors"
	"math/rand/v2"
	"net"
	"sync"
	"time"

	"github.com/pion/turn/v5"
)

// 중계 자리는 진짜 소켓이 아니라 이 프로그램 안의 칸이다. 그래서 중계받는 두 사람끼리만 이어지고,
// 이 PC의 다른 프로그램이나 집 안 기기, 바깥 서버로는 아무것도 보낼 수 없다. 공유기에서 열 포트도 3478 하나면 된다.
var relayIP = net.IPv4(192, 0, 2, 1).To4() // 예시용으로 비워 둔 주소(RFC 5737). 실제로 쓰이지 않는다

const queue = 256 // 한 자리에 밀려 있을 수 있는 묶음 수. 넘치면 버린다(음성은 늦은 것보다 빠지는 것이 낫다)

type packet struct {
	data []byte
	from *net.UDPAddr
}

type hub struct {
	mu    sync.RWMutex
	seats map[int]*seat
	max   int
}

type seat struct {
	hub  *hub
	addr *net.UDPAddr
	in   chan packet
	done chan struct{}
	once sync.Once
}

func newHub(max int) *hub { return &hub{seats: map[int]*seat{}, max: max} }

func (h *hub) Validate() error { return nil }

func (h *hub) AllocatePacketConn(c turn.AllocateListenerConfig) (net.PacketConn, net.Addr, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.seats) >= h.max {
		return nil, nil, errors.New("자리가 모두 찼습니다")
	}
	port := c.RequestedPort
	if port != 0 && h.seats[port] != nil {
		return nil, nil, errors.New("이미 쓰는 자리입니다")
	}
	for port == 0 || h.seats[port] != nil {
		port = 1024 + rand.IntN(64000)
	}
	s := &seat{hub: h, addr: &net.UDPAddr{IP: relayIP, Port: port}, in: make(chan packet, queue), done: make(chan struct{})}
	h.seats[port] = s
	return s, s.addr, nil
}

func (h *hub) AllocateListener(turn.AllocateListenerConfig) (net.Listener, net.Addr, error) {
	return nil, nil, errors.New("UDP 중계만 합니다")
}

func (h *hub) AllocateConn(turn.AllocateConnConfig) (net.Conn, error) {
	return nil, errors.New("UDP 중계만 합니다")
}

func (s *seat) ReadFrom(p []byte) (int, net.Addr, error) {
	select {
	case m := <-s.in:
		return copy(p, m.data), m.from, nil
	case <-s.done:
		return 0, nil, net.ErrClosed
	}
}

func (s *seat) WriteTo(p []byte, to net.Addr) (int, error) {
	a, ok := to.(*net.UDPAddr)
	if !ok || !a.IP.Equal(relayIP) {
		return len(p), nil // 다른 주소로 가는 것은 버린다
	}
	s.hub.mu.RLock()
	peer := s.hub.seats[a.Port]
	s.hub.mu.RUnlock()
	if peer != nil {
		select {
		case peer.in <- packet{append([]byte(nil), p...), s.addr}:
		default:
		}
	}
	return len(p), nil
}

func (s *seat) Close() error {
	s.once.Do(func() {
		close(s.done)
		s.hub.mu.Lock()
		delete(s.hub.seats, s.addr.Port)
		s.hub.mu.Unlock()
	})
	return nil
}

func (s *seat) LocalAddr() net.Addr              { return s.addr }
func (s *seat) SetDeadline(time.Time) error      { return nil }
func (s *seat) SetReadDeadline(time.Time) error  { return nil }
func (s *seat) SetWriteDeadline(time.Time) error { return nil }
