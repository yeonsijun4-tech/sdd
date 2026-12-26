package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/tls"
	"embed"
	"encoding/hex"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed ui
var uiFS embed.FS

const sessionCookie = "appshelf"

// Shelf 는 iPhone 쪽(같은 Wi-Fi)에서 접속하는 서버 전체를 맡는다.
//
// 선반 목록은 8787 포트에서, 웹앱은 앱마다 다른 포트에서 연다. 앱마다 주소가 달라야
// "/assets/..." 같은 절대 경로가 그대로 동작하고, 앱끼리 저장 데이터가 섞이지 않는다.
type Shelf struct {
	store *Store
	certs *Certs

	mu      sync.Mutex
	servers map[string]*http.Server // 앱 ID → 서버. "" 는 선반 목록
	devices map[string]*Device
	fails   map[string]*failCount
	beacon  *Beacon
}

type Device struct {
	IP    string    `json:"ip"`
	Label string    `json:"label"`
	Last  time.Time `json:"last"`
}

type failCount struct {
	n     int
	until time.Time
}

func init() {
	// 윈도우는 레지스트리에서 MIME을 읽어서 .js가 text/plain이 되는 PC가 있다. 직접 정해 둔다.
	for ext, t := range map[string]string{
		".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
		".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json",
		".map": "application/json", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json",
		".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
		".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2",
		".ttf": "font/ttf", ".otf": "font/otf", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav",
		".ogg": "audio/ogg", ".mp4": "video/mp4", ".webm": "video/webm", ".txt": "text/plain; charset=utf-8",
		".data": "application/octet-stream", ".pck": "application/octet-stream",
	} {
		_ = mime.AddExtensionType(ext, t)
	}
}

func newShelf(st *Store, c *Certs) *Shelf {
	return &Shelf{store: st, certs: c, servers: map[string]*http.Server{}, devices: map[string]*Device{}, fails: map[string]*failCount{}}
}

// Start 는 선반과 올려 둔 웹앱을 모두 연다
func (s *Shelf) Start() error {
	cfg := s.store.snapshot()
	port, err := s.listen("", cfg.Port, s.guard(s.shelfMux()))
	if err != nil {
		return err
	}
	if err := s.store.update(func(c *Config) error { c.Port = port; return nil }); err != nil {
		return err
	}
	for _, a := range cfg.Apps {
		if err := s.open(a.ID); err != nil {
			log.Printf("open %s: %v", a.Name, err)
		}
	}
	return nil
}

// open 은 웹앱 하나를 자기 포트에서 연다. 다른 종류는 선반 목록에서 바로 내려받으므로 할 일이 없다.
func (s *Shelf) open(id string) error {
	a, err := s.store.app(id)
	if err != nil {
		return err
	}
	if a.Kind != KindWeb && a.Kind != KindLive {
		return nil
	}
	want := a.Port
	if want == 0 {
		want = s.freePort()
	}
	var h http.Handler
	if a.Kind == KindLive {
		h, err = liveHandler(a)
	} else {
		h = webHandler(a)
	}
	if err != nil {
		return err
	}
	port, err := s.listen(id, want, s.guard(h))
	if err != nil {
		return err
	}
	return s.store.update(func(c *Config) error {
		for _, x := range c.Apps {
			if x.ID == id {
				x.Port = port
			}
		}
		return nil
	})
}

func (s *Shelf) freePort() int {
	cfg := s.store.snapshot()
	used := map[int]bool{cfg.Port: true}
	for _, a := range cfg.Apps {
		used[a.Port] = true
	}
	p := cfg.Port + 14
	for used[p] {
		p++
	}
	return p
}

func (s *Shelf) listen(id string, port int, h http.Handler) (int, error) {
	var l net.Listener
	var err error
	for i := 0; i < 40; i++ {
		if l, err = net.Listen("tcp4", ":"+strconv.Itoa(port+i)); err == nil {
			port += i
			break
		}
	}
	if err != nil {
		return 0, userError("사용할 수 있는 포트를 찾지 못했습니다.")
	}
	srv := &http.Server{Handler: h, ReadHeaderTimeout: 20 * time.Second, IdleTimeout: 90 * time.Second, ErrorLog: log.New(io.Discard, "", 0)}
	d := newDualListener(l, func() *tls.Config {
		if !s.store.snapshot().HTTPS {
			return nil
		}
		return s.certs.conf
	})
	s.mu.Lock()
	s.servers[id] = srv
	s.mu.Unlock()
	go func() {
		if err := srv.Serve(d); err != nil && !errors.Is(err, http.ErrServerClosed) && !errors.Is(err, net.ErrClosed) {
			log.Printf("serve %s: %v", id, err)
		}
	}()
	return port, nil
}

