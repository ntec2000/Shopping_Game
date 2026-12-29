package main

import (
	"net"
	"testing"
	"time"

	"github.com/pion/turn/v5"
)

const secret = "test-secret-0123456789-0123456789-0123"

func client(t *testing.T, user, key, network string, life time.Duration) (*turn.Client, net.PacketConn, error) {
	t.Helper()
	var pc net.PacketConn
	var err error
	if network == "tcp" {
		c, e := net.Dial("tcp4", "127.0.0.1:34780")
		if e != nil {
			t.Fatal(e)
		}
		pc = turn.NewSTUNConn(c)
	} else if pc, err = net.ListenPacket("udp4", "127.0.0.1:0"); err != nil {
		t.Fatal(err)
	}
	name, pass, _ := turn.GenerateLongTermTURNRESTCredentials(key, user, life)
	c, err := turn.NewClient(&turn.ClientConfig{TURNServerAddr: "127.0.0.1:34780", STUNServerAddr: "127.0.0.1:34780", Conn: pc, Username: name, Password: pass, Realm: "kkakkabatalk"})
	if err != nil {
		t.Fatal(err)
	}
	if err = c.Listen(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close(); pc.Close() })
	r, err := c.Allocate()
	return c, r, err
}

func TestRelay(t *testing.T) {
	s, err := start("127.0.0.1:34780", secret)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	// 너무 큰 묶음과 쓰레기 묶음을 받은 뒤에도 계속 일한다
	junk, _ := net.Dial("udp4", "127.0.0.1:34780")
	for range 5 {
		_, _ = junk.Write(make([]byte, 9000))
		_, _ = junk.Write([]byte("x"))
	}

	if _, _, err := client(t, "eve", "wrong-"+secret, "udp", time.Hour); err == nil {
		t.Error("틀린 비밀값으로 자리를 받음")
	}
	if _, _, err := client(t, "eve", secret, "udp", -time.Minute); err == nil {
		t.Error("기간이 끝난 열쇠로 자리를 받음")
	}

	_, a, err := client(t, "minsu", secret, "udp", time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	_, b, err := client(t, "jiyu", secret, "tcp", time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	// 양쪽이 서로를 허락해야 오간다. UDP와 TCP가 섞여도 된다
	if _, err = b.WriteTo([]byte("문 열기"), a.LocalAddr()); err != nil {
		t.Fatal(err)
	}
	if _, err = a.WriteTo([]byte("안녕"), b.LocalAddr()); err != nil {
		t.Fatal(err)
	}
	buf := make([]byte, 1500)
	_ = b.SetReadDeadline(time.Now().Add(3 * time.Second))
	n, from, err := b.ReadFrom(buf)
	if err != nil || string(buf[:n]) != "안녕" || from.String() != a.LocalAddr().String() {
		t.Fatalf("받지 못함: %q %v %v", buf[:n], from, err)
	}

	// 이 PC의 다른 프로그램, 집 안 기기, 바깥 주소로는 보낼 수 없다
	inside, _ := net.ListenPacket("udp4", "127.0.0.1:0")
	defer inside.Close()
	for _, to := range []net.Addr{inside.LocalAddr(), &net.UDPAddr{IP: net.IPv4(192, 168, 0, 1), Port: 53}, &net.UDPAddr{IP: net.IPv4(8, 8, 8, 8), Port: 53}} {
		if _, err := a.WriteTo([]byte("x"), to); err == nil {
			t.Errorf("%v로 보내는 것이 허락됨", to)
		}
	}
	_ = inside.SetReadDeadline(time.Now().Add(300 * time.Millisecond))
	if _, _, err := inside.ReadFrom(buf); err == nil {
		t.Error("안쪽 프로그램이 묶음을 받음")
	}
}

func TestQuota(t *testing.T) {
	s, err := start("127.0.0.1:34780", secret)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	for i := range perUser {
		if _, _, err := client(t, "minsu", secret, "udp", time.Hour); err != nil {
			t.Fatalf("%d번째: %v", i+1, err)
		}
	}
	if _, _, err := client(t, "minsu", secret, "udp", time.Hour); err == nil {
		t.Error("한 사람 한도를 넘김")
	}
	// 열쇠를 다시 받으면 이름 앞의 끝나는 시각이 달라진다. 그래도 같은 회원으로 함께 센다
	if _, _, err := client(t, "minsu", secret, "udp", 2*time.Hour); err == nil {
		t.Error("열쇠를 두 번 받아 한 사람 한도를 넘김")
	}
	if _, _, err := client(t, "jiyu", secret, "udp", time.Hour); err != nil {
		t.Errorf("다른 사람까지 막힘: %v", err)
	}
}
