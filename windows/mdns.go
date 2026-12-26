package main

import (
	"encoding/binary"
	"log"
	"net"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Beacon 은 같은 Wi-Fi의 iPhone 앱이 이 PC를 저절로 찾을 수 있게 알린다 (Bonjour/mDNS).
//
// 알리는 내용은 PC 이름, 주소, 포트뿐이다. 접속 코드는 알리지 않으므로 찾았다고 해서 들어올 수는 없다.
type Beacon struct {
	mu    sync.Mutex
	store *Store
	conns map[string]*beaconConn // 네트워크 주소(IP) → 소켓
	done  chan struct{}
}

type beaconConn struct {
	c    *net.UDPConn
	ip   net.IP
	last time.Time
}

const serviceType = "_appshelf._tcp.local"

var mdnsAddr = &net.UDPAddr{IP: net.IPv4(224, 0, 0, 251), Port: 5353}

func startBeacon(st *Store) *Beacon {
	b := &Beacon{store: st, conns: map[string]*beaconConn{}, done: make(chan struct{})}
	go func() {
		t := time.NewTicker(10 * time.Second)
		defer t.Stop()
		b.refresh()
		for n := 0; ; n++ {
			select {
			case <-t.C:
				b.refresh() // Wi-Fi가 바뀌면 새 주소로 다시 알린다
				if n%6 == 5 {
					b.announce(120)
				}
			case <-b.done:
				return
			}
		}
	}()
	return b
}

func (b *Beacon) refresh() {
	b.mu.Lock()
	defer b.mu.Unlock()
	seen := map[string]bool{}
	ifs, _ := net.Interfaces()
	for i := range ifs {
		f := &ifs[i]
		if f.Flags&net.FlagUp == 0 || f.Flags&net.FlagLoopback != 0 || f.Flags&net.FlagMulticast == 0 {
			continue
		}
		addrs, _ := f.Addrs()
		for _, a := range addrs {
			n, ok := a.(*net.IPNet)
			if !ok || n.IP.To4() == nil || n.IP.IsLinkLocalUnicast() {
				continue
			}
			ip := n.IP.To4()
			seen[ip.String()] = true
			if b.conns[ip.String()] != nil {
				continue
			}
			c, err := net.ListenMulticastUDP("udp4", f, mdnsAddr)
			if err != nil {
				log.Printf("mdns %s: %v", ip, err)
				continue
			}
			allowLoopback(c) // 같은 PC에서 돌리는 시뮬레이터에서도 보이게
			bc := &beaconConn{c: c, ip: ip}
			b.conns[ip.String()] = bc
			go b.serve(bc)
			go func() {
				for i := 0; i < 2; i++ {
					b.send(bc, 120)
					time.Sleep(time.Second)
				}
			}()
			break // 한 네트워크 장치에 소켓 하나면 충분하다
		}
	}
	for k, c := range b.conns {
		if !seen[k] {
			c.c.Close()
			delete(b.conns, k)
		}
	}
}

func (b *Beacon) announce(ttl uint32) {
	b.mu.Lock()
	defer b.mu.Unlock()
	for _, c := range b.conns {
		b.send(c, ttl)
	}
}

func (b *Beacon) Stop() {
	close(b.done)
	b.announce(0) // TTL 0: 이제 없다는 뜻
	b.mu.Lock()
	defer b.mu.Unlock()
	for k, c := range b.conns {
		c.c.Close()
		delete(b.conns, k)
	}
}

func (b *Beacon) serve(c *beaconConn) {
	buf := make([]byte, 9000)
	for {
		n, _, err := c.c.ReadFromUDP(buf)
		if err != nil {
			return
		}
		r := b.records(c.ip)
		if !asksFor(buf[:n], r) {
			continue
		}
		if time.Since(c.last) < 200*time.Millisecond { // 질문이 몰려와도 한 번만 답한다
			continue
		}
		c.last = time.Now()
		b.send(c, 120)
	}
}

func (b *Beacon) send(c *beaconConn, ttl uint32) {
	_, _ = c.c.WriteToUDP(b.records(c.ip).packet(ttl), mdnsAddr)
}

type records struct {
	instance, host, name, id string
	ip                       net.IP
	port                     int
}

func (b *Beacon) records(ip net.IP) records {
	cfg := b.store.snapshot()
	host, _ := os.Hostname()
	if host == "" {
		host = "PC"
	}
	label := []rune(strings.ReplaceAll(host, ".", "-"))
	if len(label) > 15 {
		label = label[:15]
	}
	return records{
		instance: string(label) + " " + cfg.ID[:4], host: "appshelf-" + strings.ToLower(cfg.ID) + ".local",
		name: host, id: cfg.ID, ip: ip, port: cfg.Port,
	}
}

// ---------- DNS 메시지 ----------

func dnsName(labels ...string) []byte {
	var out []byte
	for _, l := range labels {
		if len(l) > 63 {
			l = l[:63]
		}
		out = append(out, byte(len(l)))
		out = append(out, l...)
	}
	return append(out, 0)
}

func split(n string) []string { return strings.Split(n, ".") }

func rr(name []byte, typ, class uint16, ttl uint32, data []byte) []byte {
	out := append([]byte{}, name...)
	out = binary.BigEndian.AppendUint16(out, typ)
	out = binary.BigEndian.AppendUint16(out, class)
	out = binary.BigEndian.AppendUint32(out, ttl)
	out = binary.BigEndian.AppendUint16(out, uint16(len(data)))
	return append(out, data...)
}

func (r records) packet(ttl uint32) []byte {
	const in, flush = 1, 0x8001
	typ := dnsName(split(serviceType)...)
	inst := dnsName(append([]string{r.instance}, split(serviceType)...)...)
	host := dnsName(split(r.host)...)

	srv := []byte{0, 0, 0, 0}
	srv = binary.BigEndian.AppendUint16(srv, uint16(r.port))
	srv = append(srv, host...)
	var txt []byte
	for _, kv := range []string{"id=" + r.id, "name=" + r.name, "ip=" + r.ip.String(), "port=" + strconv.Itoa(r.port)} {
		if len(kv) > 255 {
			kv = kv[:255]
		}
		txt = append(txt, byte(len(kv)))
		txt = append(txt, kv...)
	}
	out := []byte{0, 0, 0x84, 0, 0, 0, 0, 4, 0, 0, 0, 0} // 권한 있는 응답, 답 4개
	out = append(out, rr(typ, 12, in, ttl, inst)...)
	out = append(out, rr(inst, 33, flush, ttl, srv)...)
	out = append(out, rr(inst, 16, flush, ttl, txt)...)
	return append(out, rr(host, 1, flush, ttl, r.ip.To4())...)
}

// asksFor 는 받은 패킷이 우리에게 묻는 질문인지 확인한다
func asksFor(b []byte, r records) bool {
	if len(b) < 12 || b[2]&0x80 != 0 { // 응답은 무시
		return false
	}
	mine := map[string]bool{
		serviceType: true, strings.ToLower(r.instance + "." + serviceType): true, strings.ToLower(r.host): true,
	}
	n := int(binary.BigEndian.Uint16(b[4:]))
	for p := 12; n > 0; n-- {
		name, next, ok := readName(b, p)
		if !ok || next+4 > len(b) {
			return false
		}
		if mine[strings.ToLower(name)] {
			return true
		}
		p = next + 4
	}
	return false
}

func readName(b []byte, p int) (string, int, bool) {
	var labels []string
	end := -1
	for hops := 0; hops < 64; hops++ {
		if p >= len(b) {
			return "", 0, false
		}
		n := int(b[p])
		switch {
		case n == 0:
			if end < 0 {
				end = p + 1
			}
			return strings.Join(labels, "."), end, true
		case n&0xC0 == 0xC0:
			if p+1 >= len(b) {
				return "", 0, false
			}
			if end < 0 {
				end = p + 2
			}
			p = (n&0x3F)<<8 | int(b[p+1])
		case n > 63 || p+1+n > len(b):
			return "", 0, false
		default:
			labels = append(labels, string(b[p+1:p+1+n]))
			p += 1 + n
		}
	}
	return "", 0, false
}