func (s *Shelf) close(id string) {
	s.mu.Lock()
	srv := s.servers[id]
	delete(s.servers, id)
	s.mu.Unlock()
	if srv != nil {
		srv.Close()
	}
}

func (s *Shelf) Stop() {
	if s.beacon != nil {
		s.beacon.Stop()
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, srv := range s.servers {
		ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
		_ = srv.Shutdown(ctx)
		cancel()
		srv.Close()
	}
}

// ---------- 접속 확인 ----------

// guard 는 접속 코드를 확인한 기기만 들여보낸다. 선반과 모든 앱 포트에 똑같이 걸린다.
func (s *Shelf) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cfg := s.store.snapshot()
		switch {
		case r.URL.Path == "/__shelf/ping":
			// 보안 연결을 쓸 수 있는지 확인하는 용도. 아무 정보도 주지 않는다.
			w.Header().Set("Access-Control-Allow-Origin", "*")
			w.WriteHeader(http.StatusNoContent)
			return
		case r.URL.Path == "/__shelf/prove":
			// PC 주소가 바뀌었을 때 iPhone 앱이 진짜 그 PC인지 확인하는 용도.
			// 연결 정보를 보내기 전에, 이 PC도 같은 값을 알고 있다는 것만 증명한다.
			n := r.URL.Query().Get("nonce")
			if len(n) < 16 || len(n) > 128 {
				http.Error(w, "bad nonce", http.StatusBadRequest)
				return
			}
			m := hmac.New(sha256.New, []byte(cfg.sessionToken()))
			m.Write([]byte("prove|" + n))
			writeJSON(w, map[string]string{"proof": hex.EncodeToString(m.Sum(nil))})
			return
		case r.URL.Path == "/__shelf/pin" && r.Method == http.MethodPost:
			s.checkPIN(w, r, &cfg)
			return
		case r.URL.Path == "/__shelf/base.css" || r.URL.Path == "/__shelf/icon.png":
			serveUI(w, path.Base(r.URL.Path))
			return
		case r.URL.Path == "/appshelf.cer":
			s.rootCert(w, r) // 공개 인증서라 숨길 내용이 없다
			return
		case strings.HasPrefix(r.URL.Path, "/j/") || strings.HasPrefix(r.URL.Path, "/__ipa/"):
			// 주소 자체에 서명이 들어 있으므로 각 핸들러가 확인한다
			next.ServeHTTP(w, r)
			return
		}
		if c, err := r.Cookie(sessionCookie); err == nil && same(c.Value, cfg.sessionToken()) {
			s.seen(r)
			next.ServeHTTP(w, r)
			return
		}
		if r.Method == http.MethodGet && strings.Contains(r.Header.Get("Accept"), "text/html") {
			s.pinPage(w, r.URL.RequestURI(), "")
			return
		}
		http.Error(w, "접속 코드가 필요합니다", http.StatusUnauthorized)
	})
}

func (s *Shelf) signIn(w http.ResponseWriter, cfg *Config) {
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: cfg.sessionToken(), Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode, MaxAge: 180 * 24 * 3600})
}

func (s *Shelf) checkPIN(w http.ResponseWriter, r *http.Request, cfg *Config) {
	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	to := localPath(r.PostFormValue("to"))
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	s.mu.Lock()
	f := s.fails[ip]
	if f == nil {
		f = &failCount{}
		s.fails[ip] = f
	}
	wait := time.Until(f.until)
	if wait > 0 {
		s.mu.Unlock()
		s.refuse(w, r, to, fmt.Sprintf("여러 번 틀려서 잠시 막혔습니다. %d초 뒤에 다시 입력해 주세요.", int(wait.Seconds())+1))
		return
	}
	pin := strings.Map(func(c rune) rune {
		if c >= '0' && c <= '9' {
			return c
		}
		return -1
	}, r.PostFormValue("pin"))
	ok := same(pin, cfg.PIN)
	if ok {
		delete(s.fails, ip)
	} else if f.n++; f.n >= 5 {
		f.n, f.until = 0, time.Now().Add(time.Minute)
	}
	s.mu.Unlock()
	if !ok {
		s.refuse(w, r, to, "코드가 맞지 않습니다. PC 창에 보이는 숫자 6자리를 확인해 주세요.")
		return
	}
	s.signIn(w, cfg)
	if wantsJSON(r) {
		writeJSON(w, map[string]any{"ok": true, "id": cfg.ID})
		return
	}
	http.Redirect(w, r, to, http.StatusSeeOther)
}

