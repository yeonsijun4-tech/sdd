package main

import (
	"bufio"
	"crypto/tls"
	"net"
	"sort"
	"strings"
	"sync"
	"time"
)

type NetAddr struct {
	IP   string `json:"ip"`
	Name string `json:"name"`
	rank int
}

var virtualNames = []string{
	"vethernet", "virtualbox", "vmware", "hyper-v", "wsl", "docker", "loopback", "tailscale", "zerotier",
	"vpn", "wireguard", "tap-", "tun", "veth", "br-", "hamachi", "bluetooth", "npcap",
}

// localAddrs 는 iPhone이 접속할 만한 주소를 가능성이 높은 순서로 돌려준다
func localAddrs() []NetAddr {
	route := ""
	if c, err := net.Dial("udp4", "192.0.2.1:9"); err == nil { // 실제로 패킷을 보내지는 않는다
		route, _, _ = net.SplitHostPort(c.LocalAddr().String())
		c.Close()
	}
	var out []NetAddr
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := i.Addrs()
		for _, a := range addrs {
			n, ok := a.(*net.IPNet)
			if !ok {
				continue
			}
			ip := n.IP.To4()
			if ip == nil || ip.IsLinkLocalUnicast() || ip.IsLoopback() {
				continue
			}
			rank := 0
			if ip.String() == route {
				rank += 4
			}
			if ip.IsPrivate() {
				rank += 2
			}
			low := strings.ToLower(i.Name)
			if strings.Contains(low, "wi-fi") || strings.Contains(low, "wlan") || strings.Contains(low, "이더넷") || strings.HasPrefix(low, "ethernet") {
				rank++
			}
			for _, v := range virtualNames {
				if strings.Contains(low, v) {
					rank -= 8
					break
				}
			}
			out = append(out, NetAddr{IP: ip.String(), Name: i.Name, rank: rank})
		}
	}
	// 네트워크 목록을 제대로 읽지 못한 경우에도 실제로 쓰이는 주소는 빠뜨리지 않는다
	if ip := net.ParseIP(route); ip != nil && !ip.IsLoopback() && !ip.IsUnspecified() {
		found := false
		for _, a := range out {
			found = found || a.IP == route
		}
		if !found {
			out = append(out, NetAddr{IP: route, Name: "현재 네트워크", rank: 4})
		}
	}
	sort.SliceStable(out, func(a, b int) bool { return out[a].rank > out[b].rank })
	return out
}

// dualListener 는 한 포트에서 HTTP와 HTTPS를 모두 받는다.
// 첫 바이트가 TLS 인사(0x16)면 HTTPS로 처리하고, 보안 연결이 꺼져 있으면 끊는다.
type dualListener struct {
	net.Listener
	tls   func() *tls.Config
	conns chan net.Conn
	done  chan struct{}
	once  sync.Once
}

type peekConn struct {
	net.Conn
	r *bufio.Reader
}

func (p *peekConn) Read(b []byte) (int, error) { return p.r.Read(b) }

func newDualListener(l net.Listener, cfg func() *tls.Config) *dualListener {
	d := &dualListener{Listener: l, tls: cfg, conns: make(chan net.Conn), done: make(chan struct{})}
	go d.loop()
	return d
}

func (d *dualListener) loop() {
	for {
		c, err := d.Listener.Accept()
		if err != nil {
			select {
			case <-d.done:
				return
			default:
			}
			if ne, ok := err.(net.Error); ok && ne.Timeout() {
				continue
			}
			time.Sleep(50 * time.Millisecond)
			continue
		}
		go d.classify(c)
	}
}

func (d *dualListener) classify(c net.Conn) {
	p := &peekConn{Conn: c, r: bufio.NewReader(c)}
	_ = c.SetReadDeadline(time.Now().Add(15 * time.Second))
	b, err := p.r.Peek(1)
	if err != nil {
		c.Close()
		return
	}
	_ = c.SetReadDeadline(time.Time{})
	var out net.Conn = p
	if b[0] == 0x16 {
		cfg := d.tls()
		if cfg == nil {
			c.Close()
			return
		}
		out = tls.Server(p, cfg)
	}
	select {
	case d.conns <- out:
	case <-d.done:
		c.Close()
	}
}

func (d *dualListener) Accept() (net.Conn, error) {
	select {
	case c := <-d.conns:
		return c, nil
	case <-d.done:
		return nil, net.ErrClosed
	}
}

func (d *dualListener) Close() error {
	d.once.Do(func() { close(d.done) })
	return d.Listener.Close()
}
