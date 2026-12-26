package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	qrcode "github.com/skip2/go-qrcode"
)

// Platform 은 윈도우 기능(파일 고르기 창 등)을 서버 코드에서 떼어 놓기 위한 것
type Platform interface {
	Pick(folder bool) ([]string, error) // 취소하면 빈 목록
	OpenURL(u string) error
	Reveal(p string) error
	OpenFirewall() error
}

// Admin 은 PC 창에 보이는 화면을 맡는다. 127.0.0.1에서만 열리고 토큰이 있어야 한다.
type Admin struct {
	shelf *Shelf
	os    Platform
	token string
	addr  string
}

func (a *Admin) Start() (string, error) {
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return "", err
	}
	a.token = randToken(24)
	a.addr = l.Addr().String()
	m := http.NewServeMux()
	m.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) { serveUI(w, "desktop.html") })
	m.HandleFunc("GET /suit.woff2", func(w http.ResponseWriter, r *http.Request) { serveUI(w, "suit.woff2") })
	m.HandleFunc("GET /icon/{id}", a.shelf.icon)
	m.HandleFunc("GET /api/state", a.state)
	m.HandleFunc("GET /api/link/{id}", a.link)
	m.HandleFunc("POST /api/{cmd}", a.command)
	go func() {
		if err := http.Serve(l, a.guard(m)); err != nil {
			log.Printf("admin: %v", err)
		}
	}()
	return "http://" + a.addr + "/?t=" + a.token, nil
}