// wantsJSON 은 iPhone 앱에서 온 요청인지 알려 준다. 브라우저에는 화면을, 앱에는 JSON을 준다.
func wantsJSON(r *http.Request) bool {
	return strings.HasPrefix(r.Header.Get("Accept"), "application/json")
}

func (s *Shelf) refuse(w http.ResponseWriter, r *http.Request, to, msg string) {
	if !wantsJSON(r) {
		s.pinPage(w, to, msg)
		return
	}
	noStore(w)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusUnauthorized)
	_ = json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": msg})
}

// localPath 는 로그인 뒤 돌아갈 곳이 같은 서버 안인지 확인한다
func localPath(p string) string {
	if !strings.HasPrefix(p, "/") || strings.HasPrefix(p, "//") || strings.ContainsAny(p, "\\\r\n") {
		return "/"
	}
	return p
}

func (s *Shelf) pinPage(w http.ResponseWriter, to, msg string) {
	b, _ := uiFS.ReadFile("ui/pin.html")
	esc := func(v string) string {
		var sb strings.Builder
		_ = xml.EscapeText(&sb, []byte(v))
		return sb.String()
	}
	out := strings.NewReplacer("{{to}}", esc(localPath(to)), "{{msg}}", esc(msg)).Replace(string(b))
	noStore(w)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusUnauthorized)
	_, _ = io.WriteString(w, out)
}

func (s *Shelf) seen(r *http.Request) {
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	ua := r.UserAgent()
	label := "알 수 없는 기기"
	switch {
	case strings.Contains(ua, "AppShelf-iOS"):
		label = "iPhone 앱"
	case strings.Contains(ua, "iPhone"):
		label = "iPhone"
	case strings.Contains(ua, "iPad"):
		label = "iPad"
	case strings.Contains(ua, "Macintosh"):
		label = "iPad 또는 Mac" // iPadOS Safari는 자신을 Mac이라고 소개한다
	case strings.Contains(ua, "Android"):
		label = "Android"
	case strings.Contains(ua, "Windows"):
		label = "Windows PC"
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if d := s.devices[ip]; d != nil {
		d.Last = time.Now()
		if label != "알 수 없는 기기" {
			d.Label = label
		}
		return
	}
	s.devices[ip] = &Device{IP: ip, Label: label, Last: time.Now()}
}

func (s *Shelf) deviceList() []Device {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []Device{}
	for _, d := range s.devices {
		if time.Since(d.Last) < 30*time.Minute {
			out = append(out, *d)
		}
	}
	sort.Slice(out, func(a, b int) bool { return out[a].Last.After(out[b].Last) })
	return out
}

// ---------- 선반 목록 (iPhone 화면) ----------

func (s *Shelf) shelfMux() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) { serveUI(w, "phone.html") })
	m.HandleFunc("GET /secure", func(w http.ResponseWriter, r *http.Request) { serveUI(w, "secure.html") })
	m.HandleFunc("GET /j/{token}", s.join)
	m.HandleFunc("GET /j/{token}/{id}", s.join)
	m.HandleFunc("GET /apps.json", s.appsJSON)
	m.HandleFunc("GET /icon/{id}", s.icon)
	m.HandleFunc("GET /file/{id}", s.file)
	m.HandleFunc("GET /__ipa/{id}/{token}/{what}", s.ipaFile)
	return m
}

func noStore(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
}

func serveUI(w http.ResponseWriter, name string) {
	b, err := uiFS.ReadFile("ui/" + name)
	if err != nil {
		http.Error(w, "not found", 404)
		return
	}
	noStore(w)
	w.Header().Set("Content-Type", mime.TypeByExtension(path.Ext(name)))
	_, _ = w.Write(b)
}

