package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"math/big"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// 선반에 올릴 수 있는 것의 종류
const (
	KindWeb  = "web"  // 폴더, HTML, zip으로 된 웹앱
	KindLive = "live" // PC에서 돌고 있는 개발 서버
	KindIPA  = "ipa"  // iOS 앱 파일
	KindFile = "file" // 그 밖의 파일 (apk, exe 등)
)

type App struct {
	ID      string    `json:"id"`
	Name    string    `json:"name"`
	Kind    string    `json:"kind"`
	Path    string    `json:"path,omitempty"`  // 웹앱 폴더 또는 파일의 전체 경로
	Index   string    `json:"index,omitempty"` // 웹앱의 시작 파일 이름
	Single  bool      `json:"single,omitempty"`
	URL     string    `json:"url,omitempty"` // 개발 서버 주소
	Managed bool      `json:"managed,omitempty"`
	Port    int       `json:"port,omitempty"`
	Icon    string    `json:"icon,omitempty"`
	Size    int64     `json:"size,omitempty"`
	Added   time.Time `json:"added"`
	IPA     *IPAInfo  `json:"ipa,omitempty"`
}

type Config struct {
	ID     string `json:"id"` // 이 PC를 가리키는 이름표. 주소가 바뀌어도 iPhone 앱이 알아본다
	Secret string `json:"secret"`
	PIN    string `json:"pin"`
	Port   int    `json:"port"`
	HTTPS  bool   `json:"https"`
	IP     string `json:"ip,omitempty"` // 사용자가 직접 고른 주소. 비어 있으면 자동
	Apps   []*App `json:"apps"`
}

type Store struct {
	mu  sync.RWMutex
	dir string
	cfg Config
}

var errNoApp = errors.New("선반에 없는 앱입니다")

func openStore(dir string) (*Store, error) {
	for _, d := range []string{dir, filepath.Join(dir, "library"), filepath.Join(dir, "icons")} {
		if err := os.MkdirAll(d, 0o700); err != nil {
			return nil, err
		}
	}
	s := &Store{dir: dir}
	b, err := os.ReadFile(s.file())
	switch {
	case err == nil:
		if err := json.Unmarshal(b, &s.cfg); err != nil {
			// 설정이 깨졌으면 버리지 않고 옆에 남겨 둔 뒤 새로 시작한다
			_ = os.Rename(s.file(), s.file()+".broken")
			s.cfg = Config{}
		}
	case !errors.Is(err, fs.ErrNotExist):
		return nil, err
	}
	if s.cfg.Secret == "" {
		s.cfg.Secret = randToken(32)
	}
	if len(s.cfg.ID) < 8 {
		s.cfg.ID = randID()
	}
	if s.cfg.PIN == "" {
		s.cfg.PIN = randPIN()
	}
	if s.cfg.Port == 0 {
		s.cfg.Port = 8787
	}
	return s, s.save()
}

func (s *Store) file() string { return filepath.Join(s.dir, "config.json") }

// save 는 mu를 잡은 상태(또는 시작 시점)에서 부른다
func (s *Store) save() error {
	b, err := json.MarshalIndent(&s.cfg, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.file() + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.file())
}

func (s *Store) update(f func(c *Config) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := f(&s.cfg); err != nil {
		return err
	}
	return s.save()
}

// snapshot 은 안전하게 읽을 수 있는 복사본을 돌려준다
func (s *Store) snapshot() Config {
	s.mu.RLock()
	defer s.mu.RUnlock()
	c := s.cfg
	c.Apps = make([]*App, len(s.cfg.Apps))
	for i, a := range s.cfg.Apps {
		cp := *a
		c.Apps[i] = &cp
	}
	return c
}

func (s *Store) app(id string) (*App, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, a := range s.cfg.Apps {
		if a.ID == id {
			cp := *a
			return &cp, nil
		}
	}
	return nil, errNoApp
}

func (s *Store) libraryDir(id string) string { return filepath.Join(s.dir, "library", id) }
func (s *Store) iconPath(name string) string {
	return filepath.Join(s.dir, "icons", filepath.Base(name))
}

// sign 은 목적(label)마다 다른 서명값을 만든다
func (c *Config) sign(label string) string {
	m := hmac.New(sha256.New, []byte(c.Secret))
	m.Write([]byte(label))
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

// 접속 코드를 새로 만들면 아래 값들이 모두 바뀌어 기존 기기의 연결이 풀린다
func (c *Config) joinToken() string         { return c.sign("join|" + c.PIN)[:22] }
func (c *Config) sessionToken() string      { return c.sign("session|" + c.PIN) }
func (c *Config) ipaToken(id string) string { return c.sign("ipa|" + c.PIN + "|" + id)[:22] }
func same(a, b string) bool                 { return hmac.Equal([]byte(a), []byte(b)) }

func randToken(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

func randID() string {
	b := make([]byte, 6)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}

func randPIN() string {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		panic(err)
	}
	return fmt.Sprintf("%06d", n.Int64())
}