func (a *Admin) guard(next http.Handler) http.Handler {
	const cookie = "appshelf-admin"
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != a.addr {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		if r.URL.Path == "/" && same(r.URL.Query().Get("t"), a.token) {
			http.SetCookie(w, &http.Cookie{Name: cookie, Value: a.token, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
			next.ServeHTTP(w, r)
			return
		}
		c, err := r.Cookie(cookie)
		if err != nil || !same(c.Value, a.token) {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		// 다른 페이지가 몰래 명령을 보내지 못하게 한다
		if r.Method != http.MethodGet && r.Header.Get("X-AppShelf") != "1" {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

type desktopApp struct {
	*App
	Detail  string `json:"detail"`
	Problem string `json:"problem,omitempty"`
	Missing bool   `json:"missing,omitempty"`
}

func (a *Admin) currentIP(cfg *Config) (string, []NetAddr) {
	addrs := localAddrs()
	for _, n := range addrs {
		if n.IP == cfg.IP {
			return cfg.IP, addrs
		}
	}
	if len(addrs) == 0 {
		return "", addrs
	}
	return addrs[0].IP, addrs
}

func (a *Admin) baseURL(cfg *Config) string {
	ip, _ := a.currentIP(cfg)
	if ip == "" {
		return ""
	}
	return fmt.Sprintf("http://%s:%d", ip, cfg.Port)
}

func (a *Admin) state(w http.ResponseWriter, r *http.Request) {
	cfg := a.shelf.store.snapshot()
	ip, addrs := a.currentIP(&cfg)
	host, _ := os.Hostname()
	apps := []desktopApp{}
	for i := len(cfg.Apps) - 1; i >= 0; i-- {
		x := cfg.Apps[i]
		d := desktopApp{App: x, Missing: missing(x)}
		switch x.Kind {
		case KindWeb:
			d.Detail = "웹앱"
			if x.Managed {
				d.Detail = "웹앱 (복사본)"
			}
		case KindLive:
			d.Detail = "개발 서버 " + x.URL
		case KindIPA:
			d.Detail = strings.TrimSpace("iOS 앱 "+x.IPA.Version) + ipaSigning(x.IPA)
			d.Problem = x.IPA.problem()
			if d.Problem == "" && !cfg.HTTPS {
				d.Problem = "iPhone에 설치하려면 왼쪽의 보안 연결을 켜 주세요."
			}
		case KindFile:
			d.Detail = "파일, " + humanSize(x.Size)
		}
		if d.Missing {
			d.Problem = "원본이 옮겨졌거나 지워졌습니다. 다시 올려 주세요."
		}
		apps = append(apps, d)
	}
	out := map[string]any{
		"pc": host, "ip": ip, "addrs": addrs, "pin": cfg.PIN, "https": cfg.HTTPS, "port": cfg.Port,
		"apps": apps, "devices": a.shelf.deviceList(), "fingerprint": a.shelf.certs.fingerprint(), "now": time.Now(),
	}
	if n := net.ParseIP(ip); n != nil && !usableForTLS(n) {
		out["httpsBlocked"] = true
	}
	if base := a.baseURL(&cfg); base != "" {
		out["url"] = strings.TrimPrefix(base, "http://")
		out["qr"] = qrSVG(base + "/j/" + cfg.joinToken())
	}
	writeJSON(w, out)
}

func ipaSigning(i *IPAInfo) string {
	switch i.Signing {
	case "adhoc":
		return fmt.Sprintf(", Ad Hoc (등록 기기 %d대)", i.Devices)
	case "development":
		return fmt.Sprintf(", 개발용 (등록 기기 %d대, 개발자 모드 필요)", i.Devices)
	case "enterprise":
		return ", 사내 배포용"
	}
	return ""
}

func (a *Admin) link(w http.ResponseWriter, r *http.Request) {
	cfg := a.shelf.store.snapshot()
	x, err := a.shelf.store.app(r.PathValue("id"))
	base := a.baseURL(&cfg)
	if err != nil || base == "" {
		http.Error(w, "네트워크에 연결되어 있지 않습니다.", http.StatusNotFound)
		return
	}
	u := base + "/j/" + cfg.joinToken() + "/" + x.ID
	writeJSON(w, map[string]any{"url": u, "qr": qrSVG(u)})
}

// qrSVG 는 QR 코드를 화면 배율과 상관없이 또렷한 SVG로 만든다
func qrSVG(text string) string {
	q, err := qrcode.New(text, qrcode.Medium)
	if err != nil {
		return ""
	}
	q.DisableBorder = true
	bm := q.Bitmap()
	n := len(bm)
	var b strings.Builder
	fmt.Fprintf(&b, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" shape-rendering="crispEdges" role="img" aria-label="접속용 QR 코드"><path fill="currentColor" d="`, n, n)
	for y, row := range bm {
		for x := 0; x < n; x++ {
			if !row[x] {
				continue
			}
			s := x
			for x < n && row[x] {
				x++
			}
			fmt.Fprintf(&b, "M%d %dh%dv1h-%dz", s, y, x-s, x-s)
		}
	}
	b.WriteString(`"/></svg>`)
	return b.String()
}

type addResult struct {
	Added []string `json:"added"`
	Notes []string `json:"notes"`
	Error string   `json:"error,omitempty"`
}

func (a *Admin) command(w http.ResponseWriter, r *http.Request) {
	cmd := r.PathValue("cmd")
	if cmd == "upload" {
		a.upload(w, r)
		return
	}
	var in struct {
		ID, Name, URL, IP string
		Folder, On        bool
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil && !errors.Is(err, io.EOF) {
		http.Error(w, "잘못된 요청입니다.", http.StatusBadRequest)
		return
	}
	st := a.shelf.store
	var res any = map[string]any{}
	var err error
	switch cmd {
	case "pick":
		var paths []string
		if paths, err = a.os.Pick(in.Folder); err == nil {
			out := &addResult{Added: []string{}}
			for _, p := range paths {
				id := newID()
				app, note, e := st.intake(p, id, false)
				out.collect(a.put(app, note, e))
			}
			res = out
		}
	case "live":
		out := &addResult{Added: []string{}}
		app, note, e := intakeURL(in.URL, newID())
		out.collect(a.put(app, note, e))
		if out.Error != "" {
			err = userError(out.Error)
		}
		res = out
	case "rename":
		name := strings.TrimSpace(in.Name)
		if name == "" {
			err = userError("이름을 입력해 주세요.")
			break
		}
		err = st.update(func(c *Config) error {
			for _, x := range c.Apps {
				if x.ID == in.ID {
					x.Name = name
					return nil
				}
			}
			return errNoApp
		})
	case "remove":
		err = a.remove(in.ID)
	case "https":
		err = st.update(func(c *Config) error { c.HTTPS = in.On; return nil })
	case "ip":
		err = st.update(func(c *Config) error { c.IP = in.IP; return nil })
	case "newcode":
		err = st.update(func(c *Config) error {
			old := c.PIN
			for c.PIN == old {
				c.PIN = randPIN()
			}
			return nil
		})
		a.shelf.mu.Lock()
		a.shelf.devices = map[string]*Device{}
		a.shelf.mu.Unlock()
	case "open":
		cfg := st.snapshot()
		var x *App
		if x, err = st.app(in.ID); err == nil {
			err = a.os.OpenURL(fmt.Sprintf("http://127.0.0.1:%d/j/%s/%s", cfg.Port, cfg.joinToken(), x.ID))
		}
	case "reveal":
		var x *App
		if x, err = st.app(in.ID); err == nil && x.Path != "" {
			err = a.os.Reveal(x.Path)
		}
	case "firewall":
		err = a.os.OpenFirewall()
	default:
		http.NotFound(w, r)
		return
	}
	if err != nil {
		var ue userError
		msg := "작업을 마치지 못했습니다: " + err.Error()
		if errors.As(err, &ue) || errors.Is(err, errNoApp) {
			msg = err.Error()
		}
		http.Error(w, msg, http.StatusUnprocessableEntity)
		return
	}
	writeJSON(w, res)
}

func (o *addResult) collect(app *App, note string, err error) {
	if err != nil {
		o.Error = err.Error()
		return
	}
	o.Added = append(o.Added, app.Name)
	if note != "" {
		o.Notes = append(o.Notes, note)
	}
}

func newID() string { return strings.NewReplacer("-", "a", "_", "b").Replace(randToken(8)) }

// put 은 만들어진 App을 선반에 올리고 바로 연다. 같은 원본을 다시 올리면 기존 자리를 갱신한다.
func (a *Admin) put(app *App, note string, err error) (*App, string, error) {
	if err != nil {
		return nil, "", err
	}
	st := a.shelf.store
	err = st.update(func(c *Config) error {
		for i, x := range c.Apps {
			if !app.Managed && !x.Managed && x.Kind == app.Kind && x.URL == app.URL && strings.EqualFold(x.Path, app.Path) {
				app.Name, app.Port = x.Name, x.Port
				if x.Kind == KindIPA || x.Kind == KindFile {
					app.Port = 0
				}
				a.shelf.close(x.ID)
				if x.Icon != "" {
					_ = os.Remove(st.iconPath(x.Icon))
				}
				c.Apps = append(c.Apps[:i], c.Apps[i+1:]...)
				break
			}
		}
		c.Apps = append(c.Apps, app)
		return nil
	})
	if err != nil {
		return nil, "", err
	}
	return app, note, a.shelf.open(app.ID)
}

// remove 는 선반에서만 내린다. 원본은 건드리지 않고, 앱이 만든 복사본만 지운다.
func (a *Admin) remove(id string) error {
	st := a.shelf.store
	x, err := st.app(id)
	if err != nil {
		return err
	}
	a.shelf.close(id)
	if err := st.update(func(c *Config) error {
		for i, y := range c.Apps {
			if y.ID == id {
				c.Apps = append(c.Apps[:i], c.Apps[i+1:]...)
				break
			}
		}
		return nil
	}); err != nil {
		return err
	}
	if x.Icon != "" {
		_ = os.Remove(st.iconPath(x.Icon))
	}
	if x.Managed {
		return os.RemoveAll(st.libraryDir(id))
	}
	return nil
}

// upload 는 창에 끌어다 놓은 파일이나 폴더를 받는다. 브라우저는 원본 경로를 알려 주지 않으므로
// 앱 데이터 폴더에 복사해 둔다. 필드 순서: name(전체 이름), path(상대 경로), file, path, file ...
func (a *Admin) upload(w http.ResponseWriter, r *http.Request) {
	id := newID()
	st := a.shelf.store
	lib := st.libraryDir(id)
	app, note, err := func() (*App, string, error) {
		mr, err := r.MultipartReader()
		if err != nil {
			return nil, "", err
		}
		base := filepath.Join(lib, "drop")
		if err := os.MkdirAll(base, 0o700); err != nil {
			return nil, "", err
		}
		root, err := os.OpenRoot(base)
		if err != nil {
			return nil, "", err
		}
		defer root.Close()
		var top, rel string
		n := 0
		for {
			p, err := mr.NextPart()
			if err == io.EOF {
				break
			}
			if err != nil {
				return nil, "", err
			}
			switch p.FormName() {
			case "top", "path":
				b, err := io.ReadAll(io.LimitReader(p, 4096))
				if err != nil {
					return nil, "", err
				}
				if p.FormName() == "top" {
					top = string(b)
				} else {
					rel = filepath.FromSlash(strings.TrimPrefix(string(b), "/"))
				}
			case "file":
				if !filepath.IsLocal(rel) {
					return nil, "", userError("올릴 수 없는 파일 이름입니다: " + rel)
				}
				if d := filepath.Dir(rel); d != "." {
					if err := root.MkdirAll(d, 0o700); err != nil {
						return nil, "", err
					}
				}
				f, err := root.Create(rel)
				if err != nil {
					return nil, "", err
				}
				_, err = io.Copy(f, p)
				if e := f.Close(); err == nil {
					err = e
				}
				if err != nil {
					return nil, "", err
				}
				n++
			}
		}
		if n == 0 || top == "" || !filepath.IsLocal(top) || strings.ContainsAny(top, `/\`) {
			return nil, "", userError("올릴 파일이 없습니다.")
		}
		return st.intake(filepath.Join(base, top), id, true)
	}()
	out := &addResult{Added: []string{}}
	if err == nil {
		app.Managed = true
	}
	app, note, err = a.put(app, note, err)
	if err != nil {
		_ = os.RemoveAll(lib)
	}
	out.collect(app, note, err)
	writeJSON(w, out)
}
