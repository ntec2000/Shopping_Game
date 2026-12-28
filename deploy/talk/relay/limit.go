package main

import (
	"errors"
	"net"
	"sync"
	"time"
)

// steady는 잘못된 묶음 하나 때문에 UDP 받기가 끝나지 않게 한다.
// 윈도는 너무 큰 묶음이 오면 오류를 돌려주는데, turn 부품은 오류를 만나면 받기를 멈춘다.
type steady struct{ net.PacketConn }

func (s steady) ReadFrom(p []byte) (int, net.Addr, error) {
	for {
		n, a, err := s.PacketConn.ReadFrom(p)
		if err == nil || errors.Is(err, net.ErrClosed) {
			return n, a, err
		}
		time.Sleep(time.Millisecond)
	}
}

const idle = 2 * time.Minute // 이만큼 아무것도 보내지 않는 TCP 접속은 끊는다(통화 중에는 몇 초마다 확인이 오간다)

// limit은 한꺼번에 받는 TCP 접속 수를 막는다. 넘치면 새 접속을 바로 닫는다.
func limit(l net.Listener, max int) net.Listener { return &limited{l, make(chan struct{}, max)} }

type limited struct {
	net.Listener
	room chan struct{}
}

type counted struct {
	net.Conn
	once sync.Once
	room chan struct{}
}

func (l *limited) Accept() (net.Conn, error) {
	for {
		c, err := l.Listener.Accept()
		if err != nil {
			return nil, err
		}
		select {
		case l.room <- struct{}{}:
			return &counted{Conn: c, room: l.room}, nil
		default:
			c.Close()
		}
	}
}

func (c *counted) Read(p []byte) (int, error) {
	_ = c.SetReadDeadline(time.Now().Add(idle))
	return c.Conn.Read(p)
}

func (c *counted) Close() error {
	c.once.Do(func() { <-c.room })
	return c.Conn.Close()
}