func writeJSON(w http.ResponseWriter, v any) {
	noStore(w)
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

func hostOnly(r *http.Request) string {
	h, _, err := net.SplitHostPort(r.Host)
	if err != nil {
		return r.Host
	}
	return h
}

func scheme(r *http.Request) string {
	if r.TLS != nil {
		return "https"
	}
	return "http"
}

// join 은 QR 코드가 가리키는 주소. 기기를 등록하고 선반이나 해당 앱으로 보낸다.
func (s *Shelf) join(w http.ResponseWriter, r *http.Request) {
	cfg := s.store.snapshot()
	noStore(w)
	if !same(r.PathValue("token"), cfg.joinToken()) {
		s.refuse(w, r, "/", "이 QR 코드는 더 이상 쓸 수 없습니다. PC 창의 새 QR 코드를 찍거나 코드를 입력해 주세요.")
		return
	}
	s.signIn(w, &cfg)
	s.seen(r)
	if wantsJSON(r) {
		writeJSON(w, map[string]any{"ok": true, "id": cfg.ID})
		return
	}
	to := "/"
	if a, err := s.store.app(r.PathValue("id")); err == nil {
		if a.Port != 0 {
			to = fmt.Sprintf("%s://%s:%d/", scheme(r), hostOnly(r), a.Port)
		} else {
			to = "/#" + a.ID
		}
	}
	http.Redirect(w, r, to, http.StatusSeeOther)
}

type phoneApp struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Kind    string `json:"kind"`
	Icon    string `json:"icon,omitempty"`
	Href    string `json:"href,omitempty"`
	Detail  string `json:"detail"`
	Problem string `json:"problem,omitempty"`
	File    string `json:"file,omitempty"` // 바로 설치할 수 없는 .ipa도 파일로는 받을 수 있다
}

func (s *Shelf) appsJSON(w http.ResponseWriter, r *http.Request) {
	cfg := s.store.snapshot()
	host, _ := os.Hostname()
	list := []phoneApp{}
	for i := len(cfg.Apps) - 1; i >= 0; i-- {
		a := cfg.Apps[i]
		p := phoneApp{ID: a.ID, Name: a.Name, Kind: a.Kind}
		if a.Icon != "" {
			p.Icon = "/icon/" + a.ID
		}
		switch a.Kind {
		case KindWeb, KindLive:
			p.Href = fmt.Sprintf("%s://%s:%d/", scheme(r), hostOnly(r), a.Port)
			p.Detail = "웹앱"
			if a.Kind == KindLive {
				p.Detail = "개발 서버"
			}
		case KindIPA:
			p.Detail = strings.TrimSpace("iOS 앱 " + a.IPA.Version)
			p.Problem = a.IPA.problem()
			p.File = "/file/" + a.ID
			if r.TLS != nil {
				p.Href = "itms-services://?action=download-manifest&url=" + url.QueryEscape(
					fmt.Sprintf("https://%s/__ipa/%s/%s/manifest.plist", r.Host, a.ID, cfg.ipaToken(a.ID)))
			}
		case KindFile:
			p.Href = "/file/" + a.ID
			p.Detail = humanSize(a.Size)
			if strings.EqualFold(filepath.Ext(a.Path), ".apk") {
				p.Detail = "Android 앱, " + p.Detail
			}
		}
		if missing(a) {
			p.Problem, p.File = "PC에서 원본이 옮겨졌거나 지워졌습니다.", ""
		}
		list = append(list, p)
	}
	writeJSON(w, map[string]any{"id": cfg.ID, "pc": host, "https": cfg.HTTPS, "secure": r.TLS != nil, "apps": list})
}

func humanSize(n int64) string {
	switch {
	case n >= 1<<30:
		return fmt.Sprintf("%.1f GB", float64(n)/(1<<30))
	case n >= 1<<20:
		return fmt.Sprintf("%.1f MB", float64(n)/(1<<20))
	case n >= 1<<10:
		return fmt.Sprintf("%d KB", n>>10)
	}
	return fmt.Sprintf("%d B", n)
}

func (s *Shelf) icon(w http.ResponseWriter, r *http.Request) {
	serveIcon(w, r, s.store, r.PathValue("id"))
}

func serveIcon(w http.ResponseWriter, r *http.Request, st *Store, id string) {
	a, err := st.app(id)
	if err != nil || a.Icon == "" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "private, max-age=300")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeFile(w, r, st.iconPath(a.Icon))
}

func attachment(w http.ResponseWriter, name string) {
	w.Header().Set("Content-Disposition", "attachment; filename*=UTF-8''"+strings.ReplaceAll(url.QueryEscape(name), "+", "%20"))
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("X-Content-Type-Options", "nosniff")
}

