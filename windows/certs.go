package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"net"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Certs 는 보안 연결(HTTPS)에 쓰는 인증서를 이 PC 안에서 만든다.
//
// iPhone이 신뢰하게 될 루트 인증서에는 사용 범위 제한(name constraints)을 넣어서,
// 사설 IP 주소와 .local 이름에만 쓸 수 있게 했다. 키가 새어 나가더라도
// 일반 웹사이트를 흉내 내는 데는 쓸 수 없다.
type Certs struct {
	mu     sync.Mutex
	dir    string
	ca     *x509.Certificate
	key    *ecdsa.PrivateKey
	leaves map[string]*tls.Certificate
	conf   *tls.Config
}

var privateRanges = []string{
	"10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16", "100.64.0.0/10", "127.0.0.0/8",
}

func openCerts(dir string) (*Certs, error) {
	c := &Certs{dir: dir, leaves: map[string]*tls.Certificate{}}
	c.conf = c.tlsConfig()
	if err := c.load(); err == nil {
		return c, nil
	}
	return c, c.generate()
}

func (c *Certs) certFile() string { return filepath.Join(c.dir, "root.crt") }
func (c *Certs) keyFile() string  { return filepath.Join(c.dir, "root.key") }

func (c *Certs) load() error {
	cb, err := os.ReadFile(c.certFile())
	if err != nil {
		return err
	}
	kb, err := os.ReadFile(c.keyFile())
	if err != nil {
		return err
	}
	cp, _ := pem.Decode(cb)
	kp, _ := pem.Decode(kb)
	if cp == nil || kp == nil {
		return errors.New("bad pem")
	}
	if c.ca, err = x509.ParseCertificate(cp.Bytes); err != nil {
		return err
	}
	if c.key, err = x509.ParseECPrivateKey(kp.Bytes); err != nil {
		return err
	}
	if time.Now().After(c.ca.NotAfter.AddDate(0, 0, -30)) {
		return errors.New("expiring")
	}
	return nil
}

func (c *Certs) generate() error {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return err
	}
	host, _ := os.Hostname()
	var ranges []*net.IPNet
	for _, r := range privateRanges {
		_, n, err := net.ParseCIDR(r)
		if err != nil {
			return err
		}
		ranges = append(ranges, n)
	}
	t := &x509.Certificate{
		SerialNumber:          serial(),
		Subject:               pkix.Name{CommonName: strings.TrimSpace("AppShelf " + host), Organization: []string{"AppShelf"}},
		NotBefore:             time.Now().Add(-24 * time.Hour),
		NotAfter:              time.Now().AddDate(5, 0, 0),
		IsCA:                  true,
		BasicConstraintsValid: true,
		MaxPathLenZero:        true,
		KeyUsage:              x509.KeyUsageCertSign | x509.KeyUsageCRLSign,
		PermittedDNSDomains:   []string{"local"},
		PermittedIPRanges:     ranges,
	}
	der, err := x509.CreateCertificate(rand.Reader, t, t, &key.PublicKey, key)
	if err != nil {
		return err
	}
	kb, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		return err
	}
	if err := os.WriteFile(c.keyFile(), pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: kb}), 0o600); err != nil {
		return err
	}
	if err := os.WriteFile(c.certFile(), pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), 0o600); err != nil {
		return err
	}
	c.key = key
	c.ca, err = x509.ParseCertificate(der)
	return err
}

func (c *Certs) fingerprint() string {
	h := sha256.Sum256(c.ca.Raw)
	return strings.ToUpper(strings.ReplaceAll(fmt.Sprintf("% x", h[:6]), " ", ":"))
}

// tlsConfig 는 접속이 들어온 주소에 맞는 인증서를 그때그때 만들어 준다.
// (IP 주소로 접속하면 SNI가 오지 않으므로 소켓의 로컬 주소를 쓴다)
func (c *Certs) tlsConfig() *tls.Config {
	return &tls.Config{
		MinVersion: tls.VersionTLS12,
		NextProtos: []string{"http/1.1"},
		GetCertificate: func(h *tls.ClientHelloInfo) (*tls.Certificate, error) {
			ip, _, err := net.SplitHostPort(h.Conn.LocalAddr().String())
			if err != nil {
				return nil, err
			}
			return c.leaf(ip)
		},
	}
}

func (c *Certs) leaf(ip string) (*tls.Certificate, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if l := c.leaves[ip]; l != nil && time.Now().Before(l.Leaf.NotAfter.AddDate(0, 0, -7)) {
		return l, nil
	}
	addr := net.ParseIP(ip)
	if addr == nil {
		return nil, fmt.Errorf("bad ip %q", ip)
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	t := &x509.Certificate{
		SerialNumber: serial(),
		// 이름에 IP를 넣으면 일부 구현이 도메인으로 보고 .local 제한에 걸린다고 판단한다
		Subject:               pkix.Name{CommonName: "AppShelf on this PC"},
		NotBefore:             time.Now().Add(-24 * time.Hour),
		NotAfter:              time.Now().AddDate(0, 0, 390),
		KeyUsage:              x509.KeyUsageDigitalSignature,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
		IPAddresses:           []net.IP{addr},
	}
	der, err := x509.CreateCertificate(rand.Reader, t, c.ca, &key.PublicKey, c.key)
	if err != nil {
		return nil, err
	}
	leaf, err := x509.ParseCertificate(der)
	if err != nil {
		return nil, err
	}
	l := &tls.Certificate{Certificate: [][]byte{der, c.ca.Raw}, PrivateKey: key, Leaf: leaf}
	c.leaves[ip] = l
	return l, nil
}

func serial() *big.Int {
	n, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 120))
	if err != nil {
		panic(err)
	}
	return n
}

// usableForTLS 는 이 주소가 인증서의 사용 범위 안에 있는지 알려 준다.
// 학교나 회사처럼 PC에 공인 IP를 주는 곳에서는 보안 연결을 쓸 수 없다.
func usableForTLS(ip net.IP) bool {
	for _, r := range privateRanges {
		if _, n, err := net.ParseCIDR(r); err == nil && n.Contains(ip) {
			return true
		}
	}
	return false
}