func (s *Shelf) file(w http.ResponseWriter, r *http.Request) {
	a, err := s.store.app(r.PathValue("id"))
	if err != nil || (a.Kind != KindFile && a.Kind != KindIPA) || missing(a) {
		http.Error(w, "파일이 없습니다", http.StatusNotFound)
		return
	}
	attachment(w, filepath.Base(a.Path))
	http.ServeFile(w, r, a.Path)
}

func (s *Shelf) rootCert(w http.ResponseWriter, r *http.Request) {
	noStore(w)
	w.Header().Set("Content-Type", "application/x-x509-ca-cert")
	w.Header().Set("Content-Disposition", `attachment; filename="AppShelf.cer"`)
	_, _ = w.Write(s.certs.ca.Raw)
}

// ipaFile 은 iOS 설치 과정에서 쓰인다. 설치는 Safari가 아니라 시스템이 내려받아
// 쿠키가 없으므로, 주소에 들어 있는 서명으로 확인한다.
func (s *Shelf) ipaFile(w http.ResponseWriter, r *http.Request) {
	cfg := s.store.snapshot()
	id := r.PathValue("id")
	a, err := s.store.app(id)
	if err != nil || a.Kind != KindIPA || !same(r.PathValue("token"), cfg.ipaToken(id)) {
		http.NotFound(w, r)
		return
	}
	base := fmt.Sprintf("https://%s/__ipa/%s/%s/", r.Host, id, cfg.ipaToken(id))
	switch r.PathValue("what") {
	case "manifest.plist":
		noStore(w)
		w.Header().Set("Content-Type", "text/xml; charset=utf-8")
		_, _ = io.WriteString(w, ipaManifest(a, base))
	case "app.ipa":
		w.Header().Set("Content-Type", "application/octet-stream")
		http.ServeFile(w, r, a.Path)
	case "icon.png":
		serveIcon(w, r, s.store, id)
	default:
		http.NotFound(w, r)
	}
}

func ipaManifest(a *App, base string) string {
	esc := func(v string) string {
		var sb strings.Builder
		_ = xml.EscapeText(&sb, []byte(v))
		return sb.String()
	}
	asset := func(kind, u string) string {
		return "<dict><key>kind</key><string>" + kind + "</string><key>url</key><string>" + esc(u) + "</string></dict>"
	}
	assets := asset("software-package", base+"app.ipa")
	if a.Icon != "" {
		assets += asset("display-image", base+"icon.png")
	}
	return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>items</key><array><dict>
<key>assets</key><array>` + assets + `</array>
<key>metadata</key><dict>
<key>bundle-identifier</key><string>` + esc(a.IPA.BundleID) + `</string>
<key>bundle-version</key><string>` + esc(a.IPA.Version) + `</string>
<key>kind</key><string>software</string>
<key>title</key><string>` + esc(a.Name) + `</string>
</dict></dict></array></dict></plist>
`
}

// ---------- 웹앱 ----------

func webHandler(a *App) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		// 개발 중에 계속 바뀌는 파일이므로 매번 새로 확인하게 한다
		w.Header().Set("Cache-Control", "no-cache")
		dir := a.Path
		if a.Single {
			dir = filepath.Dir(a.Path)
		}
		// 요청마다 새로 열어야 빌드 도구가 폴더를 지우고 다시 만들 수 있다.
		// os.Root 라서 심볼릭 링크로도 폴더 밖 파일은 열리지 않는다.
		root, err := os.OpenRoot(dir)
		if err != nil {
			msgPage(w, http.StatusNotFound, "원본을 찾을 수 없습니다", "PC에서 폴더가 옮겨졌거나 지워졌습니다. PC 창에서 다시 올려 주세요.")
			return
		}
		defer root.Close()
		p := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		wantsPage := strings.Contains(r.Header.Get("Accept"), "text/html")
		if a.Single {
			if p == "" || p == a.Index || (wantsPage && path.Ext(p) == "") {
				sendFile(w, r, root, a.Index)
				return
			}
			http.NotFound(w, r)
			return
		}
		if hidden(p) {
			http.NotFound(w, r)
			return
		}
		if p == "" {
			sendFile(w, r, root, a.Index)
			return
		}
		st, err := root.Stat(filepath.FromSlash(p))
		if err == nil && st.IsDir() {
			if !strings.HasSuffix(r.URL.Path, "/") {
				u := *r.URL
				u.Path = "/" + p + "/"
				http.Redirect(w, r, u.RequestURI(), http.StatusFound)
				return
			}
			p = path.Join(p, "index.html")
			_, err = root.Stat(filepath.FromSlash(p))
		} else if err != nil && path.Ext(p) == "" {
			if _, e := root.Stat(filepath.FromSlash(p + ".html")); e == nil { // Next.js 정적 내보내기 등
				p, err = p+".html", nil
			}
		}
		if err != nil {
			// 앱 안에서 만든 주소(/settings 등)를 새로고침한 경우 시작 파일을 돌려준다
			if wantsPage && (path.Ext(p) == "" || strings.HasSuffix(p, "/index.html")) {
				sendFile(w, r, root, a.Index)
				return
			}
			http.NotFound(w, r)
			return
		}
		sendFile(w, r, root, p)
	})
}

// hidden 은 .env, .git 같은 숨김 파일을 걸러 낸다
func hidden(p string) bool {
	if strings.Contains(p, `\`) { // 윈도우에서는 \ 도 폴더 구분자라서 검사를 피해 갈 수 있다
		return true
	}
	for _, part := range strings.Split(p, "/") {
		if strings.HasPrefix(part, ".") && part != ".well-known" || strings.Contains(part, ":") {
			return true
		}
	}
	return false
}

func sendFile(w http.ResponseWriter, r *http.Request, root *os.Root, p string) {
	f, err := root.Open(filepath.FromSlash(p))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || st.IsDir() {
		http.NotFound(w, r)
		return
	}
	name := p
	// Unity 등이 미리 압축해 둔 파일(.js.br, .wasm.gz)은 압축 방식을 알려 줘야 한다
	enc := map[string]string{".br": "br", ".gz": "gzip"}[strings.ToLower(path.Ext(p))]
	if enc != "" {
		inner := strings.TrimSuffix(p, path.Ext(p))
		switch strings.ToLower(path.Ext(inner)) {
		case ".js", ".wasm", ".data", ".json", ".css", ".html":
			w.Header().Set("Content-Encoding", enc)
			name = inner
		}
	}
	if t := mime.TypeByExtension(strings.ToLower(path.Ext(name))); t != "" {
		w.Header().Set("Content-Type", t)
	}
	http.ServeContent(w, r, path.Base(name), st.ModTime(), f)
}

var liveTransport = &http.Transport{
	Proxy:                 nil,
	DialContext:           (&net.Dialer{Timeout: 3 * time.Second}).DialContext,
	ResponseHeaderTimeout: 60 * time.Second,
	MaxIdleConnsPerHost:   32,
	TLSClientConfig:       &tls.Config{InsecureSkipVerify: true}, // 이 PC(localhost)의 자체 서명 개발 서버에만 연결한다
}

func liveHandler(a *App) (http.Handler, error) {
	target, err := url.Parse(a.URL)
	if err != nil {
		return nil, err
	}
	return &httputil.ReverseProxy{
		Transport: liveTransport,
		ErrorLog:  log.New(io.Discard, "", 0),
		Rewrite: func(p *httputil.ProxyRequest) {
			p.SetURL(target)
			// 개발 서버가 외부 주소를 거부하지 않도록 localhost에서 온 것처럼 보낸다
			p.Out.Host = target.Host
			if p.In.Header.Get("Origin") != "" {
				p.Out.Header.Set("Origin", target.Scheme+"://"+target.Host)
			}
			p.Out.Header.Del("Referer")
			// 선반 접속용 쿠키는 앱에 넘기지 않는다
			cs := p.In.Cookies()
			p.Out.Header.Del("Cookie")
			for _, c := range cs {
				if c.Name != sessionCookie {
					p.Out.AddCookie(c)
				}
			}
		},
		ModifyResponse: func(res *http.Response) error {
			if l, err := url.Parse(res.Header.Get("Location")); err == nil && l.Host == target.Host {
				l.Scheme, l.Host = "", ""
				res.Header.Set("Location", l.String())
			}
			return nil
		},
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			msgPage(w, http.StatusBadGateway, "개발 서버가 응답하지 않습니다", a.URL+" 에서 서버가 켜져 있는지 PC에서 확인한 뒤 새로고침해 주세요.")
		},
	}, nil
}

func msgPage(w http.ResponseWriter, code int, title, msg string) {
	b, _ := uiFS.ReadFile("ui/message.html")
	esc := func(v string) string {
		var sb strings.Builder
		_ = xml.EscapeText(&sb, []byte(v))
		return sb.String()
	}
	noStore(w)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(code)
	_, _ = io.WriteString(w, strings.NewReplacer("{{title}}", esc(title), "{{msg}}", esc(msg)).Replace(string(b)))
}
